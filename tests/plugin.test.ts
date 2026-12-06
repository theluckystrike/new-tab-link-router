import { describe, expect, it, vi } from 'vitest';
import { App, FileView, Modal, TFile, WorkspaceLeaf } from 'obsidian';
import manifest from '../manifest.json';
import NewTabLinkRouterPlugin from '../src/main';
import { proUpgradeUrl } from '../src/pro';
import { NewTabLinkRouterSettingTab } from '../src/settings';
import { RuleManagerModal, RuleTesterModal } from '../src/modals';

function createMockFile(app: App, path: string): TFile {
	const fileCtor = TFile as unknown as { create__(vault: unknown, path: string): TFile };
	const file = fileCtor.create__(app.vault, path);
	file.path = path;
	file.name = path.split('/').pop() ?? path;
	const dot = file.name.lastIndexOf('.');
	file.basename = dot > 0 ? file.name.slice(0, dot) : file.name;
	file.extension = dot > 0 ? file.name.slice(dot + 1).toLowerCase() : '';
	return file;
}

function createMockLeaf(
	app: App,
	id: string,
	file: TFile | null,
	pinned = false,
): WorkspaceLeaf {
	const leaf = Object.create(WorkspaceLeaf.prototype) as WorkspaceLeaf & {
		id: string;
		pinned: boolean;
		openFile: ReturnType<typeof vi.fn>;
		setPinned: ReturnType<typeof vi.fn>;
		detach: ReturnType<typeof vi.fn>;
		getRoot: () => unknown;
		getViewState: () => { pinned: boolean };
		view: FileView;
	};
	leaf.id = id;
	leaf.pinned = pinned;
	const view = Object.create(FileView.prototype) as FileView;
	view.file = file;
	leaf.view = view;
	leaf.getRoot = () => app.workspace.rootSplit;
	leaf.getViewState = () => ({ pinned: leaf.pinned });
	leaf.openFile = vi.fn(async (f: TFile) => {
		leaf.view.file = f;
	});
	leaf.setPinned = vi.fn((p: boolean) => {
		leaf.pinned = p;
	});
	leaf.detach = vi.fn();
	return leaf;
}

describe('NewTabLinkRouterPlugin', () => {
	it('routes files to new tabs, deduplicates existing tabs, and toggles routing via status bar', async () => {
		const app = new App();
		const home = createMockFile(app, 'Home.md');
		const alpha = createMockFile(app, 'Notes/Alpha.md');
		const leaves: WorkspaceLeaf[] = [createMockLeaf(app, 'leaf-home', home, false)];
		let activeLeaf = leaves[0]!;

		app.workspace.iterateAllLeaves = (cb: (leaf: WorkspaceLeaf) => unknown) => {
			for (const l of leaves) cb(l);
		};
		app.workspace.getMostRecentLeaf = () => activeLeaf;
		app.workspace.setActiveLeaf = vi.fn((leaf: WorkspaceLeaf) => {
			activeLeaf = leaf;
		});
		app.workspace.revealLeaf = vi.fn(async () => undefined);
		app.workspace.getLeaf = vi.fn((newLeaf?: unknown) => {
			if (newLeaf === false) return activeLeaf;
			const created = createMockLeaf(app, `leaf-${leaves.length + 1}`, null, false);
			leaves.push(created);
			return created;
		}) as unknown as App['workspace']['getLeaf'];

		const plugin = new NewTabLinkRouterPlugin(app, manifest);
		await plugin.onload();

		// 1. Open Alpha.md -> new tab
		const first = await plugin.routeFile(alpha, 'internal-link');
		expect(first.action).toBe('open');
		expect(first.target).toBe('new-tab');
		expect(leaves.length).toBe(2);

		// 2. Click Alpha.md again -> deduplicates and focuses existing leaf
		const second = await plugin.routeFile(alpha, 'file-explorer');
		expect(second.action).toBe('focus-existing');
		expect(second.existingLeafId).toBe('leaf-2');
		expect(leaves.length).toBe(2);

		// 3. Toggle routing off -> passthrough
		await plugin.toggleRouting();
		expect(plugin.settings.enabled).toBe(false);
		const paused = await plugin.routeFile(alpha, 'internal-link');
		expect(paused.action).toBe('passthrough');

		plugin.onunload();
	});

	it('applies Pro routing rules, modifier inversion, and LRU tab cap when Pro is active', async () => {
		const app = new App();
		const pdf = createMockFile(app, 'Docs/Guide.pdf');
		const daily = createMockFile(app, 'Daily/2026-11-27.md');
		const noteA = createMockFile(app, 'Notes/A.md');
		const noteB = createMockFile(app, 'Notes/B.md');

		const leaves: WorkspaceLeaf[] = [
			createMockLeaf(app, 'leaf-1', noteA, false),
			createMockLeaf(app, 'leaf-2', noteB, false),
		];
		let activeLeaf = leaves[1]!;

		app.workspace.iterateAllLeaves = (cb: (leaf: WorkspaceLeaf) => unknown) => {
			for (const l of leaves) cb(l);
		};
		app.workspace.getMostRecentLeaf = () => activeLeaf;
		app.workspace.setActiveLeaf = vi.fn((leaf: WorkspaceLeaf) => {
			activeLeaf = leaf;
		});
		app.workspace.revealLeaf = vi.fn(async () => undefined);
		app.workspace.getLeaf = vi.fn((newLeaf?: unknown) => {
			if (newLeaf === false) return activeLeaf;
			const created = createMockLeaf(app, `leaf-${leaves.length + 1}`, null, false);
			leaves.push(created);
			return created;
		}) as unknown as App['workspace']['getLeaf'];

		const plugin = new NewTabLinkRouterPlugin(app, manifest);
		await plugin.onload();
		vi.spyOn(plugin, 'isProActive').mockReturnValue(true);
		await plugin.setSetting('enableRoutingRules', true);
		await plugin.setSetting('enableModifierInversion', true);

		// PDF -> split-right via starter preset rule
		const pdfDecision = await plugin.routeFile(pdf, 'internal-link');
		expect(pdfDecision.target).toBe('split-right');
		expect(app.workspace.getLeaf).toHaveBeenCalledWith('split', 'vertical');

		// Daily -> pinned-tab via starter preset rule
		const dailyDecision = await plugin.routeFile(daily, 'file-explorer');
		expect(dailyDecision.target).toBe('pinned-tab');
		const dailyLeaf = leaves[leaves.length - 1]!;
		expect(dailyLeaf.setPinned).toHaveBeenCalledWith(true);

		// Enable maxOpenTabs = 3 and enforce LRU
		await plugin.setSetting('enableMaxTabCap', true);
		await plugin.setSetting('maxOpenTabs', 3);
		const closed = plugin.enforceTabCap(false);
		expect(closed.length).toBeGreaterThanOrEqual(1);

		plugin.onunload();
	});

	it('renders contextual Pro upgrade cards in Free mode and exposes settings definitions', async () => {
		const app = new App();
		app.workspace.iterateAllLeaves = () => undefined;
		app.workspace.getMostRecentLeaf = () => null;
		const plugin = new NewTabLinkRouterPlugin(app, manifest);
		await plugin.onload();

		const opened: Modal[] = [];
		const spy = vi.spyOn(Modal.prototype, 'open').mockImplementation(function (this: Modal) {
			opened.push(this);
			this.onOpen();
		});

		plugin.openRuleManagerModal();
		plugin.openRuleTesterModal('Docs/Guide.pdf');
		expect(opened.length).toBe(2);

		const rulesLink = opened[0]!.contentEl.querySelector('a.ntlr-upgrade-link');
		expect(rulesLink?.getAttribute('href')).toBe(proUpgradeUrl('rules'));

		const testerLink = opened[1]!.contentEl.querySelector('a.ntlr-upgrade-link');
		expect(testerLink?.getAttribute('href')).toBe(proUpgradeUrl('tester'));
		spy.mockRestore();

		const tab = new NewTabLinkRouterSettingTab(app, plugin);
		const defs = tab.getSettingDefinitions();
		expect(defs.length).toBeGreaterThanOrEqual(7);
		expect(tab.getControlValue('deduplicateTabs')).toBe(true);
		await tab.setControlValue('deduplicateTabs', false);
		expect(plugin.settings.deduplicateTabs).toBe(false);

		// Free user hitting Pro setting gate keeps persisted setting unchanged
		await tab.setControlValue('enableMaxTabCap', true);
		expect(plugin.settings.enableMaxTabCap).toBe(false);

		plugin.onunload();
	});

	it('navigates to heading subpath on deduplicated open tab and passes through Shift+Click in File Explorer', async () => {
		const app = new App();
		const alpha = createMockFile(app, 'Notes/Alpha.md');
		const leafAlpha = createMockLeaf(app, 'leaf-alpha', alpha, false);
		const leaves: WorkspaceLeaf[] = [leafAlpha];
		let activeLeaf = leafAlpha;

		app.workspace.iterateAllLeaves = (cb: (leaf: WorkspaceLeaf) => unknown) => {
			for (const l of leaves) cb(l);
		};
		app.workspace.getMostRecentLeaf = () => activeLeaf;
		app.workspace.getActiveFile = () => alpha;
		app.workspace.setActiveLeaf = vi.fn((leaf: WorkspaceLeaf) => {
			activeLeaf = leaf;
		});
		app.workspace.revealLeaf = vi.fn(async () => undefined);
		app.vault.getAbstractFileByPath = (p: string) => (p === 'Notes/Alpha.md' ? alpha : null);

		const plugin = new NewTabLinkRouterPlugin(app, manifest);
		await plugin.onload();

		// Deduplicated route with subpath must pass subpath to existing leaf
		const decision = await plugin.routeFile(alpha, 'internal-link', { altKey: false, shiftKey: false, modKey: false }, '#Section 2');
		expect(decision.action).toBe('focus-existing');
		expect(leafAlpha.openFile).toHaveBeenCalledWith(alpha, { eState: { subpath: '#Section 2' } });

		// Shift+Click on File Explorer item in Free mode must NOT be intercepted (preserves multi-select)
		const navItem = document.createElement('div');
		navItem.className = 'nav-file-title';
		navItem.setAttribute('data-path', 'Notes/Alpha.md');
		document.body.appendChild(navItem);
		const shiftEvt = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, shiftKey: true });
		navItem.dispatchEvent(shiftEvt);
		expect(shiftEvt.defaultPrevented).toBe(false);

		// Normal click on File Explorer item IS intercepted
		const plainEvt = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
		navItem.dispatchEvent(plainEvt);
		expect(plainEvt.defaultPrevented).toBe(true);
		navItem.remove();

		// Same-note anchor link [[#Section 2]] passes through natively without opening a duplicate tab
		const anchorEl = document.createElement('a');
		anchorEl.className = 'internal-link';
		anchorEl.setAttribute('data-href', '#Section 2');
		document.body.appendChild(anchorEl);
		const anchorEvt = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
		anchorEl.dispatchEvent(anchorEvt);
		expect(anchorEvt.defaultPrevented).toBe(false);
		anchorEl.remove();

		// Free user calling simulateRoutePro gets null (Pro gated)
		expect(
			plugin.simulateRoutePro('Notes/Alpha.md', [], { altKey: false, shiftKey: false, modKey: false }),
		).toBeNull();

		plugin.onunload();
	});

	it('deduplicates DeferredView tabs using getViewState().state.file', async () => {
		const app = new App();
		const beta = createMockFile(app, 'Notes/Beta.md');
		const deferredLeaf = Object.create(WorkspaceLeaf.prototype) as WorkspaceLeaf & {
			id: string;
			getRoot: () => unknown;
			getViewState: () => { type: string; state: { file: string }; pinned: boolean };
			view: Record<string, unknown>;
		};
		deferredLeaf.id = 'leaf-deferred';
		deferredLeaf.view = {}; // Not a FileView (simulates Obsidian DeferredView)
		deferredLeaf.getRoot = () => app.workspace.rootSplit;
		deferredLeaf.getViewState = () => ({ type: 'markdown', state: { file: 'Notes/Beta.md' }, pinned: false });

		app.workspace.iterateAllLeaves = (cb: (leaf: WorkspaceLeaf) => unknown) => {
			cb(deferredLeaf);
		};
		app.workspace.getMostRecentLeaf = () => null;
		app.workspace.setActiveLeaf = vi.fn();
		app.workspace.revealLeaf = vi.fn(async () => undefined);

		const plugin = new NewTabLinkRouterPlugin(app, manifest);
		await plugin.onload();

		const decision = await plugin.routeFile(beta, 'file-explorer');
		expect(decision.action).toBe('focus-existing');
		expect(decision.existingLeafId).toBe('leaf-deferred');
		expect(app.workspace.revealLeaf).toHaveBeenCalledWith(deferredLeaf);

		plugin.onunload();
	});

	it('exposes ARIA labels, Alt+ArrowUp rule reordering, and live tester status region in modals', async () => {
		const app = new App();
		const plugin = new NewTabLinkRouterPlugin(app, manifest);
		await plugin.onload();
		vi.spyOn(plugin, 'isProActive').mockReturnValue(true);

		plugin.settings.rules = [
			{
				id: 'r1',
				name: 'Daily notes',
				enabled: true,
				matchType: 'folder',
				pattern: 'Daily',
				target: 'pinned-tab',
				deduplicate: true,
			},
			{
				id: 'r2',
				name: 'PDFs right',
				enabled: true,
				matchType: 'extension',
				pattern: 'pdf',
				target: 'split-right',
				deduplicate: true,
			},
		];

		const manager = new RuleManagerModal(app, plugin);
		manager.onOpen();

		expect(manager.contentEl.querySelector('.ntlr-toolbar')?.getAttribute('role')).toBe('toolbar');
		expect(manager.contentEl.querySelector('.ntlr-rule-list')?.getAttribute('role')).toBe('list');
		const rows = manager.contentEl.querySelectorAll<HTMLElement>('.ntlr-rule-row');
		expect(rows.length).toBe(2);
		expect(rows[0]?.getAttribute('role')).toBe('listitem');
		expect(rows[0]?.querySelector('.ntlr-rule-name')?.getAttribute('aria-label')).toBe('Rule name');
		expect(rows[0]?.querySelector('.ntlr-rule-pattern')?.getAttribute('aria-label')).toBe('Match pattern');

		// Alt+ArrowUp on second rule moves it to index 0
		rows[1]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', altKey: true, bubbles: true }));
		const reordered = manager.contentEl.querySelectorAll<HTMLElement>('.ntlr-rule-row');
		expect(reordered[0]?.getAttribute('data-rule-id')).toBe('r2');
		manager.onClose();

		const tester = new RuleTesterModal(app, plugin, 'Docs/Spec.pdf');
		tester.onOpen();
		const resultEl = tester.contentEl.querySelector('.ntlr-tester-result');
		expect(resultEl?.getAttribute('role')).toBe('status');
		expect(resultEl?.getAttribute('aria-live')).toBe('polite');
		tester.onClose();

		plugin.onunload();
	});
});
