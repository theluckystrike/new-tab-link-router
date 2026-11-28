export type RouteTarget =
	| 'new-tab'
	| 'current-tab'
	| 'split-right'
	| 'split-down'
	| 'pinned-tab'
	| 'window';

export type RuleMatchType = 'folder' | 'tag' | 'extension';

export type ModifierKey = 'none' | 'alt' | 'shift' | 'mod';

export type ClickSource = 'internal-link' | 'file-explorer' | 'command';

export interface ModifierState {
	altKey: boolean;
	shiftKey: boolean;
	modKey: boolean;
}

export interface RoutingRule {
	id: string;
	name: string;
	enabled: boolean;
	matchType: RuleMatchType;
	pattern: string;
	target: RouteTarget;
	deduplicate: boolean;
}

export interface OpenTabInfo {
	leafId: string;
	filePath: string;
	pinned: boolean;
	dirty: boolean;
	lastAccessed: number;
}

export interface RoutingContext {
	filePath: string;
	tags: string[];
	source: ClickSource;
	activeLeafId: string | null;
	activeLeafPinned: boolean;
	openTabs: OpenTabInfo[];
	modifiers: ModifierState;
}

export interface RouteDecision {
	action: 'passthrough' | 'focus-existing' | 'open';
	target: RouteTarget;
	existingLeafId: string | null;
	matchedRuleId: string | null;
	matchedRuleName: string | null;
	invertedByModifier: boolean;
	pinnedProtected: boolean;
	reason: string;
}

export interface NewTabLinkRouterSettings {
	enabled: boolean;
	routeInternalLinks: boolean;
	routeFileExplorer: boolean;
	deduplicateTabs: boolean;
	respectPinnedTabs: boolean;
	showStatusBar: boolean;
	enableRoutingRules: boolean;
	rules: RoutingRule[];
	enableModifierInversion: boolean;
	inversionModifier: ModifierKey;
	enableMaxTabCap: boolean;
	maxOpenTabs: number;
}

export interface RoutingTestResult {
	decision: RouteDecision;
	lruToClose: string[];
}
