import { type App, PluginSettingTab, type SettingDefinitionItem } from 'obsidian';
import { sponsorsSettingItemsWithWhatPro } from './license/github-obsidian';
import { helloSettingItems } from './hello/settings';
import type NewTabLinkRouterPlugin from './main';
import { PRO_UI } from './pro';
import {
	createPresetRules,
	MAX_MAX_OPEN_TABS,
	MIN_MAX_OPEN_TABS,
	MODIFIER_KEY_LABELS,
	normalizeRoutingRule,
} from './router-engine';
import type { ModifierKey, NewTabLinkRouterSettings, RoutingRule } from './types';

export const DEFAULT_SETTINGS: NewTabLinkRouterSettings = {
	enabled: true,
	routeInternalLinks: true,
	routeFileExplorer: true,
	deduplicateTabs: true,
	respectPinnedTabs: true,
	showStatusBar: true,
	enableRoutingRules: false,
	rules: createPresetRules(),
	enableModifierInversion: false,
	inversionModifier: 'alt',
	enableMaxTabCap: false,
	maxOpenTabs: 12,
};

export function normalizeSettings(
	saved: Partial<NewTabLinkRouterSettings> | null | undefined,
): NewTabLinkRouterSettings {
	const s = (saved ?? {}) as Record<string, unknown>;

	let rules: RoutingRule[] = createPresetRules();
	if (Array.isArray(s.rules)) {
		const parsed: RoutingRule[] = [];
		s.rules.forEach((raw, idx) => {
			const norm = normalizeRoutingRule(raw, `rule-${idx + 1}`);
			if (norm) parsed.push(norm);
		});
		rules = parsed;
	}

	const inversionModifier: ModifierKey =
		s.inversionModifier === 'none' ||
		s.inversionModifier === 'alt' ||
		s.inversionModifier === 'shift' ||
		s.inversionModifier === 'mod'
			? s.inversionModifier
			: DEFAULT_SETTINGS.inversionModifier;

	const rawCap =
		typeof s.maxOpenTabs === 'number'
			? s.maxOpenTabs
			: typeof s.maxOpenTabs === 'string' && s.maxOpenTabs.trim().length > 0
				? Number(s.maxOpenTabs)
				: Number.NaN;
	const maxOpenTabs = Number.isFinite(rawCap)
		? Math.min(MAX_MAX_OPEN_TABS, Math.max(MIN_MAX_OPEN_TABS, Math.round(rawCap)))
		: DEFAULT_SETTINGS.maxOpenTabs;

	return {
		enabled: typeof s.enabled === 'boolean' ? s.enabled : DEFAULT_SETTINGS.enabled,
		routeInternalLinks:
			typeof s.routeInternalLinks === 'boolean'
				? s.routeInternalLinks
				: DEFAULT_SETTINGS.routeInternalLinks,
		routeFileExplorer:
			typeof s.routeFileExplorer === 'boolean'
				? s.routeFileExplorer
				: DEFAULT_SETTINGS.routeFileExplorer,
		deduplicateTabs:
			typeof s.deduplicateTabs === 'boolean' ? s.deduplicateTabs : DEFAULT_SETTINGS.deduplicateTabs,
		respectPinnedTabs:
			typeof s.respectPinnedTabs === 'boolean'
				? s.respectPinnedTabs
				: DEFAULT_SETTINGS.respectPinnedTabs,
		showStatusBar:
			typeof s.showStatusBar === 'boolean' ? s.showStatusBar : DEFAULT_SETTINGS.showStatusBar,
		enableRoutingRules:
			typeof s.enableRoutingRules === 'boolean'
				? s.enableRoutingRules
				: DEFAULT_SETTINGS.enableRoutingRules,
		rules,
		enableModifierInversion:
			typeof s.enableModifierInversion === 'boolean'
				? s.enableModifierInversion
				: DEFAULT_SETTINGS.enableModifierInversion,
		inversionModifier,
		enableMaxTabCap:
			typeof s.enableMaxTabCap === 'boolean' ? s.enableMaxTabCap : DEFAULT_SETTINGS.enableMaxTabCap,
		maxOpenTabs,
	};
}

export class NewTabLinkRouterSettingTab extends PluginSettingTab {
	declare plugin: NewTabLinkRouterPlugin;

	constructor(app: App, plugin: NewTabLinkRouterPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	getSettingDefinitions(): SettingDefinitionItem[] {
		return [...this.productSettingDefinitions(), ...helloSettingItems()];
	}

	productSettingDefinitions(): SettingDefinitionItem[] {
		const p = this.plugin;
		const ruleCount = p.settings.rules.filter((r) => r.enabled).length;
		const ruleSummary = p.isProActive()
			? `${ruleCount} active rule${ruleCount === 1 ? '' : 's'}`
			: `${ruleCount} starter rule${ruleCount === 1 ? '' : 's'} ready`;

		const items: SettingDefinitionItem[] = [
			{
				name: 'Enable new-tab routing',
				desc: 'Open clicked internal links and file explorer items in a new tab by default.',
				control: {
					type: 'toggle',
					key: 'enabled',
					defaultValue: DEFAULT_SETTINGS.enabled,
				},
			},
			{
				name: 'Route internal links',
				desc: 'Open clicked wiki links and Markdown internal links in a new tab.',
				control: {
					type: 'toggle',
					key: 'routeInternalLinks',
					defaultValue: DEFAULT_SETTINGS.routeInternalLinks,
				},
			},
			{
				name: 'Route file explorer items',
				desc: 'Open clicked notes and attachments in the file explorer in a new tab.',
				control: {
					type: 'toggle',
					key: 'routeFileExplorer',
					defaultValue: DEFAULT_SETTINGS.routeFileExplorer,
				},
			},
			{
				name: 'Deduplicate open tabs',
				desc: 'Focus an already-open tab for the clicked file instead of opening a duplicate tab.',
				control: {
					type: 'toggle',
					key: 'deduplicateTabs',
					defaultValue: DEFAULT_SETTINGS.deduplicateTabs,
				},
			},
			{
				name: 'Respect pinned tabs',
				desc: 'Never overwrite a pinned tab even when a rule or modifier requests the current tab.',
				control: {
					type: 'toggle',
					key: 'respectPinnedTabs',
					defaultValue: DEFAULT_SETTINGS.respectPinnedTabs,
				},
			},
			{
				name: 'Show status bar quick toggle',
				desc: 'Display a clickable routing status toggle in the bottom status bar.',
				control: {
					type: 'toggle',
					key: 'showStatusBar',
					defaultValue: DEFAULT_SETTINGS.showStatusBar,
				},
			},
			{
				type: 'group',
				heading: 'Tab cleanup',
				items: [
					{
						name: 'Deduplicate open tabs now',
						desc: 'Close unmodified duplicate tabs across the workspace while keeping pinned and active tabs.',
						action: () => {
							p.deduplicateOpenTabs();
						},
					},
				],
			},
			{
				type: 'group',
				heading: 'Routing rules, modifiers, and LRU tab cap (Pro)',
				items: [
					{
						name: 'Enable custom routing rules',
						desc: 'Apply per-folder, per-tag, and per-file-type routing rules (Pro).',
						control: {
							type: 'toggle',
							key: 'enableRoutingRules',
							defaultValue: DEFAULT_SETTINGS.enableRoutingRules,
						},
					},
					{
						name: 'Configure routing rules',
						desc: `Manage ordered folder, tag, and extension rules (${ruleSummary}) (Pro).`,
						action: () => {
							p.openRuleManagerModal();
						},
					},
					{
						name: 'Enable modifier-key inversion',
						desc: 'Hold a modifier key to invert between new tab and current tab on click (Pro).',
						control: {
							type: 'toggle',
							key: 'enableModifierInversion',
							defaultValue: DEFAULT_SETTINGS.enableModifierInversion,
						},
					},
					{
						name: 'Inversion modifier key',
						desc: 'Modifier key that inverts the routed tab target while clicking (Pro).',
						control: {
							type: 'dropdown',
							key: 'inversionModifier',
							defaultValue: DEFAULT_SETTINGS.inversionModifier,
							options: { ...MODIFIER_KEY_LABELS },
						},
					},
					{
						name: 'Enable max-tab cap',
						desc: 'Auto-close least-recently-used unmodified tabs when opening a new tab exceeds the cap (Pro).',
						control: {
							type: 'toggle',
							key: 'enableMaxTabCap',
							defaultValue: DEFAULT_SETTINGS.enableMaxTabCap,
						},
					},
					{
						name: 'Maximum open tabs',
						desc: 'Maximum main workspace tabs kept open before LRU auto-close runs (2 to 100) (Pro).',
						control: {
							type: 'slider',
							key: 'maxOpenTabs',
							defaultValue: DEFAULT_SETTINGS.maxOpenTabs,
							min: MIN_MAX_OPEN_TABS,
							max: MAX_MAX_OPEN_TABS,
							step: 1,
						},
					},
					{
						name: 'Open routing rule tester',
						desc: 'Simulate routing rules, modifier inversions, deduplication, and LRU eviction on any file (Pro).',
						action: () => {
							p.openRuleTesterModal();
						},
					},
				],
			},
		];

		if (p.pro) {
			items.push(...sponsorsSettingItemsWithWhatPro(p.pro, PRO_UI, () => p.openWhatPro()));
		}
		return items;
	}

	getControlValue(key: string): unknown {
		return (this.plugin.settings as unknown as Record<string, unknown>)[key];
	}

	async setControlValue(key: string, value: unknown): Promise<void> {
		await this.plugin.setSetting(key, value);
	}
}
