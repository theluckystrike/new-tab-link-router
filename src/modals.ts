import { type App, Modal, Notice, Setting } from 'obsidian';
import type NewTabLinkRouterPlugin from './main';
import { proUpgradeUrl, type ProUpgradeSurface } from './pro';
import {
	createPresetRules,
	MODIFIER_KEY_LABELS,
	normalizeRoutingRule,
	ROUTE_TARGET_LABELS,
	RULE_MATCH_TYPE_LABELS,
} from './router-engine';
import type { ClickSource, ModifierKey, RouteTarget, RoutingRule, RuleMatchType } from './types';

function renderUpgradeCard(
	container: HTMLElement,
	surface: ProUpgradeSurface,
	title: string,
	body: string,
	onOpenWhatPro: () => void,
): void {
	const card = container.createDiv({ cls: 'ntlr-upgrade-card' });
	card.createDiv({ cls: 'ntlr-upgrade-title', text: title });
	card.createEl('p', { cls: 'ntlr-upgrade-body', text: body });
	const actions = card.createDiv({ cls: 'ntlr-upgrade-actions' });
	const link = actions.createEl('a', {
		cls: 'ntlr-upgrade-link',
		text: 'Upgrade to Pro',
		attr: {
			href: proUpgradeUrl(surface),
			target: '_blank',
			rel: 'noopener noreferrer',
		},
	});
	link.setAttribute('aria-label', 'Upgrade to Pro');
	const demoBtn = actions.createEl('button', {
		cls: 'ntlr-btn-secondary',
		text: 'See what Pro adds',
		attr: { type: 'button' },
	});
	demoBtn.addEventListener('click', () => {
		onOpenWhatPro();
	});
}

export class RuleManagerModal extends Modal {
	private readonly plugin: NewTabLinkRouterPlugin;
	private rules: RoutingRule[];

	constructor(app: App, plugin: NewTabLinkRouterPlugin) {
		super(app);
		this.plugin = plugin;
		this.rules = plugin.settings.rules.map((r) => ({ ...r }));
	}

	onOpen(): void {
		this.render();
	}

	onClose(): void {
		this.contentEl.empty();
	}

	private render(): void {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.addClass('ntlr-modal');

		contentEl.createEl('h2', { text: 'Routing rules' });
		contentEl.createEl('p', {
			cls: 'ntlr-subtitle',
			text: 'Rules run from top to bottom. The first enabled rule that matches a clicked file decides where it opens.',
		});

		const isProActive = this.plugin.isProActive();
		if (!isProActive) {
			renderUpgradeCard(
				contentEl,
				'rules',
				'Unlock custom routing rules with Pro',
				'Route notes by folder, tag, or file extension into split panes, pinned tabs, new tabs, or popout windows.',
				() => {
					this.close();
					this.plugin.openWhatPro();
				},
			);
		}

		const toolbar = contentEl.createDiv({
			cls: 'ntlr-toolbar',
			attr: { role: 'toolbar', 'aria-label': 'Routing rule actions' },
		});
		const addBtn = toolbar.createEl('button', {
			cls: 'mod-cta',
			text: 'Add rule',
			attr: { type: 'button' },
		});
		addBtn.addEventListener('click', () => {
			this.rules.push({
				id: `rule-${Date.now()}-${this.rules.length + 1}`,
				name: 'New routing rule',
				enabled: true,
				matchType: 'folder',
				pattern: 'Daily',
				target: 'pinned-tab',
				deduplicate: true,
			});
			this.render();
		});

		const presetBtn = toolbar.createEl('button', {
			cls: 'ntlr-btn-secondary',
			text: 'Load starter presets',
			attr: { type: 'button' },
		});
		presetBtn.addEventListener('click', () => {
			const existingIds = new Set(this.rules.map((r) => r.id));
			for (const preset of createPresetRules()) {
				if (!existingIds.has(preset.id)) {
					this.rules.push({ ...preset });
				}
			}
			this.render();
		});

		const listEl = contentEl.createDiv({
			cls: 'ntlr-rule-list',
			attr: { role: 'list', 'aria-label': 'Routing rules' },
		});
		if (this.rules.length === 0) {
			listEl.createDiv({
				cls: 'ntlr-empty',
				text: 'No custom rules yet. Add a rule or load starter presets.',
			});
		} else {
			this.rules.forEach((rule, index) => {
				this.renderRuleRow(listEl, rule, index);
			});
		}

		const footer = contentEl.createDiv({ cls: 'ntlr-footer' });
		const cancelBtn = footer.createEl('button', {
			text: 'Cancel',
			attr: { type: 'button' },
		});
		cancelBtn.addEventListener('click', () => this.close());

		const saveBtn = footer.createEl('button', {
			cls: 'mod-cta',
			text: 'Save rules',
			attr: { type: 'button' },
		});
		saveBtn.addEventListener('click', () => {
			void this.handleSave();
		});
	}

	private renderRuleRow(container: HTMLElement, rule: RoutingRule, index: number): void {
		const card = container.createDiv({
			cls: 'ntlr-rule-row',
			attr: { role: 'listitem', 'data-rule-id': rule.id },
		});
		card.addEventListener('keydown', (evt: KeyboardEvent) => {
			if ((evt.metaKey || evt.ctrlKey) && evt.key === 'Enter') {
				evt.preventDefault();
				void this.handleSave();
				return;
			}
			if (!evt.altKey || evt.ctrlKey || evt.metaKey || evt.shiftKey) return;
			if (evt.key === 'ArrowUp' && index > 0) {
				evt.preventDefault();
				const prev = this.rules[index - 1];
				if (!prev) return;
				this.rules[index - 1] = rule;
				this.rules[index] = prev;
				this.render();
			} else if (evt.key === 'ArrowDown' && index < this.rules.length - 1) {
				evt.preventDefault();
				const next = this.rules[index + 1];
				if (!next) return;
				this.rules[index + 1] = rule;
				this.rules[index] = next;
				this.render();
			}
		});
		const top = card.createDiv({ cls: 'ntlr-rule-top' });

		const enabledInput = top.createEl('input', {
			attr: { type: 'checkbox', 'aria-label': `Enable rule ${rule.name || index + 1}` },
		});
		enabledInput.checked = rule.enabled;
		enabledInput.addEventListener('change', () => {
			rule.enabled = enabledInput.checked;
		});

		const nameInput = top.createEl('input', {
			cls: 'ntlr-rule-name',
			attr: { type: 'text', placeholder: 'Rule name', 'aria-label': 'Rule name' },
		});
		nameInput.value = rule.name;
		nameInput.addEventListener('input', () => {
			rule.name = nameInput.value;
		});

		const moveUpBtn = top.createEl('button', {
			cls: 'ntlr-icon-btn',
			text: 'Up',
			attr: { type: 'button', 'aria-label': 'Move rule up' },
		});
		moveUpBtn.disabled = index === 0;
		moveUpBtn.addEventListener('click', () => {
			if (index <= 0) return;
			const prev = this.rules[index - 1];
			if (!prev) return;
			this.rules[index - 1] = rule;
			this.rules[index] = prev;
			this.render();
		});

		const moveDownBtn = top.createEl('button', {
			cls: 'ntlr-icon-btn',
			text: 'Down',
			attr: { type: 'button', 'aria-label': 'Move rule down' },
		});
		moveDownBtn.disabled = index === this.rules.length - 1;
		moveDownBtn.addEventListener('click', () => {
			if (index >= this.rules.length - 1) return;
			const next = this.rules[index + 1];
			if (!next) return;
			this.rules[index + 1] = rule;
			this.rules[index] = next;
			this.render();
		});

		const deleteBtn = top.createEl('button', {
			cls: 'ntlr-icon-btn mod-warning',
			text: 'Delete',
			attr: { type: 'button', 'aria-label': 'Delete rule' },
		});
		deleteBtn.addEventListener('click', () => {
			this.rules.splice(index, 1);
			this.render();
		});

		const fields = card.createDiv({ cls: 'ntlr-rule-fields' });

		const typeSelect = fields.createEl('select', {
			cls: 'dropdown',
			attr: { 'aria-label': 'Match type' },
		});
		for (const [key, label] of Object.entries(RULE_MATCH_TYPE_LABELS)) {
			const opt = typeSelect.createEl('option', { value: key, text: label });
			if (key === rule.matchType) opt.selected = true;
		}
		typeSelect.addEventListener('change', () => {
			const val = typeSelect.value;
			if (val === 'folder' || val === 'tag' || val === 'extension') {
				rule.matchType = val;
			}
		});

		const patternInput = fields.createEl('input', {
			cls: 'ntlr-rule-pattern',
			attr: {
				type: 'text',
				placeholder: 'Daily or #reference or pdf, base',
				'aria-label': 'Match pattern',
			},
		});
		patternInput.value = rule.pattern;
		patternInput.addEventListener('input', () => {
			rule.pattern = patternInput.value;
		});

		const targetSelect = fields.createEl('select', {
			cls: 'dropdown',
			attr: { 'aria-label': 'Route target' },
		});
		for (const [key, label] of Object.entries(ROUTE_TARGET_LABELS)) {
			const opt = targetSelect.createEl('option', { value: key, text: label });
			if (key === rule.target) opt.selected = true;
		}
		targetSelect.addEventListener('change', () => {
			const val = targetSelect.value as RouteTarget;
			rule.target = val;
		});

		const dedupLabel = fields.createEl('label', { cls: 'ntlr-inline-check' });
		const dedupInput = dedupLabel.createEl('input', { attr: { type: 'checkbox' } });
		dedupInput.checked = rule.deduplicate;
		dedupInput.addEventListener('change', () => {
			rule.deduplicate = dedupInput.checked;
		});
		dedupLabel.createSpan({ text: 'Deduplicate' });
	}

	private async handleSave(): Promise<void> {
		const cleaned: RoutingRule[] = [];
		this.rules.forEach((raw, i) => {
			const norm = normalizeRoutingRule(raw, `rule-${i + 1}`);
			if (norm) cleaned.push(norm);
		});
		const saved = await this.plugin.saveRoutingRules(cleaned);
		if (saved) {
			new Notice(`Saved ${cleaned.length} routing rule${cleaned.length === 1 ? '' : 's'}.`);
			this.close();
		}
	}
}

export class RuleTesterModal extends Modal {
	private readonly plugin: NewTabLinkRouterPlugin;
	private filePath: string;
	private tagsText = '';
	private source: ClickSource;
	private modifier: ModifierKey = 'none';
	private resultContainer: HTMLElement | null = null;

	constructor(app: App, plugin: NewTabLinkRouterPlugin, initialPath?: string) {
		super(app);
		this.plugin = plugin;
		const activeFile = app.workspace.getActiveFile();
		this.filePath = initialPath ?? activeFile?.path ?? 'Daily/2026-11-27.md';
		this.source =
			!plugin.settings.routeInternalLinks && plugin.settings.routeFileExplorer
				? 'file-explorer'
				: 'internal-link';
	}

	onOpen(): void {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.addClass('ntlr-modal');

		contentEl.createEl('h2', { text: 'Routing rule tester' });
		contentEl.createEl('p', {
			cls: 'ntlr-subtitle',
			text: 'Simulate how a click on any note or file will be routed with your active rules, modifier keys, deduplication, and tab cap.',
		});

		if (!this.plugin.isProActive()) {
			renderUpgradeCard(
				contentEl,
				'tester',
				'Unlock the routing rule tester with Pro',
				'Preview exact rule matches, modifier inversions, deduplication targets, and LRU auto-close candidates before opening a tab.',
				() => {
					this.close();
					this.plugin.openWhatPro();
				},
			);

			const lockedFooter = contentEl.createDiv({ cls: 'ntlr-footer' });
			const runBtn = lockedFooter.createEl('button', {
				cls: 'mod-cta',
				text: 'Run simulation (Pro)',
				attr: { type: 'button' },
			});
			runBtn.addEventListener('click', () => {
				this.plugin.simulateRoutePro(this.filePath, [], {
					altKey: false,
					shiftKey: false,
					modKey: false,
				});
			});
			const closeBtn = lockedFooter.createEl('button', {
				text: 'Close',
				attr: { type: 'button' },
			});
			closeBtn.addEventListener('click', () => this.close());
			return;
		}

		new Setting(contentEl)
			.setName('Vault file path')
			.setDesc('Enter any path in your vault, such as Docs/Guide.pdf or Daily/2026-11-27.md.')
			.addText((text) => {
				text.setPlaceholder('Daily/2026-11-27.md')
					.setValue(this.filePath)
					.onChange((val) => {
						this.filePath = val;
						this.updateResult();
					});
			});

		new Setting(contentEl)
			.setName('Simulated tags')
			.setDesc('Optional comma-separated tags (leave empty to read tags from the vault file if it exists).')
			.addText((text) => {
				text.setPlaceholder('#reference, #project')
					.setValue(this.tagsText)
					.onChange((val) => {
						this.tagsText = val;
						this.updateResult();
					});
			});

		new Setting(contentEl)
			.setName('Click source')
			.setDesc('Choose whether to simulate an internal link click or a file explorer click.')
			.addDropdown((dd) => {
				dd.addOption('internal-link', 'Internal link');
				dd.addOption('file-explorer', 'File explorer');
				dd.setValue(this.source).onChange((val) => {
					if (val === 'internal-link' || val === 'file-explorer') {
						this.source = val;
						this.updateResult();
					}
				});
			});

		new Setting(contentEl)
			.setName('Held modifier key')
			.setDesc('Simulate holding a modifier key while clicking.')
			.addDropdown((dd) => {
				for (const [key, label] of Object.entries(MODIFIER_KEY_LABELS)) {
					dd.addOption(key, label);
				}
				dd.setValue(this.modifier).onChange((val) => {
					if (val === 'none' || val === 'alt' || val === 'shift' || val === 'mod') {
						this.modifier = val;
						this.updateResult();
					}
				});
			});

		this.resultContainer = contentEl.createDiv({
			cls: 'ntlr-tester-result',
			attr: { role: 'status', 'aria-live': 'polite', 'aria-label': 'Routing simulation result' },
		});
		this.updateResult();

		const footer = contentEl.createDiv({ cls: 'ntlr-footer' });
		const closeBtn = footer.createEl('button', {
			text: 'Close',
			attr: { type: 'button' },
		});
		closeBtn.addEventListener('click', () => this.close());
	}

	onClose(): void {
		this.contentEl.empty();
		this.resultContainer = null;
	}

	private updateResult(): void {
		if (!this.resultContainer) return;
		this.resultContainer.empty();

		const tags = this.tagsText
			.split(/[,;\s]+/)
			.map((t) => t.trim())
			.filter((t) => t.length > 0);
		const modifiers = {
			altKey: this.modifier === 'alt',
			shiftKey: this.modifier === 'shift',
			modKey: this.modifier === 'mod',
		};

		const preview = this.plugin.simulateRoutePro(this.filePath, tags, modifiers, this.source);
		if (!preview) return;
		const { decision, lruToClose } = preview;

		const rows: Array<[string, string]> = [
			['Action', decision.action],
			['Resolved target', ROUTE_TARGET_LABELS[decision.target]],
			['Matched rule', decision.matchedRuleName ?? 'Default behavior'],
			['Modifier inverted', decision.invertedByModifier ? 'Yes' : 'No'],
			['Pinned tab protected', decision.pinnedProtected ? 'Yes' : 'No'],
			['Existing tab match', decision.existingLeafId ?? 'None'],
			['LRU tabs to auto-close', lruToClose.length > 0 ? lruToClose.join(', ') : 'None'],
			['Reason', decision.reason],
		];

		for (const [label, value] of rows) {
			const row = this.resultContainer.createDiv({ cls: 'ntlr-result-row' });
			row.createSpan({ cls: 'ntlr-result-label', text: label });
			row.createSpan({ cls: 'ntlr-result-value', text: value });
		}
	}
}

export type { RuleMatchType };
