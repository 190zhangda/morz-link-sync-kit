# Link & Sync Kit

Three tools for [Morz](https://morz.app) in one plugin:

| Module | What it does |
|---|---|
| **Link completion** | Lists a note's headings after `[[note#` / `![[note#` — Morz 0.3.23 shows nothing there (only the global `[[##` search works). Also a fallback for `[[`, `[[note^` and `[[note#^` on hosts whose built-in popup is missing. Always steps aside when Morz's own popup is open. |
| **Pure WYSIWYG switch** | A real settings toggle for Morz's hidden experimental flag (the one behind *About → click the version 7 times*): Markdown marks stay hidden even on the cursor line, so the live preview looks like reading mode. Reload to apply. |
| **Cloud sync** | Mirrors the vault to a **GitHub / Gitee repository** (REST Contents API) or a **WebDAV** folder (experimental): incremental, conflict policy, direction, attachments, excludes, sync panel. |

[English](README.md) · [中文](README.zh.md)

---

## Install

- **Plugin market**: Settings → Third-party plugins → search “Link & Sync Kit”.
- **From the repository**: Settings → Third-party plugins → “Install from repo…” → `190zhangda/morz-link-sync-kit`.
- **From a folder**: download a Release zip (or `manifest.json` + `main.js`) → “Install from folder…”.

Requires Morz ≥ 0.3.21 (plugin SDK v1.30).

## Link completion

| You type | You get |
|---|---|
| `[[` / `![[` | Morz's own file list (this plugin only steps in when the built-in popup is missing) |
| `[[note#` / `![[note#` | **This plugin**: that note's headings — `↑`/`↓` to move, `Enter`/`Tab` to insert, `Esc` to close, or click |
| `[[note^` / `[[note#^` | Morz's own block list; the SoloMD-style shorthand `[[note^` is rewritten to `[[note#^id]]` |

Picking a heading inserts `[[note#Heading]]` (or `![[note#Heading]]` to embed that section). The list also works for the current note (`[[#`).

## Pure WYSIWYG

Settings → Plugins → Link & Sync Kit → **Pure WYSIWYG**. The plugin flips Morz's own `morz.experimental.wysiwyg` flag and offers a reload; Morz applies it on the next start. That is the same flag the hidden “experimental features” panel toggles, so the two stay in sync.

## Cloud sync

Settings → Plugins → Link & Sync Kit → **Cloud sync**:

1. Turn on **Enable cloud sync** and pick a provider.
2. Fill in the credentials, press **Test connection**, then run **Sync now** (command palette, the status-bar item, or the sync panel).
3. Optional: direction, conflict policy, attachments, size cap, excludes, mirror deletions, auto-sync after save.

### GitHub

- **Owner / Repository / Branch** — e.g. `me` / `my-notes` / `main`.
- **Token** — a fine-grained token with *Contents: Read and write* on that repository (or a classic `repo` token). The password field is stored by Morz in the OS keychain, never in the settings JSON.
- An empty repository works: the first sync creates the files.

### Gitee

- Same fields; **Token** = a Gitee private token with the `projects` scope.

### WebDAV (experimental)

- Nutstore: `https://dav.jianguoyun.com/dav/` with the account's **app password**. Nextcloud: `https://host/remote.php/dav/files/user/`.
- WebDAV needs `PROPFIND` / `MKCOL`, which the `ctx.http` contract does not list; some Morz hosts refuse them. The plugin detects that and tells you to use a repository instead.
- Uploads are text-only (the host's HTTP API takes string bodies); downloads work for any file.

### How a sync decides

The plugin keeps a small state per target (path → remote sha, local mtime/size). For every file:

| Situation | Action |
|---|---|
| Only the local copy changed | upload |
| Only the remote copy changed | download |
| Both changed | **policy**: skip and report (default) / keep local / keep remote |
| Deleted on one side | the other copy is kept; **Mirror deletions** propagates it (a remote deletion then moves the local file to the trash) |
| Pair seen for the first time | identical content is adopted silently; different content counts as a conflict |

Hidden folders (`.git`, `.morz`, …) are always excluded; the default exclude list also skips `Morz Guides`, the built-in read-only manual.

## Permissions

```json
["vault:read", "vault:write", "workspace", "editor:insert", "editor:direct", "settings", "http"]
```

`network` is declared as `https://*/*` and `http://*/*` because WebDAV servers live anywhere; Morz still asks before the first request to each domain.

## Develop

No build step: `manifest.json` + `main.js`. The test suite runs the plugin against a fake Morz host — in-memory vault, a GitHub Contents API, a WebDAV server and a CodeMirror stand-in:

```bash
node test/run-tests.mjs
```

## License

MIT
