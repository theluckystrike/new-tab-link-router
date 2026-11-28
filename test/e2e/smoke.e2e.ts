import { browser, expect } from '@wdio/globals';
import { pluginId, reloadPlugin } from './load';

async function setPro(on: boolean): Promise<void> {
	await browser.executeObsidian(
		async ({ app }, id, value) => {
			interface Pro {
				opts: { http: unknown };
				refreshNow(): Promise<void>;
				signOut(): void;
			}
			const p = (app as unknown as { plugins: { plugins: Record<string, { pro: Pro }> } }).plugins.plugins[id]!;
			if (!value) {
				p.pro.signOut();
				return;
			}
			const reply = {
				status: 200,
				json: {
					data: {
						viewer: { login: 'demo-reader' },
						user: {
							sponsorshipForViewerAsSponsor: {
								isActive: true,
								isOneTimePayment: false,
								tier: { name: '$5 a month', monthlyPriceInCents: 500 },
							},
						},
					},
				},
			};
			p.pro.opts.http = () => Promise.resolve(reply);
			app.secretStorage.setSecret(`${id}-github-token`, `gho_${'0'.repeat(36)}`);
			await p.pro.refreshNow();
		},
		pluginId,
		on,
	);
}

describe(`${pluginId} smoke test`, function () {
	it('is enabled and reloads with no console errors', async function () {
		const state = await reloadPlugin(pluginId);
		expect(state).toEqual({ enabled: true, reloaded: true, errors: [] });
	});

	it('routes files to new tabs, deduplicates existing tabs, toggles via status bar, and shows Free upgrade card', async function () {
		await setPro(false);

		await browser.executeObsidian(async ({ app }) => {
			if (!(await app.vault.adapter.exists('Daily'))) {
				await app.vault.adapter.mkdir('Daily');
			}
			await app.vault.adapter.write('Welcome.md', '# Welcome\n\nSee [[Target]] and [[Daily/2026-11-27]].\n');
			await app.vault.adapter.write('Target.md', '# Target note\n\nOpened in a new tab.\n');
			await app.vault.adapter.write('Daily/2026-11-27.md', '# Daily 2026-11-27\n\nDaily note.\n');
		});

		const freeResult = await browser.executeObsidian(async ({ app }, id) => {
			interface NtlrPlugin {
				routeFile(file: unknown, source?: string): Promise<{ action: string; target: string }>;
				toggleRouting(): Promise<void>;
				openRuleTesterModal(path?: string): void;
				settings: { enabled: boolean };
			}
			const plugin = (app as unknown as { plugins: { plugins: Record<string, NtlrPlugin> } }).plugins.plugins[id]!;
			const target = app.vault.getAbstractFileByPath('Target.md');
			const first = await plugin.routeFile(target, 'internal-link');
			const second = await plugin.routeFile(target, 'file-explorer');

			await plugin.toggleRouting();
			const afterToggleOff = plugin.settings.enabled;
			await plugin.toggleRouting();
			const afterToggleOn = plugin.settings.enabled;

			plugin.openRuleTesterModal('Daily/2026-11-27.md');
			await new Promise((r) => setTimeout(r, 250));
			const upgradeLink = activeDocument.querySelector<HTMLAnchorElement>('.ntlr-modal a.ntlr-upgrade-link');
			const upgradeHref = upgradeLink?.getAttribute('href') ?? '';
			const closeBtns = activeDocument.querySelectorAll<HTMLButtonElement>('.ntlr-modal .ntlr-footer button');
			closeBtns[closeBtns.length - 1]?.click();

			const statusBarText = activeDocument.querySelector('.ntlr-status-bar')?.textContent ?? '';
			return { first, second, afterToggleOff, afterToggleOn, upgradeHref, statusBarText };
		}, pluginId);

		expect(freeResult.first.action).toBe('open');
		expect(freeResult.first.target).toBe('new-tab');
		expect(freeResult.second.action).toBe('focus-existing');
		expect(freeResult.afterToggleOff).toBe(false);
		expect(freeResult.afterToggleOn).toBe(true);
		expect(freeResult.upgradeHref).toContain('notemods.com/pro/go?p=new-tab-link-router&s=tester');
		expect(freeResult.statusBarText).toContain('New tab: On');
	});

	it('unlocks Pro folder routing rules, modifier inversion, and rule tester simulation', async function () {
		await setPro(true);

		const proCheck = await browser.executeObsidian(async ({ app }, id) => {
			interface NtlrPlugin {
				setSetting(key: string, value: unknown): Promise<void>;
				routeFile(
					file: unknown,
					source?: string,
					modifiers?: { altKey: boolean; shiftKey: boolean; modKey: boolean },
				): Promise<{ action: string; target: string; matchedRuleId: string | null; invertedByModifier: boolean }>;
				simulateRoutePro(
					path: string,
					tags: string[],
					modifiers: { altKey: boolean; shiftKey: boolean; modKey: boolean },
				): { decision: { target: string; matchedRuleId: string | null } } | null;
			}
			const plugin = (app as unknown as { plugins: { plugins: Record<string, NtlrPlugin> } }).plugins.plugins[id]!;
			await plugin.setSetting('enableRoutingRules', true);
			await plugin.setSetting('enableModifierInversion', true);
			const daily = app.vault.getAbstractFileByPath('Daily/2026-11-27.md');
			const dailyDecision = await plugin.routeFile(daily, 'file-explorer', {
				altKey: false,
				shiftKey: false,
				modKey: false,
			});
			const pdfSim = plugin.simulateRoutePro('Docs/Manual.pdf', [], {
				altKey: false,
				shiftKey: false,
				modKey: false,
			});
			// Active tab is now the pinned Daily tab -> Alt+Click must protect pinned tab.
			const pinnedModSim = plugin.simulateRoutePro('Notes/Unopened.md', [], {
				altKey: true,
				shiftKey: false,
				modKey: false,
			});
			// Switch back to unpinned Target.md tab -> Alt+Click inverts to current-tab.
			const target = app.vault.getAbstractFileByPath('Target.md');
			await plugin.routeFile(target, 'file-explorer', {
				altKey: false,
				shiftKey: false,
				modKey: false,
			});
			const modSim = plugin.simulateRoutePro('Notes/Unopened.md', [], {
				altKey: true,
				shiftKey: false,
				modKey: false,
			});
			return { dailyDecision, pdfSim, pinnedModSim, modSim };
		}, pluginId);

		expect(proCheck.dailyDecision.target).toBe('pinned-tab');
		expect(proCheck.pdfSim?.decision.target).toBe('split-right');
		expect(proCheck.pinnedModSim?.decision.target).toBe('new-tab');
		expect(proCheck.modSim?.decision.target).toBe('current-tab');

		await setPro(false);
	});

	it('opens the settings tab and renders controls cleanly without error', async function () {
		const settingsCheck = await browser.executeObsidian(async ({ app }, id) => {
			interface SettingApi {
				open(): void;
				openTabById(tabId: string): void;
				close(): void;
			}
			const setting = (app as unknown as { setting: SettingApi }).setting;
			const errors: string[] = [];
			const originalError = console.error;
			console.error = (...args: unknown[]) => {
				errors.push(args.map(String).join(' '));
				originalError(...args);
			};
			try {
				setting.open();
				setting.openTabById(id);
				await new Promise((r) => setTimeout(r, 350));
				const content = activeDocument.querySelector<HTMLElement>(
					'.modal.mod-settings .vertical-tab-content, .vertical-tab-content',
				);
				const text = content?.textContent ?? '';
				const controls = content?.querySelectorAll('input, select, button, .checkbox-container').length ?? 0;
				return {
					hasContent: Boolean(content),
					hasEnableSetting: text.includes('Enable new-tab routing'),
					hasDedupSetting: text.includes('Deduplicate open tabs'),
					hasPinnedSetting: text.includes('Respect pinned tabs'),
					hasProSection: text.includes('Pro'),
					controlsCount: controls,
					errors,
				};
			} finally {
				console.error = originalError;
				setting.close();
			}
		}, pluginId);

		expect(settingsCheck.hasContent).toBe(true);
		expect(settingsCheck.hasEnableSetting).toBe(true);
		expect(settingsCheck.hasDedupSetting).toBe(true);
		expect(settingsCheck.hasPinnedSetting).toBe(true);
		expect(settingsCheck.hasProSection).toBe(true);
		expect(settingsCheck.controlsCount).toBeGreaterThanOrEqual(6);
		expect(settingsCheck.errors).toEqual([]);
	});
});
