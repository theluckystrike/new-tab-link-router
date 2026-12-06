import type {
	ModifierKey,
	ModifierState,
	NewTabLinkRouterSettings,
	OpenTabInfo,
	RouteDecision,
	RouteTarget,
	RoutingContext,
	RoutingRule,
	RuleMatchType,
} from './types';

export const MIN_MAX_OPEN_TABS = 2;
export const MAX_MAX_OPEN_TABS = 100;

export const ROUTE_TARGET_LABELS: Record<RouteTarget, string> = {
	'new-tab': 'New tab',
	'current-tab': 'Current tab',
	'split-right': 'Split right pane',
	'split-down': 'Split down pane',
	'pinned-tab': 'Pinned tab',
	window: 'Popout window',
};

export const RULE_MATCH_TYPE_LABELS: Record<RuleMatchType, string> = {
	folder: 'Folder prefix',
	tag: 'Note tag',
	extension: 'File extension',
};

export const MODIFIER_KEY_LABELS: Record<ModifierKey, string> = {
	none: 'Disabled',
	alt: 'Alt / Option',
	shift: 'Shift',
	mod: 'Ctrl / Cmd',
};

export function normalizeVaultPath(raw: string): string {
	const cleaned = raw.replace(/\\/g, '/').trim().replace(/^\/+/, '').replace(/\/+$/, '');
	if (!cleaned) return '';
	const parts = cleaned.split('/').filter((segment) => segment.length > 0 && segment !== '.');
	if (parts.some((segment) => segment === '..')) {
		return '';
	}
	return parts.join('/');
}

export function normalizeTag(raw: string): string {
	return raw.trim().replace(/^#+/, '').toLowerCase();
}

export function extractExtension(filePath: string): string {
	const normalized = normalizeVaultPath(filePath);
	const lastSlash = normalized.lastIndexOf('/');
	const filename = lastSlash >= 0 ? normalized.slice(lastSlash + 1) : normalized;
	const dot = filename.lastIndexOf('.');
	if (dot <= 0 || dot === filename.length - 1) {
		return '';
	}
	return filename.slice(dot + 1).toLowerCase();
}

export function parsePatternTokens(pattern: string): string[] {
	return pattern
		.split(/[,;\n]+/)
		.map((part) => part.trim())
		.filter((part) => part.length > 0);
}

export function matchesRule(
	rule: RoutingRule,
	filePath: string,
	tags: readonly string[],
	extension?: string,
): boolean {
	if (!rule.enabled) return false;
	const tokens = parsePatternTokens(rule.pattern);
	if (tokens.length === 0) return false;

	const normalizedPath = normalizeVaultPath(filePath);
	const lowerPath = normalizedPath.toLowerCase();

	if (rule.matchType === 'folder') {
		for (const token of tokens) {
			const strippedGlob = token.replace(/\/+\*+$/, '');
			const folder = normalizeVaultPath(strippedGlob).toLowerCase();
			if (!folder) continue;
			if (lowerPath === folder || lowerPath.startsWith(`${folder}/`)) {
				return true;
			}
		}
		return false;
	}

	if (rule.matchType === 'tag') {
		const normalizedTags = new Set(tags.map(normalizeTag).filter((t) => t.length > 0));
		for (const token of tokens) {
			const want = normalizeTag(token);
			if (!want) continue;
			for (const tag of normalizedTags) {
				if (tag === want || tag.startsWith(`${want}/`)) {
					return true;
				}
			}
		}
		return false;
	}

	const ext = (extension ?? extractExtension(normalizedPath)).trim().replace(/^\.+/, '').toLowerCase();
	if (!ext) return false;
	for (const token of tokens) {
		const wantExt = token.replace(/^\.+/, '').toLowerCase();
		if (wantExt && ext === wantExt) {
			return true;
		}
	}
	return false;
}

export function isModifierPressed(modifier: ModifierKey, state: ModifierState): boolean {
	if (modifier === 'alt') return state.altKey;
	if (modifier === 'shift') return state.shiftKey;
	if (modifier === 'mod') return state.modKey;
	return false;
}

export function invertTarget(target: RouteTarget): RouteTarget {
	return target === 'current-tab' ? 'new-tab' : 'current-tab';
}

export function findExistingTabForPath(openTabs: readonly OpenTabInfo[], filePath: string): OpenTabInfo | null {
	const normalized = normalizeVaultPath(filePath);
	if (!normalized) return null;
	const matches = openTabs.filter((tab) => normalizeVaultPath(tab.filePath) === normalized);
	if (matches.length === 0) return null;
	const pinnedMatch = matches.find((tab) => tab.pinned);
	if (pinnedMatch) return pinnedMatch;
	return matches.reduce((best, tab) => (tab.lastAccessed > best.lastAccessed ? tab : best), matches[0]!);
}

export function resolveRoute(
	ctx: RoutingContext,
	settings: NewTabLinkRouterSettings,
	isProActive: boolean,
): RouteDecision {
	if (!settings.enabled) {
		return {
			action: 'passthrough',
			target: 'current-tab',
			existingLeafId: null,
			matchedRuleId: null,
			matchedRuleName: null,
			invertedByModifier: false,
			pinnedProtected: false,
			reason: 'Routing is paused.',
		};
	}

	if (ctx.source === 'internal-link' && !settings.routeInternalLinks) {
		return {
			action: 'passthrough',
			target: 'current-tab',
			existingLeafId: null,
			matchedRuleId: null,
			matchedRuleName: null,
			invertedByModifier: false,
			pinnedProtected: false,
			reason: 'Internal link routing is disabled.',
		};
	}

	if (ctx.source === 'file-explorer' && !settings.routeFileExplorer) {
		return {
			action: 'passthrough',
			target: 'current-tab',
			existingLeafId: null,
			matchedRuleId: null,
			matchedRuleName: null,
			invertedByModifier: false,
			pinnedProtected: false,
			reason: 'File Explorer routing is disabled.',
		};
	}

	const normalizedPath = normalizeVaultPath(ctx.filePath);
	const ext = extractExtension(normalizedPath);

	let target: RouteTarget = 'new-tab';
	let shouldDeduplicate = settings.deduplicateTabs;
	let matchedRuleId: string | null = null;
	let matchedRuleName: string | null = null;

	if (isProActive && settings.enableRoutingRules) {
		for (const rule of settings.rules) {
			if (matchesRule(rule, normalizedPath, ctx.tags, ext)) {
				target = rule.target;
				shouldDeduplicate = rule.deduplicate;
				matchedRuleId = rule.id;
				matchedRuleName = rule.name;
				break;
			}
		}
	}

	let invertedByModifier = false;
	if (
		isProActive &&
		settings.enableModifierInversion &&
		settings.inversionModifier !== 'none' &&
		isModifierPressed(settings.inversionModifier, ctx.modifiers)
	) {
		target = invertTarget(target);
		invertedByModifier = true;
	}

	let pinnedProtected = false;
	if (settings.respectPinnedTabs && ctx.activeLeafPinned && target === 'current-tab') {
		target = 'new-tab';
		pinnedProtected = true;
	}

	if (shouldDeduplicate && !invertedByModifier) {
		const existing = findExistingTabForPath(ctx.openTabs, normalizedPath);
		if (existing) {
			return {
				action: 'focus-existing',
				target,
				existingLeafId: existing.leafId,
				matchedRuleId,
				matchedRuleName,
				invertedByModifier,
				pinnedProtected,
				reason: matchedRuleName
					? `Focused existing open tab (rule: ${matchedRuleName}).`
					: 'Focused existing open tab.',
			};
		}
	}

	const reasons: string[] = [];
	if (matchedRuleName) {
		reasons.push(`Matched rule "${matchedRuleName}" -> ${ROUTE_TARGET_LABELS[target]}.`);
	} else {
		reasons.push(`Default route -> ${ROUTE_TARGET_LABELS[target]}.`);
	}
	if (invertedByModifier) {
		reasons.push('Inverted by modifier key.');
	}
	if (pinnedProtected) {
		reasons.push('Protected pinned active tab.');
	}

	return {
		action: 'open',
		target,
		existingLeafId: null,
		matchedRuleId,
		matchedRuleName,
		invertedByModifier,
		pinnedProtected,
		reason: reasons.join(' '),
	};
}

export function selectLruTabsToClose(
	openTabs: readonly OpenTabInfo[],
	maxOpenTabs: number,
	activeLeafId: string | null,
	openingNewTab: boolean,
): string[] {
	const cap = Math.floor(maxOpenTabs);
	if (cap < MIN_MAX_OPEN_TABS) return [];

	const projectedCount = openTabs.length + (openingNewTab ? 1 : 0);
	const excess = projectedCount - cap;
	if (excess <= 0) return [];

	const candidates = openTabs
		.filter((tab) => !tab.pinned && !tab.dirty && tab.leafId !== activeLeafId)
		.sort((a, b) => {
			if (a.lastAccessed !== b.lastAccessed) {
				return a.lastAccessed - b.lastAccessed;
			}
			return a.leafId.localeCompare(b.leafId);
		});

	return candidates.slice(0, excess).map((tab) => tab.leafId);
}

export function findDuplicateTabIds(
	openTabs: readonly OpenTabInfo[],
	activeLeafId: string | null,
): string[] {
	const groups = new Map<string, OpenTabInfo[]>();
	for (const tab of openTabs) {
		const normalized = normalizeVaultPath(tab.filePath);
		if (!normalized) continue;
		const list = groups.get(normalized);
		if (list) {
			list.push(tab);
		} else {
			groups.set(normalized, [tab]);
		}
	}

	const toClose: string[] = [];
	for (const group of groups.values()) {
		if (group.length <= 1) continue;
		const keeper =
			group.find((tab) => tab.pinned) ??
			group.find((tab) => tab.leafId === activeLeafId) ??
			group[0];
		if (!keeper) continue;
		for (const tab of group) {
			if (tab.leafId === keeper.leafId) continue;
			if (tab.leafId === activeLeafId) continue;
			if (tab.pinned || tab.dirty) continue;
			toClose.push(tab.leafId);
		}
	}

	return toClose;
}

export function createPresetRules(): RoutingRule[] {
	return [
		{
			id: 'preset-pdf-base-split',
			name: 'PDFs and Bases to split right',
			enabled: true,
			matchType: 'extension',
			pattern: 'pdf, base',
			target: 'split-right',
			deduplicate: true,
		},
		{
			id: 'preset-daily-pinned',
			name: 'Daily notes to pinned tab',
			enabled: true,
			matchType: 'folder',
			pattern: 'Daily',
			target: 'pinned-tab',
			deduplicate: true,
		},
		{
			id: 'preset-reference-new-tab',
			name: 'Reference notes to new tab',
			enabled: true,
			matchType: 'tag',
			pattern: '#reference',
			target: 'new-tab',
			deduplicate: true,
		},
	];
}

export function normalizeRoutingRule(raw: unknown, fallbackId: string): RoutingRule | null {
	if (typeof raw !== 'object' || raw === null) return null;
	const obj = raw as Record<string, unknown>;
	const matchType: RuleMatchType =
		obj.matchType === 'folder' || obj.matchType === 'tag' || obj.matchType === 'extension'
			? obj.matchType
			: 'folder';
	const target: RouteTarget =
		obj.target === 'new-tab' ||
		obj.target === 'current-tab' ||
		obj.target === 'split-right' ||
		obj.target === 'split-down' ||
		obj.target === 'pinned-tab' ||
		obj.target === 'window'
			? obj.target
			: 'new-tab';
	const pattern = typeof obj.pattern === 'string' ? obj.pattern.trim() : '';
	if (!pattern) return null;
	const name =
		typeof obj.name === 'string' && obj.name.trim().length > 0
			? obj.name.trim()
			: `${RULE_MATCH_TYPE_LABELS[matchType]}: ${pattern}`;
	const id = typeof obj.id === 'string' && obj.id.trim().length > 0 ? obj.id.trim() : fallbackId;
	return {
		id,
		name,
		enabled: typeof obj.enabled === 'boolean' ? obj.enabled : true,
		matchType,
		pattern,
		target,
		deduplicate: typeof obj.deduplicate === 'boolean' ? obj.deduplicate : true,
	};
}

export type RouterVectorInput =
	| {
			action: 'resolve';
			ctx: RoutingContext;
			settings: NewTabLinkRouterSettings;
			isProActive: boolean;
	  }
	| {
			action: 'lru';
			openTabs: OpenTabInfo[];
			maxOpenTabs: number;
			activeLeafId: string | null;
			openingNewTab: boolean;
	  }
	| {
			action: 'dedup';
			openTabs: OpenTabInfo[];
			activeLeafId: string | null;
	  };

export function evaluateRouterVector(input: RouterVectorInput): unknown {
	if (input.action === 'resolve') {
		const d = resolveRoute(input.ctx, input.settings, input.isProActive);
		return {
			action: d.action,
			target: d.target,
			existingLeafId: d.existingLeafId,
			matchedRuleId: d.matchedRuleId,
			invertedByModifier: d.invertedByModifier,
			pinnedProtected: d.pinnedProtected,
		};
	}
	if (input.action === 'lru') {
		return selectLruTabsToClose(
			input.openTabs,
			input.maxOpenTabs,
			input.activeLeafId,
			input.openingNewTab,
		);
	}
	return findDuplicateTabIds(input.openTabs, input.activeLeafId);
}
