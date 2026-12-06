import { describe, expect, it } from 'vitest';
import vectorFile from './vectors/new-tab-link-router.json';
import {
	createPresetRules,
	evaluateRouterVector,
	extractExtension,
	findDuplicateTabIds,
	invertTarget,
	matchesRule,
	normalizeRoutingRule,
	normalizeTag,
	normalizeVaultPath,
	resolveRoute,
	selectLruTabsToClose,
} from '../src/router-engine';
import { DEFAULT_SETTINGS, normalizeSettings } from '../src/settings';
import type { OpenTabInfo, RoutingRule } from '../src/types';

describe('new-tab-link-router golden vectors', () => {
	for (const tc of vectorFile.cases) {
		it(tc.name, () => {
			expect(evaluateRouterVector(tc.args[0] as Parameters<typeof evaluateRouterVector>[0])).toEqual(
				tc.expected,
			);
		});
	}
});

describe('router-engine helpers', () => {
	it('normalizes vault paths, tags, and extensions safely', () => {
		expect(normalizeVaultPath('/Daily/2026-11-27.md')).toBe('Daily/2026-11-27.md');
		expect(normalizeVaultPath('Docs\\Guide.pdf')).toBe('Docs/Guide.pdf');
		expect(normalizeVaultPath('../escape.md')).toBe('');
		expect(normalizeTag('  ##Reference/API  ')).toBe('reference/api');
		expect(extractExtension('Docs/Spec.PDF')).toBe('pdf');
		expect(extractExtension('Data/Tasks.base')).toBe('base');
		expect(extractExtension('Notes/NoExt')).toBe('');
	});

	it('matches folder, tag (including nested tags), and extension rules', () => {
		const folderRule: RoutingRule = {
			id: 'r1',
			name: 'Daily',
			enabled: true,
			matchType: 'folder',
			pattern: 'Daily, Journal',
			target: 'pinned-tab',
			deduplicate: true,
		};
		expect(matchesRule(folderRule, 'Daily/2026-11-27.md', [])).toBe(true);
		expect(matchesRule(folderRule, 'Journal/Entry.md', [])).toBe(true);
		expect(matchesRule(folderRule, 'DailyNotes/Other.md', [])).toBe(false);

		const tagRule: RoutingRule = {
			id: 'r2',
			name: 'Ref',
			enabled: true,
			matchType: 'tag',
			pattern: '#reference',
			target: 'split-right',
			deduplicate: true,
		};
		expect(matchesRule(tagRule, 'Note.md', ['#reference'])).toBe(true);
		expect(matchesRule(tagRule, 'Note.md', ['reference/books'])).toBe(true);
		expect(matchesRule(tagRule, 'Note.md', ['#ref'])).toBe(false);

		const extRule: RoutingRule = {
			id: 'r3',
			name: 'PDF and Base',
			enabled: true,
			matchType: 'extension',
			pattern: '.pdf, base',
			target: 'split-right',
			deduplicate: true,
		};
		expect(matchesRule(extRule, 'Docs/Guide.pdf', [])).toBe(true);
		expect(matchesRule(extRule, 'Projects.base', [])).toBe(true);
		expect(matchesRule(extRule, 'Notes/Index.md', [])).toBe(false);
	});

	it('ignores Pro rules and modifier inversions in Free mode', () => {
		const settings = normalizeSettings({
			...DEFAULT_SETTINGS,
			enableRoutingRules: true,
			rules: createPresetRules(),
			enableModifierInversion: true,
			inversionModifier: 'alt',
		});

		const decision = resolveRoute(
			{
				filePath: 'Docs/Manual.pdf',
				tags: ['#reference'],
				source: 'internal-link',
				activeLeafId: 'leaf-1',
				activeLeafPinned: false,
				openTabs: [],
				modifiers: { altKey: true, shiftKey: false, modKey: false },
			},
			settings,
			false,
		);

		expect(decision.action).toBe('open');
		expect(decision.target).toBe('new-tab');
		expect(decision.matchedRuleId).toBeNull();
		expect(decision.invertedByModifier).toBe(false);
	});

	it('inverts targets cleanly and protects pinned active tabs', () => {
		expect(invertTarget('new-tab')).toBe('current-tab');
		expect(invertTarget('current-tab')).toBe('new-tab');
		expect(invertTarget('split-right')).toBe('current-tab');

		const settings = normalizeSettings({
			...DEFAULT_SETTINGS,
			enableModifierInversion: true,
			inversionModifier: 'shift',
			respectPinnedTabs: true,
		});

		const decision = resolveRoute(
			{
				filePath: 'Notes/Target.md',
				tags: [],
				source: 'internal-link',
				activeLeafId: 'leaf-pin',
				activeLeafPinned: true,
				openTabs: [],
				modifiers: { altKey: false, shiftKey: true, modKey: false },
			},
			settings,
			true,
		);

		expect(decision.invertedByModifier).toBe(true);
		expect(decision.pinnedProtected).toBe(true);
		expect(decision.target).toBe('new-tab');
	});

	it('selects oldest unmodified unpinned non-active tabs for LRU auto-close', () => {
		const tabs: OpenTabInfo[] = [
			{ leafId: 'l1', filePath: 'A.md', pinned: true, dirty: false, lastAccessed: 1 },
			{ leafId: 'l2', filePath: 'B.md', pinned: false, dirty: true, lastAccessed: 2 },
			{ leafId: 'l3', filePath: 'C.md', pinned: false, dirty: false, lastAccessed: 3 },
			{ leafId: 'l4', filePath: 'D.md', pinned: false, dirty: false, lastAccessed: 4 },
			{ leafId: 'l5', filePath: 'E.md', pinned: false, dirty: false, lastAccessed: 5 },
		];

		expect(selectLruTabsToClose(tabs, 4, 'l5', true)).toEqual(['l3', 'l4']);
		expect(selectLruTabsToClose(tabs, 6, 'l5', true)).toEqual([]);
	});

	it('finds unmodified unpinned duplicate tabs while preserving pinned or active keeper', () => {
		const tabs: OpenTabInfo[] = [
			{ leafId: 'a1', filePath: 'Notes/One.md', pinned: false, dirty: false, lastAccessed: 10 },
			{ leafId: 'a2', filePath: 'Notes/One.md', pinned: false, dirty: false, lastAccessed: 20 },
			{ leafId: 'b1', filePath: 'Notes/Two.md', pinned: false, dirty: true, lastAccessed: 15 },
			{ leafId: 'b2', filePath: 'Notes/Two.md', pinned: true, dirty: false, lastAccessed: 5 },
		];
		expect(findDuplicateTabIds(tabs, 'a2')).toEqual(['a1']);
	});

	it('routes Pro tag rule to split-right via resolveRoute', () => {
		const settings = normalizeSettings({
			...DEFAULT_SETTINGS,
			enableRoutingRules: true,
			rules: [
				{
					id: 'tag-ref',
					name: 'Reference split right',
					enabled: true,
					matchType: 'tag',
					pattern: '#reference',
					target: 'split-right',
					deduplicate: true,
				},
			],
		});
		const decision = resolveRoute(
			{
				filePath: 'Notes/Paper.md',
				tags: ['#reference'],
				source: 'internal-link',
				activeLeafId: 'leaf-1',
				activeLeafPinned: false,
				openTabs: [],
				modifiers: { altKey: false, shiftKey: false, modKey: false },
			},
			settings,
			true,
		);
		expect(decision.action).toBe('open');
		expect(decision.target).toBe('split-right');
		expect(decision.matchedRuleId).toBe('tag-ref');
	});

	it('normalizes malformed rules and settings cleanly', () => {
		expect(normalizeRoutingRule(null, 'x')).toBeNull();
		expect(normalizeRoutingRule({ pattern: '   ' }, 'x')).toBeNull();
		const norm = normalizeRoutingRule({ matchType: 'tag', pattern: '#ref', target: 'split-down' }, 'r-fallback');
		expect(norm?.id).toBe('r-fallback');
		expect(norm?.target).toBe('split-down');

		const s = normalizeSettings({ maxOpenTabs: 999, inversionModifier: 'alt' });
		expect(s.maxOpenTabs).toBe(100);
		const emptyCap = normalizeSettings({ maxOpenTabs: '' as unknown as number });
		expect(emptyCap.maxOpenTabs).toBe(12);
	});

	it('handles trailing folder glob patterns and focuses the most recently accessed duplicate tab', () => {
		const rule = {
			id: 'glob-folder',
			name: 'Daily glob',
			enabled: true,
			matchType: 'folder' as const,
			pattern: 'Daily/**, Archive/*',
			target: 'split-right' as const,
			deduplicate: true,
		};
		expect(matchesRule(rule, 'Daily/2026-12-06.md', [])).toBe(true);
		expect(matchesRule(rule, 'Archive/old.md', [])).toBe(true);
		expect(matchesRule(rule, 'Notes/other.md', [])).toBe(false);

		const settings = normalizeSettings({ deduplicateTabs: true });
		const decision = resolveRoute(
			{
				filePath: 'Notes/Project.md',
				tags: [],
				source: 'internal-link',
				activeLeafId: 'leaf-other',
				activeLeafPinned: false,
				openTabs: [
					{ leafId: 'leaf-older', filePath: 'Notes/Project.md', pinned: false, dirty: false, lastAccessed: 100 },
					{ leafId: 'leaf-newer', filePath: 'Notes/Project.md', pinned: false, dirty: false, lastAccessed: 500 },
				],
				modifiers: { altKey: false, shiftKey: false, modKey: false },
			},
			settings,
			false,
		);
		expect(decision.action).toBe('focus-existing');
		expect(decision.existingLeafId).toBe('leaf-newer');
	});
});
