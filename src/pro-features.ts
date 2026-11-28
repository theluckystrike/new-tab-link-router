// The Pro features of this plugin, one line each. The "What Pro adds" window, the README Pro section and notemods.com
// use these lines word for word. Each gate is a text of the Pro check in src; tests/what-pro.test.ts checks it.
// No imports with code: tools and tests read this file as plain data.
import type { WhatProFeature } from './license/github-obsidian';

export const PRO_FEATURES: WhatProFeature[] = [
	{
		id: 'routing-rules',
		line: 'Route clicked files by folder, tag, or file extension into split panes, pinned tabs, new tabs, or popout windows.',
		gate: { file: 'src/main.ts', text: "if (!this.needPro('Custom routing rules')) {" },
	},
	{
		id: 'modifier-inversion',
		line: 'Invert default or rule-matched tab routing on demand by holding Alt, Shift, or Ctrl/Cmd while clicking.',
		gate: { file: 'src/main.ts', text: "if (!this.needPro('Modifier-key inversion')) {" },
	},
	{
		id: 'lru-tab-cap',
		line: 'Enforce a maximum open-tab cap that automatically closes least-recently-used unmodified tabs while protecting pinned notes.',
		gate: { file: 'src/main.ts', text: "if (!this.needPro('Max-tab cap with LRU auto-close')) {" },
	},
	{
		id: 'rule-tester',
		line: 'Preview rule matches, modifier inversions, deduplication, and LRU tab eviction on any note in the interactive rule tester modal.',
		gate: { file: 'src/main.ts', text: "if (!this.needPro('Interactive routing rule tester')) return null;" },
	},
];
