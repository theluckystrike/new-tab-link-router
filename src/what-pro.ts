// "What Pro adds" for this plugin: each Pro feature runs the real router-engine helpers
// on sample in-memory data. Demos never read or write vault files and never turn Pro on.
import type { App } from 'obsidian';
import type { SponsorsManager } from './license/index';
import { demoText, showWhatProAdds, type WhatProDemoFeature, type WhatProModal } from './license/github-obsidian';
import {
	createPresetRules,
	resolveRoute,
	ROUTE_TARGET_LABELS,
	selectLruTabsToClose,
} from './router-engine';
import { PRO_UI, SPONSORS } from './pro';
import { PRO_FEATURES } from './pro-features';
import type { NewTabLinkRouterSettings, OpenTabInfo } from './types';

export const SAMPLE_ROUTER_DATA: {
	settings: NewTabLinkRouterSettings;
	openTabs: OpenTabInfo[];
} = {
	settings: {
		enabled: true,
		routeInternalLinks: true,
		routeFileExplorer: true,
		deduplicateTabs: true,
		respectPinnedTabs: true,
		showStatusBar: true,
		enableRoutingRules: true,
		rules: createPresetRules(),
		enableModifierInversion: true,
		inversionModifier: 'alt',
		enableMaxTabCap: true,
		maxOpenTabs: 3,
	},
	openTabs: [
		{ leafId: 'tab-1', filePath: 'Daily/2026-11-27.md', pinned: true, dirty: false, lastAccessed: 10 },
		{ leafId: 'tab-2', filePath: 'Projects/Roadmap.md', pinned: false, dirty: false, lastAccessed: 20 },
		{ leafId: 'tab-3', filePath: 'Notes/Draft.md', pinned: false, dirty: true, lastAccessed: 30 },
	],
};

const DEMOS: Record<string, (el: HTMLElement) => void> = {
	'routing-rules': (el) => {
		const pdf = resolveRoute(
			{
				filePath: 'Docs/Architecture.pdf',
				tags: [],
				source: 'internal-link',
				activeLeafId: 'tab-2',
				activeLeafPinned: false,
				openTabs: SAMPLE_ROUTER_DATA.openTabs,
				modifiers: { altKey: false, shiftKey: false, modKey: false },
			},
			SAMPLE_ROUTER_DATA.settings,
			true,
		);
		const daily = resolveRoute(
			{
				filePath: 'Daily/2026-11-28.md',
				tags: [],
				source: 'file-explorer',
				activeLeafId: 'tab-2',
				activeLeafPinned: false,
				openTabs: SAMPLE_ROUTER_DATA.openTabs,
				modifiers: { altKey: false, shiftKey: false, modKey: false },
			},
			SAMPLE_ROUTER_DATA.settings,
			true,
		);
		const lines = [
			`Docs/Architecture.pdf -> ${ROUTE_TARGET_LABELS[pdf.target]} (${pdf.matchedRuleName ?? 'default'})`,
			`Daily/2026-11-28.md -> ${ROUTE_TARGET_LABELS[daily.target]} (${daily.matchedRuleName ?? 'default'})`,
		];
		demoText(el, 'Per-folder, per-tag, and per-file-type routing preview:', lines.join('\n'));
	},
	'modifier-inversion': (el) => {
		const normal = resolveRoute(
			{
				filePath: 'Notes/Idea.md',
				tags: [],
				source: 'internal-link',
				activeLeafId: 'tab-2',
				activeLeafPinned: false,
				openTabs: SAMPLE_ROUTER_DATA.openTabs,
				modifiers: { altKey: false, shiftKey: false, modKey: false },
			},
			SAMPLE_ROUTER_DATA.settings,
			true,
		);
		const inverted = resolveRoute(
			{
				filePath: 'Notes/Idea.md',
				tags: [],
				source: 'internal-link',
				activeLeafId: 'tab-2',
				activeLeafPinned: false,
				openTabs: SAMPLE_ROUTER_DATA.openTabs,
				modifiers: { altKey: true, shiftKey: false, modKey: false },
			},
			SAMPLE_ROUTER_DATA.settings,
			true,
		);
		const lines = [
			`Click Notes/Idea.md -> ${ROUTE_TARGET_LABELS[normal.target]}`,
			`Alt+Click Notes/Idea.md -> ${ROUTE_TARGET_LABELS[inverted.target]} (inverted: ${inverted.invertedByModifier ? 'yes' : 'no'})`,
		];
		demoText(el, 'Modifier-key inversion preview:', lines.join('\n'));
	},
	'lru-tab-cap': (el) => {
		const toClose = selectLruTabsToClose(SAMPLE_ROUTER_DATA.openTabs, 3, 'tab-3', true);
		const lines = [
			'Open tabs (cap = 3): tab-1 (pinned), tab-2 (unmodified, oldest), tab-3 (active + dirty)',
			`Opening a 4th tab auto-closes: ${toClose.join(', ') || 'none'}`,
		];
		demoText(el, 'Max-tab cap with LRU auto-close of unmodified tabs:', lines.join('\n'));
	},
	'rule-tester': (el) => {
		const result = resolveRoute(
			{
				filePath: 'Library/Spec.md',
				tags: ['#reference'],
				source: 'internal-link',
				activeLeafId: 'tab-3',
				activeLeafPinned: false,
				openTabs: SAMPLE_ROUTER_DATA.openTabs,
				modifiers: { altKey: false, shiftKey: false, modKey: false },
			},
			SAMPLE_ROUTER_DATA.settings,
			true,
		);
		const evicted = selectLruTabsToClose(SAMPLE_ROUTER_DATA.openTabs, 3, 'tab-3', true);
		const lines = [
			`Input: Library/Spec.md (#reference) | Action: ${result.action} | Target: ${ROUTE_TARGET_LABELS[result.target]}`,
			`Reason: ${result.reason}`,
			`LRU auto-close candidate: ${evicted.join(', ') || 'none'}`,
		];
		demoText(el, 'Routing rule tester simulation:', lines.join('\n'));
	},
};

export function whatProFeatures(): WhatProDemoFeature[] {
	return PRO_FEATURES.map((f) => ({
		...f,
		demo:
			DEMOS[f.id] ??
			((el: HTMLElement) => {
				el.createEl('p', { text: f.line });
			}),
	}));
}

export function openWhatPro(
	app: App,
	pro: SponsorsManager | null,
	pluginId: string,
	pluginName: string,
): WhatProModal {
	return showWhatProAdds(
		app,
		pro,
		{ pluginId, pluginName, features: whatProFeatures(), priceText: PRO_UI.priceText },
		SPONSORS,
	);
}
