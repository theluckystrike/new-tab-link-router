import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { missingGates, PRO_VALUE_HEADLINE, whatProModel, whatProUrl } from '../src/license/github-obsidian';
import {
	PRO_MONTHLY_CHECKOUT_URL_V2,
	PRO_SPONSOR_CHECKOUT_URL_V2,
	TIER2_CUTOFF_MS,
	monthlySponsorUrl,
} from '../src/license/github';
import { PRO_FEATURES } from '../src/pro-features';
import { PRO_UI, SPONSORS } from '../src/pro';
import { SAMPLE_ROUTER_DATA, whatProFeatures } from '../src/what-pro';
import manifest from '../manifest.json';

const ROOT = join(import.meta.dirname, '..');
const read = (file: string): string | null => {
	try {
		return readFileSync(join(ROOT, file), 'utf8');
	} catch {
		return null;
	}
};

const runDemo = (id: string): HTMLElement => {
	const el = document.createElement('div');
	const f = whatProFeatures().find((x) => x.id === id);
	if (!f) throw new Error(`no feature ${id}`);
	f.demo(el);
	return el;
};

describe('What Pro adds: feature list', () => {
	it('lists the 4 Pro features of the plugin, one line each', () => {
		expect(PRO_FEATURES.map((f) => f.id)).toEqual([
			'routing-rules',
			'modifier-inversion',
			'lru-tab-cap',
			'rule-tester',
		]);
		for (const f of PRO_FEATURES) expect(f.line).toMatch(/^[A-Z].{20,160}\.$/);
		expect(whatProFeatures().map((f) => f.line)).toEqual(PRO_FEATURES.map((f) => f.line));
	});

	it('each listed feature has its Pro gate in src', () => {
		expect(missingGates(PRO_FEATURES, read)).toEqual([]);
	});

	it('negative control: a listed feature without a gate in src fails the gate check', () => {
		const ghost = {
			id: 'ghost',
			line: 'Sync open tab groups to a remote cloud dashboard automatically.',
			gate: { file: 'src/main.ts', text: "if (!this.needPro('Cloud tab sync')) return;" },
		};
		expect(missingGates([...PRO_FEATURES, ghost], read)).toEqual(['ghost']);
	});

	it('the README Pro section has the same lines and the same price text', () => {
		const readme = read('README.md') ?? '';
		const section = readme.slice(readme.indexOf('\n## Pro\n'));
		expect(section.startsWith('\n## Pro\n')).toBe(true);
		for (const f of PRO_FEATURES) expect(section).toContain(`\n- ${f.line}\n`);
		expect(section).toContain(PRO_UI.priceText);
	});
});

describe('What Pro adds: price and button', () => {
	it('the Sponsor $29 once and $9/mo buttons open the dual-tier checkout URLs with metadata_source', () => {
		const m = whatProModel(
			null,
			{ pluginId: manifest.id, features: PRO_FEATURES, priceText: PRO_UI.priceText },
			SPONSORS,
		);
		expect(m.sponsorText).toBe('Sponsor $29 once');
		expect(m.sponsorUrl).toBe(
			'https://github.com/sponsors/theluckystrike/sponsorships?tier_id=690565&frequency=one-time&metadata_source=new-tab-link-router-whatpro-all',
		);
		expect(m.sponsorUrl).toBe(whatProUrl(SPONSORS, manifest.id));
		expect(m.priceText).toBe(PRO_UI.priceText);
		expect(TIER2_CUTOFF_MS).toBe(Date.parse('2026-12-04T00:00:00Z'));
		expect(PRO_SPONSOR_CHECKOUT_URL_V2).toContain('tier_id=690565&frequency=one-time');
		expect(PRO_MONTHLY_CHECKOUT_URL_V2).toContain('tier_id=690564&frequency=recurring');
		expect(monthlySponsorUrl({ ...SPONSORS, source: manifest.id })).toContain(
			'tier_id=690564&frequency=recurring',
		);
		expect(PRO_VALUE_HEADLINE).toContain('278+');
	});
});

describe('What Pro adds: interactive demos', () => {
	const codes = (el: HTMLElement): string[] => [...el.querySelectorAll('code')].map((c) => c.textContent ?? '');

	it('runs all 4 demos cleanly without mutating SAMPLE_ROUTER_DATA', () => {
		const snapshot = JSON.stringify(SAMPLE_ROUTER_DATA);
		for (const f of PRO_FEATURES) {
			const el = runDemo(f.id);
			expect(codes(el).length).toBeGreaterThan(0);
			expect(el.textContent).not.toContain('could not run');
		}
		expect(JSON.stringify(SAMPLE_ROUTER_DATA)).toBe(snapshot);
	});

	it('routing-rules demo routes PDF to split right and daily note to pinned tab', () => {
		const out = codes(runDemo('routing-rules')).join('\n');
		expect(out).toContain('Split right pane');
		expect(out).toContain('Pinned tab');
	});

	it('modifier-inversion demo shows Alt+Click inverting to Current tab', () => {
		const out = codes(runDemo('modifier-inversion')).join('\n');
		expect(out).toContain('Current tab');
		expect(out).toContain('inverted: yes');
	});

	it('lru-tab-cap demo selects unmodified tab-2 for auto-close', () => {
		const out = codes(runDemo('lru-tab-cap')).join('\n');
		expect(out).toContain('tab-2');
	});
});

describe('What Pro adds: entry points', () => {
	const main = read('src/main.ts') ?? '';
	const settings = read('src/settings.ts') ?? '';

	it('has one command and opens the window only from a user action', () => {
		expect(main).toContain("this.addCommand({");
		expect(main).toContain("id: 'what-pro-adds',");
		expect(main).toContain('name: WHAT_PRO_TITLE,');
		expect(main).toContain('callback: () => this.openWhatPro(),');
		const onload = main.slice(main.indexOf('async onload()'), main.indexOf('onunload()'));
		expect(onload).toContain('bindWhatPro(() => this.openWhatPro());');
	});

	it('has the settings button and the notice link', () => {
		expect(settings).toContain('sponsorsSettingItemsWithWhatPro(p.pro, PRO_UI, () => p.openWhatPro())');
		expect(read('src/pro.ts')).toContain('showProNoticeWithWhatPro(manager, lead, () => whatPro?.());');
	});
});
