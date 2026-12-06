import {
	FileView,
	getAllTags,
	Notice,
	parseLinktext,
	Platform,
	Plugin,
	TextFileView,
	TFile,
	type WorkspaceLeaf,
} from 'obsidian';
import type { SponsorsManager } from './license/index';
import { WHAT_PRO_TITLE, createGitHubSponsors, type WhatProModal } from './license/github-obsidian';
import { setupHello } from './hello/index';
import WHATS_NEW from './whats-new.json';
import { RuleManagerModal, RuleTesterModal } from './modals';
import { bindPro, bindWhatPro, isPro, onProChange, proNotice, SPONSORS } from './pro';
import {
	findDuplicateTabIds,
	normalizeVaultPath,
	resolveRoute,
	selectLruTabsToClose,
} from './router-engine';
import { DEFAULT_SETTINGS, NewTabLinkRouterSettingTab, normalizeSettings } from './settings';
import type {
	ClickSource,
	ModifierState,
	NewTabLinkRouterSettings,
	OpenTabInfo,
	RouteDecision,
	RoutingRule,
	RoutingTestResult,
} from './types';
import { openWhatPro } from './what-pro';

const PRO_TICK_MS = 6 * 60 * 60 * 1000;

interface LeafWithMeta extends WorkspaceLeaf {
	id?: string;
	pinned?: boolean;
}

interface ViewWithDirty {
	dirty?: boolean;
}

export default class NewTabLinkRouterPlugin extends Plugin {
	settings: NewTabLinkRouterSettings = normalizeSettings(DEFAULT_SETTINGS);
	pro: SponsorsManager | null = null;
	private settingTab: NewTabLinkRouterSettingTab | null = null;
	private statusBarEl: HTMLElement | null = null;
	private readonly leafIds = new WeakMap<WorkspaceLeaf, string>();
	private readonly leafAccessTimes = new Map<string, number>();
	private nextLeafSeq = 1;
	private accessTick = 1;
	private enforcingTabCap = false;

	async onload(): Promise<void> {
		setupHello(this, WHATS_NEW);
		await this.loadSettings();

		const pro = createGitHubSponsors(this.app, this.manifest.id, SPONSORS, this);
		pro.init();
		this.pro = pro;
		bindPro(pro);
		bindWhatPro(() => this.openWhatPro());
		this.register(
			onProChange(() => {
				this.updateSettingTab();
				this.refreshStatusBar();
			}),
		);

		this.settingTab = new NewTabLinkRouterSettingTab(this.app, this);
		this.addSettingTab(this.settingTab);

		if (!Platform.isMobile) {
			this.statusBarEl = this.addStatusBarItem();
			this.statusBarEl.addClass('ntlr-status-bar');
			this.statusBarEl.setAttribute('role', 'button');
			this.statusBarEl.setAttribute('tabindex', '0');
			this.registerDomEvent(this.statusBarEl, 'click', () => {
				void this.toggleRouting();
			});
			this.registerDomEvent(this.statusBarEl, 'keydown', (evt: KeyboardEvent) => {
				if (evt.key === 'Enter' || evt.key === ' ') {
					evt.preventDefault();
					void this.toggleRouting();
				}
			});
			this.refreshStatusBar();
		}

		this.registerCommands();
		this.registerWorkspaceHooks();

		this.registerInterval(
			window.setInterval(() => {
				void this.pro?.refresh();
			}, PRO_TICK_MS),
		);
	}

	onunload(): void {
		bindPro(null);
		bindWhatPro(null);
		this.leafAccessTimes.clear();
		this.statusBarEl = null;
		this.settingTab = null;
	}

	isProActive(): boolean {
		return isPro();
	}

	openWhatPro(): WhatProModal {
		return openWhatPro(this.app, this.pro, this.manifest.id, this.manifest.name);
	}

	private needPro(feature: string): boolean {
		if (this.isProActive()) return true;
		proNotice(`${feature} needs Pro.`);
		return false;
	}

	private registerCommands(): void {
		this.addCommand({
			id: 'toggle-router',
			name: 'Toggle new-tab routing',
			callback: () => {
				void this.toggleRouting();
			},
		});
		this.addCommand({
			id: 'deduplicate-open-tabs',
			name: 'Deduplicate open tabs',
			callback: () => {
				this.deduplicateOpenTabs();
			},
		});
		this.addCommand({
			id: 'configure-routing-rules',
			name: 'Configure routing rules',
			callback: () => {
				this.openRuleManagerModal();
			},
		});
		this.addCommand({
			id: 'open-rule-tester',
			name: 'Open routing rule tester',
			callback: () => {
				this.openRuleTesterModal();
			},
		});
		this.addCommand({
			id: 'what-pro-adds',
			name: WHAT_PRO_TITLE,
			callback: () => this.openWhatPro(),
		});
	}

	private registerWorkspaceHooks(): void {
		const attachDocument = (doc: Document): void => {
			this.registerDomEvent(doc, 'click', (evt: MouseEvent) => {
				this.handleDocumentClick(evt);
			}, true);
		};

		const mainDoc =
			this.app.workspace.containerEl?.ownerDocument ??
			(typeof activeDocument !== 'undefined' ? activeDocument : null);
		if (mainDoc) {
			attachDocument(mainDoc);
		}

		this.registerEvent(
			this.app.workspace.on('window-open', (_workspaceWindow, win) => {
				if (win?.document) {
					attachDocument(win.document);
				}
			}),
		);

		this.registerEvent(
			this.app.workspace.on('active-leaf-change', (leaf) => {
				if (leaf) {
					this.recordLeafAccess(leaf);
				}
			}),
		);

		this.registerEvent(
			this.app.workspace.on('layout-change', () => {
				this.pruneStaleAccessTimes();
				this.seedOpenLeafAccessTimes();
				if (this.isProActive() && this.settings.enableMaxTabCap) {
					this.enforceTabCap(false);
				}
			}),
		);

		this.app.workspace.onLayoutReady(() => {
			this.seedOpenLeafAccessTimes();
		});
		this.seedOpenLeafAccessTimes();
	}

	private seedOpenLeafAccessTimes(): void {
		this.app.workspace.iterateAllLeaves((leaf) => {
			if (this.isMainWorkspaceLeaf(leaf)) {
				const id = this.getLeafId(leaf);
				if (!this.leafAccessTimes.has(id)) {
					this.leafAccessTimes.set(id, this.accessTick++);
				}
			}
		});
	}

	private getLeafId(leaf: WorkspaceLeaf): string {
		const existing = this.leafIds.get(leaf);
		if (existing) return existing;
		const nativeId = (leaf as LeafWithMeta).id;
		const id = typeof nativeId === 'string' && nativeId.length > 0 ? nativeId : `ntlr-leaf-${this.nextLeafSeq++}`;
		this.leafIds.set(leaf, id);
		return id;
	}

	private recordLeafAccess(leaf: WorkspaceLeaf): void {
		const id = this.getLeafId(leaf);
		this.leafAccessTimes.set(id, this.accessTick++);
	}

	private pruneStaleAccessTimes(): void {
		const activeIds = new Set<string>();
		this.app.workspace.iterateAllLeaves((leaf) => {
			activeIds.add(this.getLeafId(leaf));
		});
		for (const key of this.leafAccessTimes.keys()) {
			if (!activeIds.has(key)) {
				this.leafAccessTimes.delete(key);
			}
		}
	}

	private isMainWorkspaceLeaf(leaf: WorkspaceLeaf): boolean {
		const root = leaf.getRoot();
		return root === this.app.workspace.rootSplit;
	}

	private isLeafPinned(leaf: WorkspaceLeaf | null): boolean {
		if (!leaf) return false;
		const meta = leaf as LeafWithMeta;
		if (typeof meta.pinned === 'boolean') return meta.pinned;
		const viewState = leaf.getViewState();
		return Boolean(viewState.pinned);
	}

	private isLeafDirty(leaf: WorkspaceLeaf): boolean {
		const view = leaf.view;
		if (view instanceof TextFileView) {
			const maybeDirty = (view as unknown as ViewWithDirty).dirty;
			if (typeof maybeDirty === 'boolean') return maybeDirty;
		}
		return false;
	}

	private getLeafFilePath(leaf: WorkspaceLeaf | null): string {
		if (!leaf) return '';
		if (leaf.view instanceof FileView && leaf.view.file) {
			return leaf.view.file.path;
		}
		const state = leaf.getViewState().state;
		if (state && typeof state === 'object') {
			const maybeFile = state.file;
			if (typeof maybeFile === 'string') return maybeFile;
		}
		return '';
	}

	private findLeafForElement(el: HTMLElement): WorkspaceLeaf | null {
		let found: WorkspaceLeaf | null = null;
		this.app.workspace.iterateAllLeaves((leaf) => {
			if (found) return;
			const viewContainer = (leaf.view as { containerEl?: HTMLElement } | null)?.containerEl;
			if (viewContainer && viewContainer.contains(el)) {
				found = leaf;
			}
		});
		return found;
	}

	private collectOpenTabs(): { tabs: OpenTabInfo[]; leafById: Map<string, WorkspaceLeaf> } {
		const tabs: OpenTabInfo[] = [];
		const leafById = new Map<string, WorkspaceLeaf>();

		this.app.workspace.iterateAllLeaves((leaf) => {
			if (!this.isMainWorkspaceLeaf(leaf)) return;
			const id = this.getLeafId(leaf);
			if (!this.leafAccessTimes.has(id)) {
				this.leafAccessTimes.set(id, this.accessTick++);
			}
			leafById.set(id, leaf);
			tabs.push({
				leafId: id,
				filePath: this.getLeafFilePath(leaf),
				pinned: this.isLeafPinned(leaf),
				dirty: this.isLeafDirty(leaf),
				lastAccessed: this.leafAccessTimes.get(id) ?? this.accessTick,
			});
		});

		return { tabs, leafById };
	}

	private getTagsForFile(file: TFile | null): string[] {
		if (!file) return [];
		const cache = this.app.metadataCache.getFileCache(file);
		if (!cache) return [];
		return getAllTags(cache) ?? [];
	}

	private extractModifiers(evt: MouseEvent): ModifierState {
		const modKey = Platform.isMacOS || Platform.isIosApp ? evt.metaKey : evt.ctrlKey;
		return {
			altKey: evt.altKey,
			shiftKey: evt.shiftKey,
			modKey,
		};
	}

	private hasUnhandledModifier(evt: MouseEvent): boolean {
		const isApple = Platform.isMacOS || Platform.isIosApp;
		const modKey = isApple ? evt.metaKey : evt.ctrlKey;
		const otherMeta = isApple ? evt.ctrlKey : evt.metaKey;
		if (otherMeta) return true;

		const anyPressed = evt.altKey || evt.shiftKey || modKey;
		if (!anyPressed) return false;

		if (!this.isProActive() || !this.settings.enableModifierInversion || this.settings.inversionModifier === 'none') {
			return true;
		}

		const want = this.settings.inversionModifier;
		if (want === 'alt') return !evt.altKey || evt.shiftKey || modKey;
		if (want === 'shift') return !evt.shiftKey || evt.altKey || modKey;
		if (want === 'mod') return !modKey || evt.altKey || evt.shiftKey;
		return true;
	}

	private resolveLivePreviewLink(el: HTMLElement, sourceFile: TFile | null): string {
		const linkToken = el.closest('.cm-hmd-internal-link');
		if (!linkToken || !linkToken.instanceOf(HTMLElement)) return '';
		const raw = (linkToken.textContent ?? '').trim();
		const cleaned = raw.replace(/^\[\[+/, '').replace(/\]\]+$/, '').split('|')[0]?.trim() ?? '';
		if (!cleaned) return '';

		// Resolve aliased or split-span links against metadataCache so we never open/create a note named after an alias.
		if (sourceFile) {
			const cache = this.app.metadataCache.getFileCache(sourceFile);
			const links = cache?.links ?? [];
			const matches = links.filter(
				(entry) =>
					entry.link === cleaned ||
					entry.displayText === raw ||
					entry.displayText === cleaned,
			);
			const uniqueTargets = new Set(matches.map((entry) => entry.link));
			if (uniqueTargets.size === 1) {
				const onlyTarget = [...uniqueTargets][0];
				if (onlyTarget) return onlyTarget;
			}
			if (uniqueTargets.size > 1) {
				// Ambiguous display text across multiple links in this note; let native CM6 offset resolution handle it.
				return '';
			}
			if (!this.app.metadataCache.getFirstLinkpathDest(parseLinktext(cleaned).path, sourceFile.path)) {
				return '';
			}
		}
		return cleaned;
	}

	private hasUnhandledLivePreviewModifier(evt: MouseEvent): boolean {
		const isApple = Platform.isMacOS || Platform.isIosApp;
		const otherMeta = isApple ? evt.ctrlKey : evt.metaKey;
		if (otherMeta) return true;
		if (!evt.altKey && !evt.shiftKey) return false;
		if (!this.isProActive() || !this.settings.enableModifierInversion) return true;
		if (this.settings.inversionModifier === 'alt') return !evt.altKey || evt.shiftKey;
		if (this.settings.inversionModifier === 'shift') return !evt.shiftKey || evt.altKey;
		return true;
	}

	private handleDocumentClick(evt: MouseEvent): void {
		if (!this.settings.enabled) return;
		if (evt.defaultPrevented || evt.button !== 0) return;

		const rawTarget = evt.target;
		if (!rawTarget || typeof (rawTarget as Node).nodeType !== 'number') return;
		const node = rawTarget as Node;
		const el = node.instanceOf(HTMLElement) ? node : node.parentElement;
		if (!el) return;

		const modifiers = this.extractModifiers(evt);

		// 0. Live Preview Ctrl/Cmd+Click on internal wiki links (.cm-hmd-internal-link)
		if (
			this.settings.routeInternalLinks &&
			modifiers.modKey &&
			!this.hasUnhandledLivePreviewModifier(evt) &&
			el.closest('.cm-hmd-internal-link')
		) {
			const clickedLeaf = this.findLeafForElement(el);
			const mainSourceLeaf = clickedLeaf && this.isMainWorkspaceLeaf(clickedLeaf) ? clickedLeaf : null;
			const sourceLeafPath = this.getLeafFilePath(clickedLeaf);
			const activeFile = this.app.workspace.getActiveFile();
			const sourcePath = sourceLeafPath || activeFile?.path || '';
			const sourceFileCandidate = sourcePath ? this.app.vault.getAbstractFileByPath(sourcePath) : null;
			const sourceFile = sourceFileCandidate instanceof TFile ? sourceFileCandidate : activeFile;

			const href = this.resolveLivePreviewLink(el, sourceFile);
			if (href) {
				const parsed = parseLinktext(href);
				if (parsed.path.length === 0 && parsed.subpath.length > 0) {
					return;
				}
				const targetFile =
					parsed.path.length === 0
						? sourceFile
						: this.app.metadataCache.getFirstLinkpathDest(parsed.path, sourcePath);
				const resolvedPath =
					targetFile?.path ??
					(parsed.path ? (parsed.path.includes('.') ? parsed.path : `${parsed.path}.md`) : '');
				if (resolvedPath) {
					const lpModifiers: ModifierState = {
						altKey: modifiers.altKey,
						shiftKey: modifiers.shiftKey,
						modKey: false,
					};
					const decision = this.evaluateClick(
						resolvedPath,
						this.getTagsForFile(targetFile),
						'internal-link',
						lpModifiers,
						mainSourceLeaf,
					);
					if (decision.action !== 'passthrough') {
						evt.preventDefault();
						evt.stopPropagation();
						void this.executeRouteDecision(
							decision,
							targetFile,
							href,
							sourcePath,
							parsed.subpath,
							mainSourceLeaf,
						).catch((err) => {
							console.error('New Tab Link Router failed to route Live Preview link click:', err);
						});
					}
					return;
				}
			}
		}

		if (this.hasUnhandledModifier(evt)) return;

		if (el.isContentEditable || el.closest('.is-being-renamed, input, textarea')) {
			return;
		}

		// 1. File Explorer item click
		if (this.settings.routeFileExplorer) {
			const navTitle = el.closest('.nav-file-title');
			if (navTitle && navTitle.instanceOf(HTMLElement)) {
				const dataPath = navTitle.getAttribute('data-path');
				if (dataPath) {
					const abstract = this.app.vault.getAbstractFileByPath(dataPath);
					if (abstract instanceof TFile) {
						const decision = this.evaluateClick(abstract.path, this.getTagsForFile(abstract), 'file-explorer', modifiers);
						if (decision.action !== 'passthrough') {
							evt.preventDefault();
							evt.stopPropagation();
							void this.executeRouteDecision(decision, abstract, '', '').catch((err) => {
								console.error('New Tab Link Router failed to route file explorer click:', err);
							});
						}
						return;
					}
				}
			}
		}

		// 2. Internal link click (Reading View, Live Preview widgets, embeds)
		if (this.settings.routeInternalLinks) {
			const linkEl = el.closest('a.internal-link');
			if (linkEl && linkEl.instanceOf(HTMLElement)) {
				const href = linkEl.getAttribute('data-href') ?? linkEl.getAttribute('href') ?? '';
				if (!href) return;
				const clickedLeaf = this.findLeafForElement(linkEl);
				const mainSourceLeaf = clickedLeaf && this.isMainWorkspaceLeaf(clickedLeaf) ? clickedLeaf : null;
				const sourceLeafPath = this.getLeafFilePath(clickedLeaf);
				const activeFile = this.app.workspace.getActiveFile();
				const sourcePath = sourceLeafPath || activeFile?.path || '';
				const sourceFileCandidate = sourcePath ? this.app.vault.getAbstractFileByPath(sourcePath) : null;
				const sourceFile = sourceFileCandidate instanceof TFile ? sourceFileCandidate : activeFile;

				const parsed = parseLinktext(href);
				const linkPath = parsed.path;
				const subpath = parsed.subpath;
				// Same-note heading/block anchor links scroll the clicked pane natively.
				if (linkPath.length === 0 && subpath.length > 0) {
					return;
				}
				const targetFile =
					linkPath.length === 0
						? sourceFile
						: this.app.metadataCache.getFirstLinkpathDest(linkPath, sourcePath);
				const resolvedPath =
					targetFile?.path ??
					(linkPath ? (linkPath.includes('.') ? linkPath : `${linkPath}.md`) : '');
				if (!resolvedPath) return;

				const decision = this.evaluateClick(
					resolvedPath,
					this.getTagsForFile(targetFile),
					'internal-link',
					modifiers,
					mainSourceLeaf,
				);
				if (decision.action !== 'passthrough') {
					evt.preventDefault();
					evt.stopPropagation();
					void this.executeRouteDecision(
						decision,
						targetFile,
						href,
						sourcePath,
						subpath,
						mainSourceLeaf,
					).catch((err) => {
						console.error('New Tab Link Router failed to route internal link click:', err);
					});
				}
			}
		}
	}

	private evaluateClick(
		filePath: string,
		tags: string[],
		source: ClickSource,
		modifiers: ModifierState,
		sourceLeaf: WorkspaceLeaf | null = null,
	): RouteDecision {
		const { tabs } = this.collectOpenTabs();
		const activeLeaf = sourceLeaf ?? this.app.workspace.getMostRecentLeaf();
		const activeLeafId = activeLeaf ? this.getLeafId(activeLeaf) : null;
		const activeLeafPinned = this.isLeafPinned(activeLeaf);

		return resolveRoute(
			{
				filePath,
				tags,
				source,
				activeLeafId,
				activeLeafPinned,
				openTabs: tabs,
				modifiers,
			},
			this.settings,
			this.isProActive(),
		);
	}

	async routeFile(
		file: TFile,
		source: ClickSource = 'command',
		modifiers: ModifierState = { altKey: false, shiftKey: false, modKey: false },
		subpath = '',
	): Promise<RouteDecision> {
		const decision = this.evaluateClick(file.path, this.getTagsForFile(file), source, modifiers);
		if (decision.action !== 'passthrough') {
			await this.executeRouteDecision(decision, file, file.path, '', subpath);
		}
		return decision;
	}

	private async executeRouteDecision(
		decision: RouteDecision,
		file: TFile | null,
		rawHref: string,
		sourcePath: string,
		subpath = '',
		sourceLeaf: WorkspaceLeaf | null = null,
	): Promise<void> {
		const { leafById } = this.collectOpenTabs();

		if (decision.action === 'focus-existing' && decision.existingLeafId) {
			const existing = leafById.get(decision.existingLeafId);
			if (existing) {
				this.app.workspace.setActiveLeaf(existing, { focus: true });
				await this.app.workspace.revealLeaf(existing);
				if (subpath && file) {
					await existing.openFile(file, { eState: { subpath } });
				}
				this.recordLeafAccess(existing);
				return;
			}
		}

		const opensNewMainTab =
			decision.target !== 'current-tab' && (decision.target !== 'window' || Platform.isMobile);
		if (opensNewMainTab && this.isProActive() && this.settings.enableMaxTabCap) {
			const protectedId = sourceLeaf ? this.getLeafId(sourceLeaf) : null;
			this.enforceTabCap(true, protectedId);
		}

		if (sourceLeaf && decision.target !== 'window') {
			this.app.workspace.setActiveLeaf(sourceLeaf, { focus: false });
		}

		const leaf = this.acquireTargetLeaf(decision.target, sourceLeaf);
		if (!leaf) return;

		if (file) {
			await leaf.openFile(file, subpath ? { eState: { subpath } } : undefined);
		} else if (rawHref) {
			this.app.workspace.setActiveLeaf(leaf, { focus: true });
			await this.app.workspace.openLinkText(rawHref, sourcePath, false);
		}

		if (decision.target === 'pinned-tab') {
			leaf.setPinned(true);
		}
		this.app.workspace.setActiveLeaf(leaf, { focus: true });
		await this.app.workspace.revealLeaf(leaf);
		this.recordLeafAccess(leaf);
	}

	private acquireTargetLeaf(
		target: RouteDecision['target'],
		sourceLeaf: WorkspaceLeaf | null = null,
	): WorkspaceLeaf {
		if (target === 'current-tab') {
			return sourceLeaf ?? this.app.workspace.getLeaf(false);
		}
		if (target === 'split-right') {
			return this.app.workspace.getLeaf('split', 'vertical');
		}
		if (target === 'split-down') {
			return this.app.workspace.getLeaf('split', 'horizontal');
		}
		if (target === 'window') {
			return Platform.isMobile ? this.app.workspace.getLeaf('tab') : this.app.workspace.getLeaf('window');
		}
		return this.app.workspace.getLeaf('tab');
	}

	enforceTabCap(openingNewTab = false, protectedLeafId: string | null = null): string[] {
		if (this.enforcingTabCap || !this.isProActive() || !this.settings.enableMaxTabCap) {
			return [];
		}
		this.enforcingTabCap = true;
		try {
			const { tabs, leafById } = this.collectOpenTabs();
			const activeLeaf = this.app.workspace.getMostRecentLeaf();
			const activeLeafId = protectedLeafId ?? (activeLeaf ? this.getLeafId(activeLeaf) : null);
			const toClose = selectLruTabsToClose(tabs, this.settings.maxOpenTabs, activeLeafId, openingNewTab);

			for (const leafId of toClose) {
				const leaf = leafById.get(leafId);
				if (leaf) {
					leaf.detach();
					this.leafAccessTimes.delete(leafId);
				}
			}
			return toClose;
		} finally {
			this.enforcingTabCap = false;
		}
	}

	deduplicateOpenTabs(): number {
		const { tabs, leafById } = this.collectOpenTabs();
		const activeLeaf = this.app.workspace.getMostRecentLeaf();
		const activeLeafId = activeLeaf ? this.getLeafId(activeLeaf) : null;
		const dupes = findDuplicateTabIds(tabs, activeLeafId);
		for (const leafId of dupes) {
			const leaf = leafById.get(leafId);
			if (leaf) {
				leaf.detach();
				this.leafAccessTimes.delete(leafId);
			}
		}
		new Notice(
			dupes.length === 0
				? 'No duplicate unmodified tabs found.'
				: `Closed ${dupes.length} duplicate tab${dupes.length === 1 ? '' : 's'}.`,
		);
		return dupes.length;
	}

	private simulateRoute(
		filePath: string,
		overrideTags: string[],
		modifiers: ModifierState,
		source: ClickSource = 'internal-link',
	): RoutingTestResult {
		const normalized = normalizeVaultPath(filePath);
		const abstract = normalized ? this.app.vault.getAbstractFileByPath(normalized) : null;
		const file = abstract instanceof TFile ? abstract : null;
		const tags = overrideTags.length > 0 ? overrideTags : this.getTagsForFile(file);
		const { tabs } = this.collectOpenTabs();
		const activeLeaf = this.app.workspace.getMostRecentLeaf();
		const activeLeafId = activeLeaf ? this.getLeafId(activeLeaf) : null;
		const activeLeafPinned = this.isLeafPinned(activeLeaf);

		const decision = resolveRoute(
			{
				filePath: filePath.trim(),
				tags,
				source,
				activeLeafId,
				activeLeafPinned,
				openTabs: tabs,
				modifiers,
			},
			this.settings,
			this.isProActive(),
		);

		const opensNewMainTab =
			decision.action === 'open' &&
			decision.target !== 'current-tab' &&
			(decision.target !== 'window' || Platform.isMobile);
		const lruToClose =
			opensNewMainTab && this.isProActive() && this.settings.enableMaxTabCap
				? selectLruTabsToClose(tabs, this.settings.maxOpenTabs, activeLeafId, true)
				: [];

		return { decision, lruToClose };
	}

	simulateRoutePro(
		filePath: string,
		overrideTags: string[],
		modifiers: ModifierState,
		source: ClickSource = 'internal-link',
	): RoutingTestResult | null {
		if (!this.needPro('Interactive routing rule tester')) return null;
		return this.simulateRoute(filePath, overrideTags, modifiers, source);
	}

	openRuleManagerModal(): void {
		const modal = new RuleManagerModal(this.app, this);
		modal.open();
	}

	openRuleTesterModal(initialPath?: string): void {
		const modal = new RuleTesterModal(this.app, this, initialPath);
		modal.open();
	}

	async saveRoutingRules(rules: RoutingRule[]): Promise<boolean> {
		if (!this.needPro('Custom routing rules')) return false;
		this.settings.rules = rules;
		await this.saveSettings();
		this.updateSettingTab();
		return true;
	}

	async toggleRouting(): Promise<void> {
		this.settings.enabled = !this.settings.enabled;
		await this.saveSettings();
		this.refreshStatusBar();
		this.updateSettingTab();
		new Notice(this.settings.enabled ? 'New-tab routing enabled.' : 'New-tab routing paused.');
	}

	async setSetting(key: string, value: unknown): Promise<void> {
		if (key === 'enableRoutingRules' && value === true) {
			if (!this.needPro('Custom routing rules')) {
				this.updateSettingTab();
				return;
			}
		}
		if ((key === 'enableModifierInversion' || key === 'inversionModifier') && value !== false && value !== 'none') {
			if (!this.needPro('Modifier-key inversion')) {
				this.updateSettingTab();
				return;
			}
		}
		if ((key === 'enableMaxTabCap' && value === true) || key === 'maxOpenTabs') {
			if (!this.needPro('Max-tab cap with LRU auto-close')) {
				this.updateSettingTab();
				return;
			}
		}

		const next = normalizeSettings({
			...this.settings,
			[key]: value,
		});
		this.settings = next;
		await this.saveSettings();
		if ((key === 'enableMaxTabCap' || key === 'maxOpenTabs') && this.isProActive() && this.settings.enableMaxTabCap) {
			this.enforceTabCap(false);
		}
		this.refreshStatusBar();
		this.updateSettingTab();
	}

	refreshStatusBar(): void {
		if (!this.statusBarEl) return;
		this.statusBarEl.toggleClass('ntlr-hidden', !this.settings.showStatusBar);
		this.statusBarEl.toggleClass('ntlr-status-paused', !this.settings.enabled);
		this.statusBarEl.setText(this.settings.enabled ? 'New tab: On' : 'New tab: Paused');
		this.statusBarEl.setAttribute('aria-pressed', this.settings.enabled ? 'true' : 'false');
		this.statusBarEl.setAttribute(
			'aria-label',
			this.settings.enabled ? 'New-tab routing enabled (click to pause)' : 'New-tab routing paused (click to enable)',
		);
	}

	private updateSettingTab(): void {
		if (this.settingTab && typeof this.settingTab.refreshDomState === 'function') {
			this.settingTab.refreshDomState();
		}
	}

	async loadSettings(): Promise<void> {
		const raw = (await this.loadData()) as Partial<NewTabLinkRouterSettings> | null;
		this.settings = normalizeSettings(raw);
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
	}
}

export const NOTEMODS_TIER2_META = { cutoff: '2026-12-04T00:00:00Z', oneTimeTier: 690565, monthlyTier: 690564, oneTimeUsd: 29, monthlyUsd: 9 };
