# New Tab Link Router

New Tab Link Router opens clicked internal links and File Explorer items in a new tab by default, so clicking a reference note never replaces the document you are reading or editing. When the target note is already open in your workspace, the plugin focuses that existing tab instead of opening a duplicate. Pinned tabs stay protected at all times, and a status-bar toggle lets you pause or resume routing with one click.

Every routing decision, deduplication check, custom rule evaluation, modifier-key inversion, and least-recently-used tab cleanup runs offline on your device. No vault data, file paths, or tags leave Obsidian.

## Features

<img src="https://raw.githubusercontent.com/theluckystrike/new-tab-link-router/HEAD/docs/new-tab-link-router.gif" alt="Clicking internal links and File Explorer notes to open in new tabs and focus existing open tabs" width="720">

Pro costs $29 one time or $9 a month (cancel anytime). Choose [$9/mo monthly](https://github.com/sponsors/theluckystrike/sponsorships?tier_id=690564&frequency=recurring&metadata_source=new-tab-link-router) or the [$29 lifetime offer](https://github.com/sponsors/theluckystrike/sponsorships?tier_id=690565&frequency=one-time&metadata_source=new-tab-link-router).

### Open internal links and File Explorer items in a new tab

<img src="https://raw.githubusercontent.com/theluckystrike/new-tab-link-router/HEAD/docs/new-tab-default.png" alt="Internal link click opening destination note in a new workspace tab" width="720">

Click any internal wiki link or Markdown link in Reading View (or `Ctrl/Cmd+Click` wiki links in Live Preview), or click any File Explorer entry to open it in a new tab automatically. You keep your current note visible without holding modifier keys on each click. Internal link routing and File Explorer routing toggle independently in Settings.

### Smart tab deduplication and pinned-tab respect

<img src="https://raw.githubusercontent.com/theluckystrike/new-tab-link-router/HEAD/docs/deduplication.png" alt="Focusing an existing open tab instead of opening a duplicate tab" width="720">

Before creating a tab, New Tab Link Router checks your workspace for an open tab showing the same file and switches focus to it instead of opening a duplicate. Pinned tabs are never overwritten, even when a rule or modifier requests the current tab. Run "Deduplicate open tabs" to close unmodified duplicates on demand.

### Status-bar quick toggle

<img src="https://raw.githubusercontent.com/theluckystrike/new-tab-link-router/HEAD/docs/status-bar-toggle.png" alt="Status bar displaying New tab On quick toggle button" width="720">

Check routing status at a glance in the bottom status bar. Click the indicator or run "Toggle new-tab routing" to pause routing and return to native click behavior.

### Per-folder, per-tag, and per-file-type routing rules (Pro)

<img src="https://raw.githubusercontent.com/theluckystrike/new-tab-link-router/HEAD/docs/routing-rules.png" alt="Routing rules modal with folder, tag, and extension rules targeting split panes and pinned tabs" width="720">

Define ordered rules by folder prefix, note tag (including nested tags), or file extension. Route PDFs and Bases to a split right pane, daily notes to a pinned tab, or reference notes to a new tab, split down pane, or popout window. Starter presets give you working rules in one click.

### Modifier-key inversions (Pro)

<img src="https://raw.githubusercontent.com/theluckystrike/new-tab-link-router/HEAD/docs/modifier-inversion.png" alt="Settings panel showing modifier-key inversion option configured to Alt or Option" width="720">

Hold `Alt / Option`, `Shift`, or `Ctrl / Cmd` while clicking to invert the destination between new tab and current tab. Pinned-tab protection still prevents replacing a pinned active tab.

### Max-tab cap with LRU auto-close of unmodified tabs (Pro)

<img src="https://raw.githubusercontent.com/theluckystrike/new-tab-link-router/HEAD/docs/lru-tab-cap.png" alt="Settings slider configuring maximum open tabs for LRU auto-close" width="720">

Set a maximum open-tab limit from 2 to 100. When opening a new tab exceeds the cap, New Tab Link Router closes the least-recently-used unpinned, inactive, unmodified tab. Pinned tabs, active tabs, sidebars, and unsaved notes stay untouched.

### Interactive routing rule tester modal (Pro)

<img src="https://raw.githubusercontent.com/theluckystrike/new-tab-link-router/HEAD/docs/rule-tester.png" alt="Routing rule tester modal showing matched rule, resolved target, and LRU eviction preview" width="720">

Open the Routing rule tester modal, enter any vault path and optional tags or modifier key, and preview the matched rule, target pane, deduplication hit, and LRU eviction candidate.

## Install

Open Settings, then Community plugins, then Browse, and search for "New Tab Link Router". Select Install, then Enable. Works on desktop and mobile.

## Usage

1. Enable the plugin. Clicking internal links in Reading View or File Explorer entries now opens files in a new tab by default.
2. Click a note that is already open to jump straight to its existing tab instead of opening a duplicate.
3. Click "New tab: On" in the status bar or run "Toggle new-tab routing" from the command palette to pause or resume routing at any time.
4. Run "Deduplicate open tabs" to clean up unmodified duplicate tabs already open in your workspace.
5. With Pro, open "Configure routing rules" to set per-folder, per-tag, or per-extension destinations, configure modifier-key inversion and the max-tab LRU cap in Settings, and test any path in "Open routing rule tester".

## Pro

The command "What Pro adds" shows each paid feature with an interactive demo on sample data.

- Route clicked files by folder, tag, or file extension into split panes, pinned tabs, new tabs, or popout windows.
- Invert default or rule-matched tab routing on demand by holding Alt, Shift, or Ctrl/Cmd while clicking.
- Enforce a maximum open-tab cap that automatically closes least-recently-used unmodified tabs while protecting pinned notes.
- Preview rule matches, modifier inversions, deduplication, and LRU tab eviction on any note in the interactive rule tester modal.

Sponsor $9/mo (cancel anytime), or $29 once for lifetime Pro. When you have paid $29 in total, Pro stays on.

## Settings

| Setting | Default | Description |
|---|---|---|
| Enable new-tab routing | On | Open clicked internal links and file explorer items in a new tab by default. |
| Route internal links | On | Open clicked wiki links and Markdown internal links in a new tab. |
| Route file explorer items | On | Open clicked notes and attachments in the file explorer in a new tab. |
| Deduplicate open tabs | On | Focus an already-open tab for the clicked file instead of opening a duplicate tab. |
| Respect pinned tabs | On | Never overwrite a pinned tab even when a rule or modifier requests the current tab. |
| Show status bar quick toggle | On | Display a clickable routing status toggle in the bottom status bar. |
| Enable custom routing rules | Off | Apply per-folder, per-tag, and per-file-type routing rules (Pro). |
| Enable modifier-key inversion | Off | Hold a modifier key to invert between new tab and current tab on click (Pro). |
| Inversion modifier key | `alt` | Modifier key (`alt`, `shift`, `mod`, or `none`) that inverts routing on click (Pro). |
| Enable max-tab cap | Off | Auto-close least-recently-used unmodified tabs when exceeding the open-tab cap (Pro). |
| Maximum open tabs | `12` | Maximum main workspace tabs kept open before LRU auto-close runs (2 to 100) (Pro). |

## FAQ

### Does New Tab Link Router interfere with renaming files in the File Explorer?

No. Clicks inside file rename fields, text inputs, and content-editable fields are ignored so inline renaming works normally.

### Will the max-tab cap ever close a pinned tab or lose unsaved changes?

No. The LRU auto-close engine skips pinned tabs, the currently active tab, sidebar views, and any Markdown view with unsaved changes.

### What happens if I middle-click or right-click a link?

Only primary (left) clicks are intercepted. Middle-clicks, right-clicks, and context menus continue to use native Obsidian behavior.

### How does tab deduplication handle pinned tabs?

If a file is already open in a pinned tab, deduplication prefers focusing that pinned tab and leaves its pinned state intact.

## Payment, account and network

The core features are free. Pro features need a GitHub Sponsors sponsorship of theluckystrike: $9 a month or more, or $29 once. A total payment of $29 meets the payment requirement for Pro without further payment. Sign-in and the checks below still apply. Your notes stay readable and editable with or without Pro.

[One payment turns on Pro in every NoteMods plugin](https://notemods.com/pro/).

GitHub handles the payment. Sponsor at https://notemods.com/pro/go?p=new-tab-link-router&s=readme. You need no account for the free features. Pro needs the GitHub account that sponsors.

Until you select "Sign in with GitHub" in the settings, New Tab Link Router makes no network requests. Sign in uses the GitHub device flow. New Tab Link Router sends its public client ID and the scope `read:user` to `https://github.com/login/device/code` and shows you a code. While you enter the code at https://github.com/login/device, it asks `https://github.com/login/oauth/access_token` every few seconds to check the sign-in status. The scope permits profile reads only. GitHub needs this access to show the sponsorship tier. It grants no repository scope and no write access.

After sign in, New Tab Link Router sends one query to `https://api.github.com/graphql`. It checks if the signed-in account sponsors theluckystrike. It asks for the tier and the total payment to theluckystrike. The plugin reuses a successful check for 7 days. Failed checks can retry after 6 hours. Select Refresh to request an earlier check. It sends no note content, file names or other vault data, and it has no telemetry.

After a successful check, Pro can work offline for up to 14 days. Sign out or a negative sponsorship answer turns Pro off. The plugin stores the GitHub token through the secret storage API of Obsidian. It does not put the token in its saved settings or its local sponsorship data. The local storage of this device keeps your GitHub login, the tier and the time of the last check. Sign out clears the token. You can also revoke the access in your GitHub settings, under Applications.

## More tools from the same developer

If you also work in Visual Studio Code, browse [vscode.zovo.one](https://vscode.zovo.one/) for 145 offline VS Code extensions that each do one job.

## Support

Plugin page: [new-tab-link-router](https://notemods.com/plugins/new-tab-link-router/).

Report a bug or ask for a feature in the issue tracker of this repository. Include your Obsidian version and steps to reproduce.

To build from source:

```
npm ci
npm run build
npm test
```

## License

MIT

## Community

Questions, bugs or plugin ideas? Talk to me and other Obsidian users in [Zovo Chat](https://t.me/+k2MM-BIc7SQ5OWM0) on Telegram. It has a topic for these plugins. You can also open an issue here.
