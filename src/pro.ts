// Pro through GitHub Sponsors. product.yaml pro: holds the same values; fx check compares them.
// This file is the one Pro facade: every Pro check in the plugin calls isPro() or onProChange().
import type { SponsorsConfig, SponsorsManager } from './license/index';
import { showProNoticeWithWhatPro } from './license/github-obsidian';

export const SPONSORS: SponsorsConfig = {
	clientId: 'Ov23lic5UPGPZqhBlBGg',
	sponsorLogin: 'theluckystrike',
	minMonthlyUsd: 9,
	oneTimeUsd: 29,
	oneTimeMonths: 0,
	scope: 'read:user',
};

export const PRO_UI = {
	proSummary:
		'Pro adds per-folder, per-tag, and per-file-type routing rules (such as split right pane or pinned tab), modifier-key inversions, a max-tab cap with LRU auto-close of unmodified tabs, and an interactive routing rule tester modal.',
	priceText: 'Sponsor $9/mo (cancel anytime), or $29 once for lifetime Pro. When you have paid $29 in total, Pro stays on.',
};

export type ProUpgradeSurface = 'rules' | 'modifiers' | 'lru' | 'tester' | 'settings';

export function proUpgradeUrl(surface: ProUpgradeSurface): string {
	return `https://notemods.com/pro/go?p=new-tab-link-router&s=${surface}`;
}

let manager: SponsorsManager | null = null;
let whatPro: (() => void) | null = null;

export function bindPro(m: SponsorsManager | null): void {
	manager = m;
}

export function isPro(): boolean {
	return manager?.isPro() ?? false;
}

export function onProChange(cb: () => void): () => void {
	return manager ? manager.onChange(cb) : () => undefined;
}

export function bindWhatPro(open: (() => void) | null): void {
	whatPro = open;
}

export function proNotice(lead: string): void {
	showProNoticeWithWhatPro(manager, lead, () => whatPro?.());
}
