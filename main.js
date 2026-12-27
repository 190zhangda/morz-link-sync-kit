/* Link & Sync Kit — a Morz plugin (Native SDK 1). Two files, no build step.
 *
 * 1. Link completion. Morz 0.3.23 shows no list after `[[note#` / `![[note#`
 *    (only the global `[[##` search works), so this module lists the note's
 *    headings. It also acts as a fallback for `[[`, `[[note^` and
 *    `[[note#^` on hosts whose built-in popup is missing, and always steps
 *    aside the moment Morz's own `.cm-tooltip-autocomplete` is open.
 * 2. Pure WYSIWYG switch: flips Morz's built-in experimental flag
 *    (localStorage `morz.experimental`.wysiwyg); a reload applies it.
 * 3. Cloud sync: mirrors the vault to a GitHub / Gitee repository through the
 *    REST Contents API (GET/PUT/DELETE only, as ctx.http allows), or to a
 *    WebDAV folder (experimental: needs PROPFIND/MKCOL, text files only).
 */
"use strict";

/* ------------------------------------------------------------------ *
 * Strings — every user-visible text has an English and a Chinese pair.
 * ------------------------------------------------------------------ */
const STRINGS = {
  "cmd.toggleCompletion": ["Link & Sync Kit: Toggle link completion", "双链补全与网盘同步：开关双链补全"],
  "cmd.toggleWysiwyg": ["Link & Sync Kit: Toggle pure WYSIWYG", "双链补全与网盘同步：切换纯所见即所得"],
  "cmd.syncNow": ["Link & Sync Kit: Sync now (both ways)", "双链补全与网盘同步：立即同步（双向）"],
  "cmd.syncUpload": ["Link & Sync Kit: Upload local changes", "双链补全与网盘同步：仅上传本地改动"],
  "cmd.syncDownload": ["Link & Sync Kit: Download remote changes", "双链补全与网盘同步：仅下载远端改动"],
  "cmd.syncStop": ["Link & Sync Kit: Stop the running sync", "双链补全与网盘同步：停止当前同步"],
  "cmd.syncTest": ["Link & Sync Kit: Test connection", "双链补全与网盘同步：测试连接"],
  "cmd.openPanel": ["Link & Sync Kit: Open sync panel", "双链补全与网盘同步：打开同步面板"],

  "panel.name": ["Cloud sync", "网盘同步"],
  "status.title": ["Link & Sync Kit · click to open the sync panel", "双链补全与网盘同步 · 点击打开同步面板"],
  "status.off": ["Sync: off", "网盘同步：关"],
  "status.idle": ["Sync: ready", "网盘同步：就绪"],
  "status.running": ["Syncing {done}/{total}", "同步中 {done}/{total}"],
  "status.ok": ["Synced {time}", "已同步 {time}"],
  "status.error": ["Sync failed", "同步失败"],

  "state.on": ["on", "开"],
  "state.off": ["off", "关"],
  "completion.state": ["Link completion: {state}", "双链补全：{state}"],

  "set.completion": ["Link completion for [[note# and fallback", "[[笔记# 标题补全与兜底"],
  "set.completionHelp": [
    "Lists a note's headings after `[[note#`. Also offers files / blocks when Morz's own link popup is missing; steps aside whenever the built-in popup is open.",
    "输入 `[[笔记#` 后列出该笔记的标题；Morz 自带双链弹窗缺失时也兜底给出文件 / 块列表，自带弹窗打开时自动让位。",
  ],
  "set.wysiwyg": ["Pure WYSIWYG (live preview looks like reading mode)", "纯所见即所得（实时预览与阅读模式一致）"],
  "set.wysiwygHelp": [
    "Flips Morz's built-in experimental WYSIWYG flag (the one behind About → click the version 7 times). Reload to apply.",
    "翻转 Morz 内置的实验性 WYSIWYG 开关（就是「关于 → 连点版本号 7 次」里的那个），重新加载后生效。",
  ],
  "set.wysiwygUnavailable": [
    "This Morz build exposes no experimental WYSIWYG flag; nothing was changed.",
    "当前 Morz 版本没有实验性 WYSIWYG 开关，未做更改。",
  ],
  "confirm.wysiwygTitle": ["Reload Morz", "重新加载 Morz"],
  "confirm.wysiwygOn": [
    "Pure WYSIWYG is ON. Morz must reload for it to take effect; the active document is saved first.",
    "纯所见即所得已开启，需要重新加载 Morz 才能生效（会先保存当前文档）。",
  ],
  "confirm.wysiwygOff": [
    "Pure WYSIWYG is OFF. Morz must reload for it to take effect; the active document is saved first.",
    "纯所见即所得已关闭，需要重新加载 Morz 才能生效（会先保存当前文档）。",
  ],
  "confirm.reloadNow": ["Reload now", "立即重新加载"],
  "confirm.later": ["Later", "稍后"],

  "group.sync": ["Cloud sync", "网盘同步"],
  "set.syncEnabled": ["Enable cloud sync", "启用网盘同步"],
  "set.provider": ["Provider", "同步目标"],
  "provider.github": ["GitHub repository", "GitHub 仓库"],
  "provider.gitee": ["Gitee repository", "Gitee 仓库"],
  "provider.webdav": ["WebDAV (experimental)", "WebDAV（实验）"],
  "set.autoSync": ["Sync after saving", "保存后自动同步"],
  "set.autoSyncDelay": ["Auto-sync delay (seconds)", "自动同步延迟（秒）"],
  "set.autoSyncHelp": [
    "Runs a sync {sec}s after the last save, when no sync is running.",
    "最后一次保存 {sec} 秒后、且没有同步在进行时自动同步一次。",
  ],
  "group.repo": ["GitHub / Gitee", "GitHub / Gitee"],
  "set.owner": ["Owner (user or organization)", "仓库所有者（用户名或组织）"],
  "set.repo": ["Repository name", "仓库名"],
  "set.branch": ["Branch", "分支"],
  "set.token": ["Access token", "访问令牌"],
  "set.tokenHelp": [
    "GitHub: a token with Contents read/write on that repo. Gitee: a private token with the projects scope.",
    "GitHub：对该仓库有 Contents 读写权限的令牌；Gitee：带 projects 权限的私人令牌。",
  ],
  "set.apiBase": ["API base URL (optional)", "API 地址（可选）"],
  "set.apiBaseHelp": [
    "Empty = api.github.com / gitee.com/api/v5. Use for GitHub Enterprise or a mirror.",
    "留空使用 api.github.com / gitee.com/api/v5；GitHub Enterprise 或镜像站填 https://…",
  ],
  "group.webdav": ["WebDAV", "WebDAV"],
  "set.webdavUrl": ["Server URL", "服务器地址"],
  "set.webdavUrlHelp": [
    "Nutstore: https://dav.jianguoyun.com/dav/ · Nextcloud: https://host/remote.php/dav/files/user/",
    "坚果云：https://dav.jianguoyun.com/dav/ · Nextcloud：https://主机/remote.php/dav/files/用户/",
  ],
  "set.webdavUser": ["Username", "用户名"],
  "set.webdavPass": ["Password / app password", "密码 / 应用密码"],
  "set.webdavNote": [
    "WebDAV needs PROPFIND/MKCOL, which some Morz hosts refuse, and uploads text files only. If it is refused, use a GitHub/Gitee repository.",
    "WebDAV 依赖 PROPFIND/MKCOL，部分 Morz 宿主会拒绝，且只能上传文本文件；被拒绝时请改用 GitHub/Gitee 仓库。",
  ],
  "group.options": ["Sync options", "同步选项"],
  "set.remoteDir": ["Remote folder", "远端目录"],
  "set.remoteDirHelp": [
    "Folder inside the repository (or on the WebDAV server) that mirrors this vault. Empty = root.",
    "仓库（或 WebDAV 服务器）里对应这个笔记库的目录，留空为根目录。",
  ],
  "set.direction": ["Direction", "同步方向"],
  "direction.both": ["Both ways", "双向"],
  "direction.upload": ["Upload only", "仅上传"],
  "direction.download": ["Download only", "仅下载"],
  "set.onConflict": ["When both sides changed", "两边都改了时"],
  "conflict.skip": ["Skip and report", "跳过并提示"],
  "conflict.local": ["Keep local (upload)", "本地优先（上传）"],
  "conflict.remote": ["Keep remote (download)", "远端优先（下载）"],
  "set.attachments": ["Include attachments", "同步附件"],
  "set.attachmentsHelp": [
    "Images, audio and PDF next to the notes. WebDAV syncs text files only.",
    "笔记旁的图片、音频和 PDF；WebDAV 只同步文本文件。",
  ],
  "set.maxSize": ["Max file size (KB)", "单文件上限（KB）"],
  "set.exclude": ["Exclude", "排除"],
  "set.excludeHelp": [
    "One folder or * pattern per line, relative to the vault root. Hidden folders are always excluded.",
    "每行一个文件夹或 * 通配符，相对笔记库根目录；隐藏文件夹总是排除。",
  ],
  "set.mirrorDeletes": ["Mirror deletions", "同步删除"],
  "set.mirrorDeletesHelp": [
    "Deleting a note here deletes it remotely; a remote deletion moves the local copy to the trash. Off: the missing side is left alone.",
    "本地删除会删远端；远端删除会把本地副本移到回收站。关闭时两边缺失的文件保持不动。",
  ],

  "sync.disabled": [
    "Cloud sync is off. Turn it on in Settings → Plugins → Link & Sync Kit.",
    "网盘同步未启用，请到 设置 → 插件 → 双链补全与网盘同步 打开。",
  ],
  "sync.busy": ["A sync is already running.", "已有同步在进行。"],
  "sync.stopping": ["Stopping the current sync…", "正在停止当前同步…"],
  "sync.missingConfig": ["Fill in first: {fields}", "请先填写：{fields}"],
  "sync.summary": [
    "Sync done · uploaded {up} · downloaded {down} · conflicts {conf} · failed {err}",
    "同步完成：上传 {up} · 下载 {down} · 冲突 {conf} · 失败 {err}",
  ],
  "sync.nothing": ["Everything is already in sync.", "两端已一致，无需同步。"],
  "sync.cancelled": ["Sync was cancelled.", "同步已取消。"],
  "sync.failed": ["Sync failed: {message}", "同步失败：{message}"],
  "sync.testOk": ["Connected: {target}", "连接成功：{target}"],
  "sync.testFail": ["Connection failed: {message}", "连接失败：{message}"],
  "sync.truncated": ["The remote listing was truncated; sync again to continue.", "远端文件列表被截断，请再同步一次以继续。"],

  "report.uploaded": ["Uploaded", "已上传"],
  "report.downloaded": ["Downloaded", "已下载"],
  "report.conflicts": ["Conflicts (both sides changed)", "冲突（两边都改了）"],
  "report.remoteDeleted": ["Deleted remotely, kept locally", "远端已删除，本地保留"],
  "report.localDeleted": ["Deleted locally, kept remotely", "本地已删除，远端保留"],
  "report.deletedLocal": ["Moved to trash (deleted remotely)", "已移到回收站（远端已删除）"],
  "report.deletedRemote": ["Deleted remotely", "远端已删除"],
  "report.skipped": ["Skipped", "已跳过"],
  "report.errors": ["Errors", "出错"],
  "report.empty": ["No sync yet in this session.", "本次会话还没有同步过。"],
  "report.never": ["Never", "从未"],
  "skip.direction": ["sync direction", "同步方向"],
  "skip.tooLarge": ["over the size limit", "超过大小上限"],
  "skip.textOnly": ["WebDAV syncs text files only", "WebDAV 只同步文本文件"],
  "panel.syncNow": ["Sync now", "立即同步"],
  "panel.upload": ["Upload", "仅上传"],
  "panel.download": ["Download", "仅下载"],
  "panel.stop": ["Stop", "停止"],
  "panel.test": ["Test connection", "测试连接"],
  "panel.target": ["Target", "同步目标"],
  "panel.lastSync": ["Last sync", "上次同步"],
  "panel.off": ["Cloud sync is off. Enable it in this plugin's settings.", "网盘同步未启用，请在本插件的设置里打开。"],

  "error.http": ["Server answered HTTP {status} {message}", "服务器返回 HTTP {status} {message}"],
  "error.network": ["Network error: {message}", "网络错误：{message}"],
  "error.method": [
    "The Morz host refused the WebDAV {method} request. Use a GitHub/Gitee repository instead.",
    "Morz 宿主拒绝了 WebDAV 的 {method} 请求，请改用 GitHub/Gitee 仓库。",
  ],
  "error.notFound": ["Repository, branch or folder not found", "仓库、分支或目录不存在"],
  "error.auth": ["Authentication failed — check the token or password", "认证失败，请检查令牌或密码"],
  "error.empty": ["The server returned an unreadable response", "服务器返回了无法解析的内容"],
};

/* ------------------------------------------------------------------ *
 * Helpers
 * ------------------------------------------------------------------ */
const UTF8 = new TextEncoder();
const DECODER = new TextDecoder();
const NATIVE_POPUP = ".cm-tooltip-autocomplete";
const WYSIWYG_KEY = "morz.experimental";

function makeT(ctx) {
  return (key, vars) => {
    const pair = STRINGS[key] || [key, key];
    const text = ctx.i18n ? ctx.i18n.t(key, { en: pair[0], zh: pair[1] }) : pair[1];
    return vars ? String(text).replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined ? m : String(vars[k]))) : text;
  };
}

function errText(e) {
  if (!e) return "unknown error";
  return typeof e === "string" ? e : e.message || String(e);
}

class SyncError extends Error {
  constructor(message, code) {
    super(message);
    this.name = "SyncError";
    this.code = code || null;
  }
}

function bytesToB64(bytes) {
  let text = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    text += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
  }
  return btoa(text);
}

function b64ToBytes(b64) {
  const clean = String(b64 || "").replace(/\s+/g, "");
  if (!clean) return new Uint8Array(0);
  const text = atob(clean);
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i);
  return out;
}

/** FNV-1a over the bytes, two lanes, rendered as 16 hex chars. */
function hashBytes(bytes) {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < bytes.length; i++) {
    h1 ^= bytes[i];
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= (bytes[i] + i) & 0xff;
    h2 = Math.imul(h2, 0x01000193) >>> 0;
  }
  return h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0");
}

const TEXT_EXT = /\.(md|markdown|mdown|mkd|txt|text|json|canvas|yaml|yml|toml|csv|tsv)$/i;
const ATTACHMENT_EXT = /^\.(png|jpe?g|gif|webp|svg|avif|bmp|ico|mp3|wav|ogg|m4a|flac|aac|pdf)$/i;

function isTextPath(path) {
  return TEXT_EXT.test(path);
}

function extOf(path) {
  const i = path.lastIndexOf(".");
  return i >= 0 ? path.slice(i) : "";
}

function isSyncableAttachment(ext) {
  return ATTACHMENT_EXT.test(String(ext || "").toLowerCase());
}

function normDir(dir) {
  return String(dir || "").trim().replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
}

function parentDir(path) {
  const i = path.lastIndexOf("/");
  return i > 0 ? path.slice(0, i) : "";
}

function clockTime(ms) {
  const d = new Date(ms);
  const p = (n) => String(n).padStart(2, "0");
  return `${p(d.getHours())}:${p(d.getMinutes())}`;
}

function parseJson(text) {
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    throw new SyncError("Invalid JSON response", "parse");
  }
}

function injectStyle(css, onDispose) {
  if (typeof document === "undefined" || !document.head) return null;
  const style = document.createElement("style");
  style.setAttribute("data-lsk", "style");
  style.textContent = css;
  document.head.append(style);
  onDispose(() => style.remove());
  return style;
}

/** Exclusion rules: a folder prefix (itself and everything below) or a `*` glob. */
function compileExclude(list) {
  const rules = [];
  for (const raw of String(list || "").split(/\r?\n/)) {
    const line = raw.trim().replace(/^\/+|\/+$/g, "");
    if (!line || line.startsWith("#")) continue;
    const pattern = line.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
    rules.push(new RegExp("^(?:" + pattern + ")(?:/|$)", "i"));
  }
  return rules;
}

function isHiddenPath(path) {
  return path.split("/").some((part) => part.startsWith("."));
}

/* ------------------------------------------------------------------ *
 * Settings
 * ------------------------------------------------------------------ */
const DEFAULTS = {
  completionEnabled: true,
  wysiwyg: false,
  syncEnabled: false,
  provider: "github",
  autoSync: false,
  autoSyncDelaySec: 30,
  repoOwner: "",
  repoName: "",
  branch: "main",
  token: "",
  apiBase: "",
  webdavUrl: "",
  webdavUser: "",
  webdavPass: "",
  remoteDir: "",
  direction: "both",
  onConflict: "skip",
  syncAttachments: false,
  maxFileSizeKB: 512,
  exclude: "Morz Guides",
  mirrorDeletes: false,
};

function normalizeSettings(raw) {
  const s = { ...DEFAULTS, ...(raw || {}) };
  const pick = (value, allowed, fallback) => (allowed.includes(value) ? value : fallback);
  s.provider = pick(s.provider, ["github", "gitee", "webdav"], "github");
  s.direction = pick(s.direction, ["both", "upload", "download"], "both");
  s.onConflict = pick(s.onConflict, ["skip", "local", "remote"], "skip");
  for (const key of ["completionEnabled", "wysiwyg", "syncEnabled", "autoSync", "syncAttachments", "mirrorDeletes"]) {
    s[key] = s[key] === true;
  }
  for (const key of ["repoOwner", "repoName", "branch", "token", "apiBase", "webdavUrl", "webdavUser", "webdavPass", "remoteDir", "exclude"]) {
    s[key] = typeof s[key] === "string" ? s[key] : "";
  }
  s.maxFileSizeKB = Math.min(8192, Math.max(16, Number(s.maxFileSizeKB) || DEFAULTS.maxFileSizeKB));
  s.autoSyncDelaySec = Math.min(600, Math.max(5, Number(s.autoSyncDelaySec) || DEFAULTS.autoSyncDelaySec));
  return s;
}

function schemaFields(t) {
  const d = DEFAULTS;
  const repoOnly = { key: "provider", equals: "webdav" };
  const davOnly = { key: "provider", notEquals: "webdav" };
  return [
    { key: "completionEnabled", label: t("set.completion"), type: "boolean", value: d.completionEnabled, help: t("set.completionHelp") },
    { key: "wysiwyg", label: t("set.wysiwyg"), type: "boolean", value: d.wysiwyg, help: t("set.wysiwygHelp") },
    { key: "syncEnabled", label: t("set.syncEnabled"), type: "boolean", value: d.syncEnabled, group: t("group.sync") },
    {
      key: "provider", label: t("set.provider"), type: "select", value: d.provider,
      options: [["github", t("provider.github")], ["gitee", t("provider.gitee")], ["webdav", t("provider.webdav")]],
    },
    { key: "autoSync", label: t("set.autoSync"), type: "boolean", value: d.autoSync, help: t("set.autoSyncHelp", { sec: d.autoSyncDelaySec }) },
    { key: "autoSyncDelaySec", label: t("set.autoSyncDelay"), type: "number", min: 5, max: 600, value: d.autoSyncDelaySec, advanced: true },
    { key: "repoOwner", label: t("set.owner"), type: "text", value: "", group: t("group.repo"), disabledWhen: repoOnly },
    { key: "repoName", label: t("set.repo"), type: "text", value: "", disabledWhen: repoOnly },
    { key: "branch", label: t("set.branch"), type: "text", value: d.branch, disabledWhen: repoOnly },
    { key: "token", label: t("set.token"), type: "password", secret: true, value: "", help: t("set.tokenHelp"), disabledWhen: repoOnly },
    { key: "apiBase", label: t("set.apiBase"), type: "text", value: "", help: t("set.apiBaseHelp"), advanced: true, disabledWhen: repoOnly },
    { key: "webdavUrl", label: t("set.webdavUrl"), type: "text", value: "", group: t("group.webdav"), help: t("set.webdavUrlHelp"), disabledWhen: davOnly },
    { key: "webdavUser", label: t("set.webdavUser"), type: "text", value: "", disabledWhen: davOnly },
    { key: "webdavPass", label: t("set.webdavPass"), type: "password", secret: true, value: "", help: t("set.webdavNote"), disabledWhen: davOnly },
    { key: "remoteDir", label: t("set.remoteDir"), type: "text", value: "", group: t("group.options"), help: t("set.remoteDirHelp") },
    {
      key: "direction", label: t("set.direction"), type: "radio", value: d.direction,
      options: [["both", t("direction.both")], ["upload", t("direction.upload")], ["download", t("direction.download")]],
    },
    {
      key: "onConflict", label: t("set.onConflict"), type: "select", value: d.onConflict,
      options: [["skip", t("conflict.skip")], ["local", t("conflict.local")], ["remote", t("conflict.remote")]],
    },
    { key: "syncAttachments", label: t("set.attachments"), type: "boolean", value: d.syncAttachments, help: t("set.attachmentsHelp") },
    { key: "maxFileSizeKB", label: t("set.maxSize"), type: "number", min: 16, max: 8192, value: d.maxFileSizeKB, disabledWhen: { key: "syncAttachments", notEquals: true } },
    { key: "exclude", label: t("set.exclude"), type: "textarea", rows: 3, value: d.exclude, help: t("set.excludeHelp") },
    { key: "mirrorDeletes", label: t("set.mirrorDeletes"), type: "boolean", value: d.mirrorDeletes, advanced: true, help: t("set.mirrorDeletesHelp") },
  ];
}

/* ------------------------------------------------------------------ *
 * Module 2 — pure WYSIWYG switch (Morz's own experimental flag)
 * ------------------------------------------------------------------ */
function readHostWysiwyg(root) {
  const g = root || (typeof window !== "undefined" ? window : undefined);
  try {
    const active = g && g.__MORZ_EXPERIMENTAL_ACTIVE__;
    if (active && typeof active.wysiwyg === "boolean") return active.wysiwyg;
  } catch { /* fall through */ }
  try {
    const raw = g && g.localStorage && g.localStorage.getItem(WYSIWYG_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    if (parsed && typeof parsed.wysiwyg === "boolean") return parsed.wysiwyg;
  } catch { /* fall through */ }
  return false;
}

function writeHostWysiwyg(on, root) {
  const g = root || (typeof window !== "undefined" ? window : undefined);
  try {
    if (g && typeof g.__MORZ_EXPERIMENTAL_SET__ === "function") {
      g.__MORZ_EXPERIMENTAL_SET__({ wysiwyg: on });
      return true;
    }
  } catch { /* fall through to localStorage */ }
  try {
    const ls = g && g.localStorage;
    if (!ls) return false;
    let parsed = {};
    try {
      parsed = JSON.parse(ls.getItem(WYSIWYG_KEY) || "null") || {};
    } catch { /* start fresh */ }
    if (typeof parsed !== "object" || !parsed) parsed = {};
    parsed.wysiwyg = on;
    delete parsed.explicitEditOnly;
    delete parsed.alwaysHideMarks;
    ls.setItem(WYSIWYG_KEY, JSON.stringify(parsed));
    return true;
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ *
 * Module 1 — link completion: pure part
 * ------------------------------------------------------------------ */
const CODE_NODES = new Set(["FencedCode", "CodeBlock", "CodeMark", "InlineCode", "CommentBlock", "HTMLBlock", "FrontMatter", "InlineMath", "BlockMath"]);
const POPUP_CSS = `
.lsk-ac{background:var(--ui-panel,var(--ui-bg,#fff));color:var(--ui-text,inherit);border:1px solid var(--ui-border,rgba(127,127,127,.35));border-radius:var(--mz-radius-sm,6px);box-shadow:0 6px 20px rgba(0,0,0,.18);padding:4px;min-width:220px;max-width:min(480px,84vw);max-height:16em;overflow:auto;font-family:inherit;font-size:var(--mz-font-small,13px);line-height:1.4}
.lsk-ac-item{display:flex;align-items:center;gap:8px;padding:4px 8px;border-radius:var(--mz-radius-xs,4px);cursor:pointer;white-space:nowrap}
.lsk-ac-item[aria-selected="true"]{background:var(--ui-hover,rgba(127,127,127,.15))}
.lsk-ac-icon{flex:none;width:1.8em;text-align:center;opacity:.6;font-size:.92em}
.lsk-ac-name{overflow:hidden;text-overflow:ellipsis;min-width:0}
.lsk-ac-detail{margin-left:auto;flex:none;padding-left:12px;opacity:.55;font-size:.92em}
@media (hover:hover) and (pointer:fine){.lsk-ac-item:hover{background:var(--ui-hover,rgba(127,127,127,.15))}}
`;

/** `^id` anchors of a Markdown text, outside fenced code blocks. */
function extractBlocks(text) {
  const out = [];
  if (!text) return out;
  const lines = String(text).split(/\r?\n/);
  let fence = null;
  let lastText = "";
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const f = /^\s{0,3}(`{3,}|~{3,})/.exec(line);
    if (f) {
      if (!fence) fence = f[1][0];
      else if (f[1][0] === fence) fence = null;
      continue;
    }
    if (fence) continue;
    const m = /(?:^|\s)\^([A-Za-z0-9_-]+)\s*$/.exec(line);
    if (!m) {
      if (line.trim()) lastText = line.trim();
      continue;
    }
    let preview = line.replace(/\s*\^[A-Za-z0-9_-]+\s*$/, "").trim() || lastText;
    preview = preview
      .replace(/^\s{0,3}#{1,6}\s+/, "")
      .replace(/\s*#*\s*$/, "")
      .replace(/^\s*(?:[-*+]|\d{1,9}[.)])\s+(?:\[[ xX]\]\s+)?/, "");
    if (!out.some((b) => b.id === m[1])) out.push({ id: m[1], text: preview.slice(0, 80), line: i + 1 });
  }
  return out;
}

/** Headings of a Markdown text, outside fenced code blocks. */
function extractHeadings(text) {
  const out = [];
  if (!text) return out;
  let fence = null;
  for (const line of String(text).split(/\r?\n/)) {
    const f = /^\s{0,3}(`{3,}|~{3,})/.exec(line);
    if (f) {
      if (!fence) fence = f[1][0];
      else if (f[1][0] === fence) fence = null;
      continue;
    }
    if (fence) continue;
    const m = /^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
    if (m) out.push({ level: m[1].length, text: m[2], pos: 0 });
  }
  return out;
}

/** 4 = prefix, 3 = substring, 2 = in-order characters, 1 = no query, 0 = no match. */
function scoreMatch(text, query) {
  const hay = String(text).toLowerCase();
  const q = String(query).trim().toLowerCase();
  if (!q) return 1;
  if (hay.startsWith(q)) return 4;
  if (hay.includes(q)) return 3;
  let i = 0;
  for (const ch of hay) {
    if (ch === q[i]) i++;
    if (i >= q.length) return 2;
  }
  return 0;
}

/** What the user is typing, from the line text before the cursor. */
function parseTrigger(before, lineFrom) {
  const m = /(!?)\[\[([^\]\n|]*)$/.exec(before);
  if (!m) return null;
  const openFrom = lineFrom + m.index;
  const inner = m[2];
  const innerFrom = openFrom + m[1].length + 2;
  const hash = inner.indexOf("#");
  const caret = inner.indexOf("^");
  let kind;
  let target;
  let query;
  let replaceFrom;
  let shorthand = false;
  if (caret !== -1 && (hash === -1 || caret < hash)) {
    // `[[note^` — the SoloMD-style shorthand; rewritten to the canonical `[[note#^id]]`.
    kind = "block";
    shorthand = true;
    target = inner.slice(0, caret).trim();
    query = inner.slice(caret + 1);
    replaceFrom = innerFrom + caret;
  } else if (hash !== -1) {
    const after = inner.slice(hash + 1);
    const c2 = after.indexOf("^");
    if (c2 !== -1) {
      kind = "block";
      target = inner.slice(0, hash).trim();
      query = after.slice(c2 + 1);
      replaceFrom = innerFrom + hash + 1 + c2 + 1;
    } else {
      kind = "heading";
      target = inner.slice(0, hash).trim();
      query = after;
      replaceFrom = innerFrom + hash + 1;
    }
  } else {
    kind = "file";
    target = "";
    query = inner;
    replaceFrom = innerFrom;
  }
  return { kind, embed: m[1] === "!", target, query, replaceFrom, shorthand, inner, openFrom };
}

/** The edit an accepted item produces: replace `[replaceFrom, head + end)` with `insert`. */
function buildInsert(trigger, tail, item) {
  const end = tail.slice(0, 2) === "]]" ? 2 : 0;
  if (trigger.kind === "heading") return { insert: item.label + "]]", end };
  if (trigger.kind === "block") return { insert: (trigger.shorthand ? "#^" : "") + item.id + "]]", end };
  return { insert: (item.insert || item.label) + "]]", end };
}

/** Same naming rule as Morz's own popup: basename when unique, else the path without `.md`. */
function linkName(file, files) {
  if (file.kind === "attachment") return file.path;
  const lower = file.basename.toLowerCase();
  const unique = files.filter((f) => f.basename.toLowerCase() === lower).length <= 1;
  return unique ? file.basename : file.path.replace(/\.md$/i, "");
}

/* ------------------------------------------------------------------ *
 * Module 1 — link completion: editor runtime
 * ------------------------------------------------------------------ */
function createCompletion(ctx, t, getSettings) {
  const editor = ctx.editor;
  const cm = editor && editor.cm;
  if (!cm || typeof editor.registerExtension !== "function") return { dispose() {} };
  const { ViewPlugin, keymap, StateField, StateEffect } = cm;
  const showTooltip = cm.showTooltip || null;
  const prec = cm.Prec || null;
  const syntaxTree = cm.syntaxTree || null;
  const disposers = [];
  const onDispose = (fn) => disposers.push(fn);
  injectStyle(POPUP_CSS, onDispose);

  const ctl = { view: null, open: false, trigger: null, items: [], selected: 0, seq: 0, dom: null, list: null, fallback: null, observer: null };

  const setTip = StateEffect.define();
  const tipField = StateField.define({
    create() { return null; },
    update(value, tr) {
      for (const effect of tr.effects) if (effect.is(setTip)) return effect.value;
      return value;
    },
    provide: (field) => (showTooltip
      ? showTooltip.computeN([field], (state) => {
        const tip = state.field(field);
        return tip ? [tip] : [];
      })
      : []),
  });
  const tipCreate = () => ({ dom: ensureDom(), overlap: true });

  function ensureDom() {
    if (ctl.dom) return ctl.dom;
    const dom = document.createElement("div");
    dom.className = "lsk-ac";
    dom.setAttribute("role", "listbox");
    const list = document.createElement("div");
    dom.append(list);
    ctl.dom = dom;
    ctl.list = list;
    return dom;
  }

  function renderList(view) {
    const list = ctl.list;
    list.replaceChildren();
    ctl.items.forEach((item, i) => {
      const row = document.createElement("div");
      row.className = "lsk-ac-item";
      row.setAttribute("role", "option");
      row.setAttribute("aria-selected", i === ctl.selected ? "true" : "false");
      const icon = document.createElement("span");
      icon.className = "lsk-ac-icon";
      icon.textContent = item.icon;
      const name = document.createElement("span");
      name.className = "lsk-ac-name";
      name.textContent = item.label;
      row.append(icon, name);
      if (item.detail) {
        const detail = document.createElement("span");
        detail.className = "lsk-ac-detail";
        detail.textContent = item.detail;
        row.append(detail);
      }
      row.addEventListener("mousedown", (e) => e.preventDefault());
      row.addEventListener("click", () => {
        ctl.selected = i;
        accept(view);
      });
      list.append(row);
    });
  }

  function nativeOpen(view) {
    try {
      return !!(view && view.dom && view.dom.ownerDocument && view.dom.ownerDocument.querySelector(NATIVE_POPUP));
    } catch {
      return false;
    }
  }

  function position(view) {
    const pos = ctl.trigger.head;
    if (showTooltip) {
      view.dispatch({ effects: [setTip.of({ pos, above: false, create: tipCreate, overlap: true })] });
      return;
    }
    // Hosts without showTooltip: a fixed-position card anchored under the cursor.
    let coords = null;
    try { coords = view.coordsAtPos(pos); } catch { /* no coordinates */ }
    const owner = view.dom && view.dom.ownerDocument;
    const host = (ctx.ui && ctx.ui.floatingHost) || (owner && owner.body);
    if (!host) return;
    if (!ctl.fallback) {
      ctl.fallback = document.createElement("div");
      ctl.fallback.className = "lsk-ac-fallback";
      ctl.fallback.style.cssText = "position:fixed;z-index:940;";
      ctl.fallback.append(ensureDom());
      host.append(ctl.fallback);
    }
    if (coords) {
      ctl.fallback.style.left = Math.round(coords.left) + "px";
      ctl.fallback.style.top = Math.round(coords.bottom + 4) + "px";
    }
  }

  function hide(view) {
    const v = view || ctl.view;
    ctl.open = false;
    stopObserver();
    if (v && showTooltip) {
      try {
        if (v.state.field(tipField, false)) v.dispatch({ effects: [setTip.of(null)] });
      } catch { /* view gone */ }
    }
    if (ctl.fallback) {
      ctl.fallback.remove();
      ctl.fallback = null;
    }
  }

  function startObserver(view) {
    if (ctl.observer || typeof MutationObserver === "undefined") return;
    const target = view.dom && view.dom.ownerDocument && view.dom.ownerDocument.body;
    if (!target) return;
    // Morz's own popup appearing (late or on a newer build) always wins.
    ctl.observer = new MutationObserver(() => {
      if (ctl.open && nativeOpen(ctl.view)) hide();
    });
    ctl.observer.observe(target, { childList: true, subtree: true });
  }

  function stopObserver() {
    if (ctl.observer) {
      ctl.observer.disconnect();
      ctl.observer = null;
    }
  }

  const filesCache = { at: 0, items: null };
  const metaCache = new Map();
  const clearCaches = () => {
    filesCache.at = 0;
    filesCache.items = null;
    metaCache.clear();
  };
  for (const event of ["create", "modify", "delete", "rename"]) {
    try { onDispose(ctx.vault.on(event, clearCaches)); } catch { /* no events on this host */ }
  }
  try { onDispose(ctx.meta.onChange(clearCaches)); } catch { /* no index events */ }

  async function getFiles() {
    if (filesCache.items && Date.now() - filesCache.at < 3000) return filesCache.items;
    const notes = await ctx.vault.list();
    let attachments = [];
    try { attachments = (await ctx.vault.attachments()) || []; } catch { /* attachments unsupported */ }
    filesCache.items = [
      ...notes.map((f) => ({ path: f.path, basename: f.basename, kind: "note" })),
      ...attachments.map((f) => ({ path: f.path, basename: f.basename, kind: "attachment" })),
    ];
    filesCache.at = Date.now();
    return filesCache.items;
  }

  async function resolveTarget(target) {
    const current = ctx.active.path();
    if (!target) return current;
    if (typeof ctx.vault.resolveLink === "function") {
      try {
        const resolved = await ctx.vault.resolveLink(target, { source: current || undefined });
        if (resolved) return resolved;
      } catch { /* fall back to name matching */ }
    }
    const files = await getFiles();
    const norm = (s) => s.replace(/\\/g, "/").replace(/\.md$/i, "").toLowerCase();
    const wanted = norm(target);
    const hit = files.find((f) => norm(f.path) === wanted)
      || files.find((f) => f.kind === "note" && f.basename.toLowerCase() === wanted)
      || files.find((f) => norm(f.path).endsWith("/" + wanted));
    return hit ? hit.path : null;
  }

  async function readMeta(path) {
    const cached = metaCache.get(path);
    if (cached && Date.now() - cached.at < 2000) return cached;
    const current = ctx.active.path();
    let text = null;
    let headings = [];
    try { text = path === current ? ctx.active.text() : await ctx.vault.read(path); } catch { /* unreadable */ }
    try { headings = path === current ? (ctx.active.headings() || []) : ((await ctx.meta.headings(path)) || []); } catch { /* no index */ }
    if (!headings.length && typeof text === "string") headings = extractHeadings(text);
    const entry = { at: Date.now(), headings, blocks: typeof text === "string" ? extractBlocks(text) : [] };
    metaCache.set(path, entry);
    return entry;
  }

  async function collect(trigger) {
    const query = trigger.query.trim();
    const scored = [];
    if (trigger.kind === "file") {
      const files = await getFiles();
      for (const f of files) {
        const score = scoreMatch(f.basename + " " + f.path, query);
        if (score > 0) scored.push({ label: f.basename, detail: f.path, icon: f.kind === "note" ? "≡" : "▣", insert: linkName(f, files), score });
      }
    } else {
      const path = await resolveTarget(trigger.target);
      if (!path) return [];
      const meta = await readMeta(path);
      if (trigger.kind === "heading") {
        for (const h of meta.headings) {
          const score = scoreMatch(h.text, query);
          if (score > 0) scored.push({ label: h.text, detail: "H" + h.level, icon: "H", score });
        }
      } else {
        for (const b of meta.blocks) {
          const score = scoreMatch(b.id + " " + b.text, query);
          if (score > 0) scored.push({ label: b.text || "^" + b.id, detail: "^" + b.id, icon: "^", id: b.id, score });
        }
      }
    }
    scored.sort((a, b) => b.score - a.score || a.label.localeCompare(b.label));
    return scored.slice(0, 60);
  }

  function inCode(state, pos) {
    if (!syntaxTree) return false;
    try {
      for (let node = syntaxTree(state).resolveInner(pos, 1); node; node = node.parent) {
        if (CODE_NODES.has(node.name)) return true;
        if (node.name === "Document") break;
      }
    } catch { /* tree unavailable */ }
    return false;
  }

  function readTrigger(view) {
    const state = view.state;
    const head = state.selection.main.head;
    const line = state.doc.lineAt(head);
    const trigger = parseTrigger(line.text.slice(0, head - line.from), line.from);
    if (!trigger || inCode(state, trigger.openFrom)) return null;
    trigger.head = head;
    return trigger;
  }

  async function evaluate() {
    const view = ctl.view;
    if (!view || !getSettings().completionEnabled) return hide();
    if (view.composing || view.state.readOnly) return hide();
    const trigger = readTrigger(view);
    if (!trigger || nativeOpen(view)) return hide();
    const seq = ++ctl.seq;
    const items = await collect(trigger);
    if (seq !== ctl.seq || ctl.view !== view) return;
    const now = readTrigger(view);
    if (!now || now.inner !== trigger.inner || nativeOpen(view) || view.composing) return hide();
    if (!items.length) return hide();
    ctl.open = true;
    ctl.trigger = now;
    ctl.items = items;
    ctl.selected = 0;
    ensureDom();
    renderList(view);
    position(view);
    startObserver(view);
  }

  const isOpen = (view) => ctl.open && ctl.view === view;

  function accept(view) {
    if (!isOpen(view)) return false;
    const item = ctl.items[ctl.selected];
    const trigger = ctl.trigger;
    hide(view);
    if (!item || !trigger) return true;
    const tail = view.state.doc.sliceString(trigger.head, trigger.head + 2);
    const plan = buildInsert(trigger, tail, item);
    try { ctx.active.replaceRange(trigger.replaceFrom, trigger.head + plan.end, plan.insert); } catch { /* read-only */ }
    return true;
  }

  function move(view, dir) {
    if (!isOpen(view) || !ctl.items.length) return false;
    ctl.selected = (ctl.selected + dir + ctl.items.length) % ctl.items.length;
    renderList(view);
    return true;
  }

  function escape(view) {
    if (!isOpen(view)) return false;
    hide(view);
    return true;
  }

  const KEYS = [
    { key: "ArrowDown", run: (view) => move(view, 1) },
    { key: "ArrowUp", run: (view) => move(view, -1) },
    { key: "Enter", run: accept },
    { key: "Tab", run: accept },
    { key: "Escape", run: escape },
  ];

  const run = () => { evaluate().catch(() => hide()); };
  // The built-in popup shows within ~300ms of typing; wait it out before offering ours.
  const slow = ctx.timers.debounce(run, 380);
  const fast = ctx.timers.debounce(run, 60);

  function onUpdate(u) {
    const view = u.view;
    if (view.composing) { hide(view); return; }
    if (!u.docChanged && !u.selectionSet && !u.focusChanged) return;
    if (u.focusChanged && view.hasFocus && ctl.view !== view) { hide(); ctl.view = view; }
    if (!ctl.view) ctl.view = view;
    if (ctl.view !== view) return;
    if (ctl.open && !nativeOpen(view)) { slow.cancel(); fast(); } else { fast.cancel(); slow(); }
  }

  const plugin = ViewPlugin.fromClass(class {
    constructor(view) { this.view = view; }
    update(u) { try { onUpdate(u); } catch { hide(u.view); } }
    destroy() {
      try {
        if (ctl.view === this.view) { hide(); ctl.view = null; }
      } catch { /* view destroyed */ }
    }
  });
  const keyExt = prec ? prec.highest(keymap.of(KEYS)) : keymap.of(KEYS);
  const off = editor.registerExtension([tipField, plugin, keyExt]);

  return {
    dispose() {
      try { hide(); } catch { /* nothing open */ }
      try { slow.cancel(); fast.cancel(); } catch { /* timers gone */ }
      try { off(); } catch { /* already removed */ }
      for (const fn of disposers.reverse()) { try { fn(); } catch { /* ignore */ } }
    },
  };
}

/* ------------------------------------------------------------------ *
 * Module 3 — cloud sync
 * ------------------------------------------------------------------ */
const PROPFIND_BODY = '<?xml version="1.0" encoding="utf-8"?><d:propfind xmlns:d="DAV:"><d:prop><d:getetag/><d:getlastmodified/><d:getcontentlength/><d:resourcetype/></d:prop></d:propfind>';
const FATAL_CODES = new Set(["auth", "denied", "method", "network", "notfound"]);

const emptyReport = () => ({
  uploaded: [], downloaded: [], conflicts: [], remoteDeleted: [], localDeleted: [],
  deletedLocal: [], deletedRemote: [], skipped: [], errors: [], notes: [], cancelled: false,
});

/** Entries of a PROPFIND response, as paths relative to the requested collection. */
function parseWebdav(xml, baseUrl, includeSelf) {
  const out = [];
  if (typeof DOMParser === "undefined" || !xml) return out;
  let doc;
  try { doc = new DOMParser().parseFromString(xml, "application/xml"); } catch { return out; }
  if (!doc || doc.getElementsByTagName("parsererror").length) return out;
  let base = "";
  try { base = decodeURIComponent(new URL(baseUrl).pathname).replace(/\/+$/, ""); } catch { base = ""; }
  for (const response of Array.from(doc.getElementsByTagName("*")).filter((el) => el.localName === "response")) {
    let href = "";
    let etag = "";
    let size = 0;
    let modified = "";
    let isDir = false;
    for (const el of Array.from(response.getElementsByTagName("*"))) {
      if (el.localName === "href") href = el.textContent || "";
      else if (el.localName === "getetag") etag = el.textContent || "";
      else if (el.localName === "getcontentlength") size = Number(el.textContent) || 0;
      else if (el.localName === "getlastmodified") modified = el.textContent || "";
      else if (el.localName === "collection") isDir = true;
    }
    let path;
    try { path = decodeURIComponent(new URL(href, baseUrl).pathname).replace(/\/+$/, ""); } catch { path = href; }
    if (!base || !path.startsWith(base)) continue;
    path = path.slice(base.length).replace(/^\//, "");
    if (!path && !includeSelf) continue;
    out.push({ path, isDir, size, etag: (etag || modified + "|" + size).replace(/^W\//, "").replace(/"/g, "") });
  }
  return out;
}

function createSync(ctx, t, getSettings) {
  const scope = ctx.storage && typeof ctx.storage.scope === "function" ? ctx.storage.scope("sync") : null;
  const state = { running: false, stop: false, done: 0, total: 0, lastReport: null, lastError: null, lastAt: 0 };
  let refresh = () => {};
  const note = (message, kind) => { try { ctx.ui.notice(message, kind ? { kind } : undefined); } catch { /* notices unavailable */ } };
  const aborted = () => !!(ctx.lifecycle && ctx.lifecycle.signal && ctx.lifecycle.signal.aborted);

  const targetKey = (s) => {
    const dir = normDir(s.remoteDir);
    return s.provider === "webdav"
      ? `webdav|${s.webdavUrl.trim()}|${s.webdavUser.trim()}|${dir}`
      : `${s.provider}|${s.apiBase.trim()}|${s.repoOwner.trim()}|${s.repoName.trim()}|${s.branch.trim()}|${dir}`;
  };

  const describeTarget = (s) => {
    const dir = normDir(s.remoteDir);
    if (s.provider === "webdav") return `${s.webdavUrl.trim().replace(/\/+$/, "")}/${dir}`;
    return `${s.repoOwner.trim()}/${s.repoName.trim()} @ ${s.branch.trim() || "main"}${dir ? " / " + dir : ""}`;
  };

  const validate = (s) => {
    const missing = [];
    if (s.provider === "webdav") {
      if (!s.webdavUrl.trim()) missing.push(t("set.webdavUrl"));
      if (!s.webdavUser.trim()) missing.push(t("set.webdavUser"));
    } else {
      if (!s.repoOwner.trim()) missing.push(t("set.owner"));
      if (!s.repoName.trim()) missing.push(t("set.repo"));
      if (!s.token.trim()) missing.push(t("set.token"));
    }
    return missing;
  };

  async function request(url, init) {
    try {
      return await ctx.http.request(url, init);
    } catch (e) {
      throw new SyncError(t("error.network", { message: errText(e) }), "network");
    }
  }

  async function requestJson(url, init) {
    const res = await request(url, init);
    if (res.status >= 200 && res.status < 300) return parseJson(res.body);
    let msg = "";
    try { msg = (parseJson(res.body) || {}).message || ""; } catch { /* not JSON */ }
    msg = (msg || String(res.body || "")).slice(0, 160);
    if (res.status === 401 || res.status === 403) throw new SyncError(t("error.auth"), "auth");
    if (res.status === 404) throw new SyncError(t("error.notFound"), "notfound");
    if (res.status === 405 || res.status === 501) throw new SyncError(t("error.method", { method: init.method || "GET" }), "method");
    throw new SyncError(t("error.http", { status: res.status, message: msg }), "http");
  }

  /** GitHub Contents API (also Gitee's compatible version). */
  function gitBackend(s) {
    const gitee = s.provider === "gitee";
    const base = (s.apiBase.trim() || (gitee ? "https://gitee.com/api/v5" : "https://api.github.com")).replace(/\/+$/, "");
    const dir = normDir(s.remoteDir);
    const branch = s.branch.trim() || "main";
    const api = `${base}/repos/${encodeURIComponent(s.repoOwner.trim())}/${encodeURIComponent(s.repoName.trim())}`;
    const headers = gitee
      ? { authorization: "token " + s.token.trim(), "content-type": "application/json" }
      : { authorization: "Bearer " + s.token.trim(), accept: "application/vnd.github+json", "content-type": "application/json" };
    const enc = (p) => p.split("/").map(encodeURIComponent).join("/");
    const remotePath = (p) => (dir ? `${dir}/${p}` : p);
    const localPath = (rp) => (dir ? (rp.startsWith(dir + "/") ? rp.slice(dir.length + 1) : null) : rp);
    return {
      textOnly: false,
      async test() {
        const info = await requestJson(api, { headers });
        return (info && info.full_name) || describeTarget(s);
      },
      async list() {
        const out = new Map();
        try {
          const sha = gitee
            ? ((await requestJson(`${api}/branches/${encodeURIComponent(branch)}`, { headers })) || {}).commit?.sha
            : branch;
          if (!sha) throw new SyncError(t("error.notFound"), "notfound");
          const tree = await requestJson(`${api}/git/trees/${gitee ? sha : encodeURIComponent(sha)}?recursive=1`, { headers });
          for (const entry of (tree && tree.tree) || []) {
            if (entry.type !== "blob") continue;
            const path = localPath(entry.path);
            if (path) out.set(path, { sha: entry.sha, size: entry.size || 0 });
          }
          if (tree && tree.truncated) out.truncated = true;
        } catch (e) {
          if (!(e instanceof SyncError) || e.code !== "notfound") throw e;
          // Empty repository or branch not created yet: nothing remote so far.
        }
        return out;
      },
      async get(path) {
        const info = await requestJson(`${api}/contents/${enc(remotePath(path))}?ref=${encodeURIComponent(branch)}`, { headers });
        let b64 = info && info.encoding === "base64" ? info.content || "" : "";
        if (!b64 && info && info.sha) {
          const blob = await requestJson(`${api}/git/blobs/${info.sha}`, { headers });
          b64 = (blob && blob.content) || "";
        }
        return { bytes: b64ToBytes(b64), sha: (info && info.sha) || null };
      },
      async put(path, bytes, sha) {
        const body = { message: `morz-sync: ${path}`, content: bytesToB64(bytes), branch };
        if (sha) body.sha = sha;
        const res = await requestJson(`${api}/contents/${enc(remotePath(path))}`, { method: "PUT", headers, body: JSON.stringify(body) });
        return (res && res.content && res.content.sha) || (res && res.commit && res.commit.sha) || null;
      },
      async del(path, sha) {
        await requestJson(`${api}/contents/${enc(remotePath(path))}`, {
          method: "DELETE", headers, body: JSON.stringify({ message: `morz-sync: delete ${path}`, sha, branch }),
        });
      },
    };
  }

  /** WebDAV: list / download work everywhere; upload is text-only because ctx.http takes a string body. */
  function webdavBackend(s) {
    const base = s.webdavUrl.trim().replace(/\/+$/, "");
    const dir = normDir(s.remoteDir);
    const headers = { authorization: "Basic " + bytesToB64(UTF8.encode(`${s.webdavUser.trim()}:${s.webdavPass}`)) };
    const urlOf = (p) => base + "/" + (dir ? dir.split("/").map(encodeURIComponent).join("/") + (p ? "/" : "") : "") + (p ? p.split("/").map(encodeURIComponent).join("/") : "");
    // folders known to exist on the server, as vault-relative paths
    const dirs = new Set([""]);
    const check = (res, method, ok) => {
      if (ok.includes(res.status)) return true;
      if (res.status === 401 || res.status === 403) throw new SyncError(t("error.auth"), "auth");
      if (res.status === 405 || res.status === 501) throw new SyncError(t("error.method", { method }), "method");
      if (res.status === 404) throw new SyncError(t("error.notFound"), "notfound");
      throw new SyncError(t("error.http", { status: res.status, message: "" }), "http");
    };
    const propfind = async (path, depth, includeSelf) => {
      const res = await request(urlOf(path), { method: "PROPFIND", headers: { ...headers, depth }, body: PROPFIND_BODY });
      check(res, "PROPFIND", [207]);
      return parseWebdav(res.body, urlOf(path), includeSelf);
    };
    return {
      textOnly: true,
      async test() {
        await propfind("", "0", true);
        return describeTarget(s);
      },
      async list() {
        const out = new Map();
        const walk = async (rel, depth) => {
          if (depth > 8) return;
          // entries come back relative to the requested collection; make them vault-relative
          for (const raw of await propfind(rel, "1")) {
            const entry = { ...raw, path: rel ? `${rel}/${raw.path}` : raw.path };
            if (entry.isDir) {
              if (!dirs.has(entry.path)) { dirs.add(entry.path); await walk(entry.path, depth + 1); }
            } else {
              out.set(entry.path, { sha: entry.etag, size: entry.size });
            }
          }
        };
        try { await walk("", 0); } catch (e) { if (!(e instanceof SyncError) || e.code !== "notfound") throw e; }
        return out;
      },
      async get(path) {
        const res = await request(urlOf(path), { headers, responseType: "bytes" });
        check(res, "GET", [200]);
        return { bytes: res.bytes || new Uint8Array(0), sha: null };
      },
      async put(path, bytes) {
        let sub = "";
        for (const part of path.split("/").slice(0, -1)) {
          sub = sub ? `${sub}/${part}` : part;
          if (dirs.has(sub)) continue;
          const res = await request(urlOf(sub), { method: "MKCOL", headers });
          check(res, "MKCOL", [201, 405]);
          dirs.add(sub);
        }
        const res = await request(urlOf(path), { method: "PUT", headers: { ...headers, "content-type": "text/plain; charset=utf-8" }, body: DECODER.decode(bytes) });
        check(res, "PUT", [200, 201, 204]);
        const self = (await propfind(path, "0", true)).find((entry) => entry.path === "" && !entry.isDir);
        return self ? self.etag : null;
      },
      async del(path) {
        const res = await request(urlOf(path), { method: "DELETE", headers });
        check(res, "DELETE", [200, 202, 204, 404]);
      },
    };
  }

  const makeBackend = (s) => (s.provider === "webdav" ? webdavBackend(s) : gitBackend(s));

  /* ---- local side ---- */
  async function listLocal(s) {
    const map = new Map();
    const rules = compileExclude(s.exclude);
    const add = (f, text) => {
      if (!f || !f.path || map.has(f.path) || isHiddenPath(f.path)) return;
      if (rules.some((rx) => rx.test(f.path))) return;
      map.set(f.path, { path: f.path, mtime: f.mtime || 0, size: f.size || 0, text });
    };
    for (const f of (await ctx.vault.list()) || []) add(f, true);
    if (s.syncAttachments) {
      let attachments = [];
      try { attachments = (await ctx.vault.attachments()) || []; } catch { /* unsupported */ }
      for (const f of attachments) if (isSyncableAttachment(f.ext || extOf(f.path))) add(f, false);
    }
    return map;
  }

  async function readLocal(path, info) {
    if (info.text) return UTF8.encode(await ctx.vault.read(path));
    const blob = await ctx.vault.readBlob(path);
    if (!blob) throw new SyncError("empty blob");
    return new Uint8Array(await blob.arrayBuffer());
  }

  async function writeLocal(path, bytes, existed) {
    const dir = parentDir(path);
    if (dir && typeof ctx.vault.mkdir === "function") { try { await ctx.vault.mkdir(dir); } catch { /* exists */ } }
    if (isTextPath(path)) {
      const text = DECODER.decode(bytes);
      if (existed) await ctx.vault.write(path, text);
      else await ctx.vault.create(path, text);
    } else {
      await ctx.vault.writeBlob(path, new Blob([bytes]));
    }
  }

  async function loadState(s) {
    if (!scope) return {};
    try {
      const saved = await scope.get("state:" + targetKey(s));
      return saved && typeof saved === "object" ? saved : {};
    } catch { return {}; }
  }

  async function saveState(s, next) {
    if (!scope) return;
    try { await scope.set("state:" + targetKey(s), next); } catch { /* state is an optimisation */ }
  }

  /* ---- one path ---- */
  async function syncOne({ backend, local, remote, prev, next, report, path, canUp, canDown, s }) {
    const L = local.get(path);
    const R = remote.get(path);
    const S = prev[path];
    const cap = s.maxFileSizeKB * 1024;
    const localChanged = !S || !L || L.mtime !== S.mtime || L.size !== S.size;
    const remoteChanged = !S || !R || R.sha !== S.sha;

    const upload = async () => {
      if (L.size > cap) { report.skipped.push({ path, reason: t("skip.tooLarge") }); return; }
      if (backend.textOnly && !L.text) { report.skipped.push({ path, reason: t("skip.textOnly") }); return; }
      const bytes = await readLocal(path, L);
      const sha = await backend.put(path, bytes, R ? R.sha : null);
      const st = (await ctx.vault.stat(path)) || L;
      next[path] = { sha: sha || (R ? R.sha : null), mtime: st.mtime || 0, size: st.size || bytes.length };
      remote.set(path, { sha: next[path].sha, size: next[path].size });
      report.uploaded.push(path);
    };

    const download = async () => {
      if (R.size > cap) { report.skipped.push({ path, reason: t("skip.tooLarge") }); return; }
      const got = await backend.get(path);
      if (got.bytes.length > cap) { report.skipped.push({ path, reason: t("skip.tooLarge") }); return; }
      await writeLocal(path, got.bytes, !!L);
      const st = (await ctx.vault.stat(path)) || {};
      next[path] = { sha: got.sha || R.sha, mtime: st.mtime || 0, size: st.size || got.bytes.length };
      local.set(path, { path, mtime: next[path].mtime, size: next[path].size, text: L ? L.text : isTextPath(path) });
      report.downloaded.push(path);
    };

    const conflict = async (allowUpload, allowDownload) => {
      if (s.onConflict === "local" && allowUpload) return upload();
      if (s.onConflict === "remote" && allowDownload) return download();
      report.conflicts.push(path);
    };

    const skipDirection = () => report.skipped.push({ path, reason: t("skip.direction") });

    if (L && !R) {
      if (!S) { if (canUp) await upload(); else skipDirection(); }
      else if (s.mirrorDeletes && canDown) {
        if (ctx.vault.trash) await ctx.vault.trash(path); else await ctx.vault.remove(path);
        delete next[path];
        report.deletedLocal.push(path);
      } else if (S.remoteDeleted && !localChanged) {
        next[path] = S; // already reported on an earlier run
      } else if (localChanged) {
        // edited here after the remote deletion: nothing to download, so only "local" can act
        await conflict(canUp, false);
      } else {
        next[path] = { ...S, sha: null, remoteDeleted: true };
        report.remoteDeleted.push(path);
      }
      return;
    }

    if (!L && R) {
      if (!S) { if (canDown) await download(); else skipDirection(); }
      else if (s.mirrorDeletes && canUp) {
        await backend.del(path, R.sha);
        delete next[path];
        report.deletedRemote.push(path);
      } else if (S.localDeleted) {
        next[path] = S; // already reported on an earlier run
      } else {
        next[path] = { ...S, localDeleted: true };
        report.localDeleted.push(path);
      }
      return;
    }

    if (!S) {
      // First time this device meets the pair: identical content is simply adopted.
      if (R.size !== L.size) return conflict();
      const theirs = await backend.get(path);
      if (hashBytes(theirs.bytes) !== hashBytes(await readLocal(path, L))) return conflict();
      next[path] = { sha: R.sha, mtime: L.mtime, size: L.size };
      return;
    }

    if (!localChanged && !remoteChanged) { next[path] = S; return; }
    if (localChanged && !remoteChanged) { if (canUp) await upload(); else skipDirection(); return; }
    if (!localChanged && remoteChanged) { if (canDown) await download(); else skipDirection(); return; }
    await conflict(canUp, canDown);
  }

  function summary(r) {
    const changed = r.uploaded.length + r.downloaded.length + r.deletedLocal.length + r.deletedRemote.length;
    const issues = r.conflicts.length + r.errors.length + r.skipped.length;
    if (!changed && !issues) return t("sync.nothing");
    const text = t("sync.summary", { up: r.uploaded.length, down: r.downloaded.length, conf: r.conflicts.length, err: r.errors.length });
    return r.cancelled ? `${text} · ${t("sync.cancelled")}` : text;
  }

  /* ---- a full run ---- */
  async function run(forceDirection) {
    const s = getSettings();
    if (!s.syncEnabled) { note(t("sync.disabled"), "warning"); return null; }
    if (state.running) { note(t("sync.busy"), "info"); return null; }
    const missing = validate(s);
    if (missing.length) { note(t("sync.missingConfig", { fields: missing.join(" / ") }), "warning"); return null; }

    state.running = true;
    state.stop = false;
    state.lastError = null;
    state.done = 0;
    state.total = 0;
    refresh();
    const direction = ["both", "upload", "download"].includes(forceDirection) ? forceDirection : s.direction;
    const canUp = direction !== "download";
    const canDown = direction !== "upload";
    const report = emptyReport();
    const backend = makeBackend(s);
    try {
      const [local, remote, prev] = await Promise.all([listLocal(s), backend.list(), loadState(s)]);
      if (remote.truncated) report.notes.push(t("sync.truncated"));
      const next = { ...prev };
      const paths = Array.from(new Set([...local.keys(), ...remote.keys()])).sort();
      state.total = paths.length;
      for (const path of paths) {
        if (state.stop || aborted()) { report.cancelled = true; break; }
        state.done++;
        refresh();
        try {
          await syncOne({ backend, local, remote, prev, next, report, path, canUp, canDown, s });
        } catch (e) {
          report.errors.push({ path, message: errText(e) });
          if (e instanceof SyncError && FATAL_CODES.has(e.code)) throw e;
        }
      }
      await saveState(s, next);
      report.at = Date.now();
      state.lastReport = report;
      state.lastAt = report.at;
      note(summary(report), report.errors.length ? "error" : report.conflicts.length ? "warning" : "success");
      return report;
    } catch (e) {
      state.lastError = errText(e);
      note(t("sync.failed", { message: state.lastError }), "error");
      return null;
    } finally {
      state.running = false;
      refresh();
    }
  }

  async function test() {
    const s = getSettings();
    const missing = validate(s);
    if (missing.length) { note(t("sync.missingConfig", { fields: missing.join(" / ") }), "warning"); return false; }
    try {
      const name = await makeBackend(s).test();
      note(t("sync.testOk", { target: name || describeTarget(s) }), "success");
      return true;
    } catch (e) {
      note(t("sync.testFail", { message: errText(e) }), "error");
      return false;
    }
  }

  function renderPanel() {
    const wrap = document.createElement("div");
    wrap.style.cssText = "padding:12px;display:flex;flex-direction:column;gap:10px;font-size:13px;";
    const s = getSettings();
    const row = (label, value) => {
      const line = document.createElement("div");
      line.style.cssText = "display:flex;gap:8px;";
      const a = document.createElement("span");
      a.style.cssText = "opacity:.6;flex:none;";
      a.textContent = label;
      const b = document.createElement("span");
      b.style.cssText = "word-break:break-all;";
      b.textContent = value;
      line.append(a, b);
      return line;
    };
    const buttons = document.createElement("div");
    buttons.style.cssText = "display:flex;flex-wrap:wrap;gap:8px;";
    const button = (label, onClick) => {
      const b = document.createElement("button");
      b.className = "button";
      b.textContent = label;
      b.addEventListener("click", onClick);
      buttons.append(b);
    };
    if (!s.syncEnabled) {
      const off = document.createElement("div");
      off.className = "muted";
      off.textContent = t("panel.off");
      wrap.append(off);
    } else {
      wrap.append(row(t("panel.target"), describeTarget(s)));
      wrap.append(row(t("panel.lastSync"), state.lastAt ? clockTime(state.lastAt) : t("report.never")));
      button(t("panel.syncNow"), () => void run("both"));
      button(t("panel.upload"), () => void run("upload"));
      button(t("panel.download"), () => void run("download"));
      if (state.running) button(t("panel.stop"), () => { state.stop = true; note(t("sync.stopping"), "info"); });
    }
    button(t("panel.test"), () => void test());
    wrap.append(buttons);

    const report = state.lastReport;
    const sections = [
      ["report.uploaded", report ? report.uploaded : []],
      ["report.downloaded", report ? report.downloaded : []],
      ["report.deletedRemote", report ? report.deletedRemote : []],
      ["report.deletedLocal", report ? report.deletedLocal : []],
      ["report.conflicts", report ? report.conflicts : []],
      ["report.remoteDeleted", report ? report.remoteDeleted : []],
      ["report.localDeleted", report ? report.localDeleted : []],
      ["report.errors", report ? report.errors.map((e) => `${e.path}: ${e.message}`) : []],
      ["report.skipped", report ? report.skipped.map((e) => `${e.path} (${e.reason})`) : []],
    ];
    let shown = false;
    for (const [key, items] of sections) {
      if (!items.length) continue;
      shown = true;
      const box = document.createElement("div");
      const title = document.createElement("div");
      title.style.cssText = "font-weight:600;margin-top:4px;";
      title.textContent = `${t(key)} · ${items.length}`;
      const list = document.createElement("div");
      list.style.cssText = "opacity:.8;word-break:break-all;white-space:pre-wrap;";
      list.textContent = items.slice(0, 200).join("\n") + (items.length > 200 ? "\n…" : "");
      box.append(title, list);
      wrap.append(box);
    }
    if (report) {
      for (const text of report.notes) {
        const d = document.createElement("div");
        d.className = "muted";
        d.textContent = text;
        wrap.append(d);
      }
    } else if (!shown) {
      const empty = document.createElement("div");
      empty.className = "muted";
      empty.textContent = t("report.empty");
      wrap.append(empty);
    }
    return wrap;
  }

  return {
    run,
    test,
    state,
    renderPanel,
    describeTarget: () => describeTarget(getSettings()),
    setRefresh(fn) { refresh = fn; },
  };
}

/* ------------------------------------------------------------------ *
 * Entry
 * ------------------------------------------------------------------ */
let activeKit = null;

async function activate(ctx) {
  const t = makeT(ctx);
  const note = (message, kind) => { try { ctx.ui.notice(message, kind ? { kind } : undefined); } catch { /* ignore */ } };
  const readSettings = async () => {
    try { return await ctx.settings.get(); } catch { return {}; }
  };
  let settings = normalizeSettings(await readSettings());
  const getSettings = () => settings;

  if (ctx.settings && typeof ctx.settings.defineSchema === "function") ctx.settings.defineSchema(schemaFields(t));

  // 1. completion
  const completion = createCompletion(ctx, t, getSettings);
  ctx.onDispose(() => completion.dispose());

  // 2. pure WYSIWYG — the host flag is the truth; mirror it into our setting once
  let lastWysiwyg = readHostWysiwyg();
  if (settings.wysiwyg !== lastWysiwyg) {
    settings.wysiwyg = lastWysiwyg;
    try { await ctx.settings.set({ wysiwyg: lastWysiwyg }); } catch { /* read-only settings */ }
  }
  const applyWysiwyg = async (on) => {
    if (!writeHostWysiwyg(on)) { note(t("set.wysiwygUnavailable"), "warning"); return; }
    const reload = await ctx.ui.confirm({
      title: t("confirm.wysiwygTitle"),
      message: t(on ? "confirm.wysiwygOn" : "confirm.wysiwygOff"),
      confirmLabel: t("confirm.reloadNow"),
      cancelLabel: t("confirm.later"),
    });
    if (!reload || typeof location === "undefined") return;
    try { if (ctx.active.isDirty()) await ctx.active.save(); } catch { /* save best effort */ }
    location.reload();
  };

  // 3. sync
  const sync = createSync(ctx, t, getSettings);
  let bar = null;
  const refreshStatus = () => { if (bar) bar.refresh(); };
  sync.setRefresh(refreshStatus);
  const statusText = () => {
    if (!getSettings().syncEnabled) return t("status.off");
    if (sync.state.running) return t("status.running", { done: sync.state.done, total: sync.state.total });
    if (sync.state.lastError) return t("status.error");
    if (sync.state.lastAt) return t("status.ok", { time: clockTime(sync.state.lastAt) });
    return t("status.idle");
  };
  const syncOn = () => getSettings().syncEnabled;

  ctx.ui.command({ id: "toggle-wysiwyg", name: t("cmd.toggleWysiwyg"), run: () => ctx.settings.set({ wysiwyg: !getSettings().wysiwyg }) });
  ctx.ui.command({
    id: "toggle-completion",
    name: t("cmd.toggleCompletion"),
    run: async () => {
      const next = !getSettings().completionEnabled;
      await ctx.settings.set({ completionEnabled: next });
      note(t("completion.state", { state: t(next ? "state.on" : "state.off") }), "info");
    },
  });
  ctx.ui.command({ id: "sync-now", name: t("cmd.syncNow"), enabled: syncOn, run: () => sync.run("both") });
  ctx.ui.command({ id: "sync-upload", name: t("cmd.syncUpload"), enabled: syncOn, run: () => sync.run("upload") });
  ctx.ui.command({ id: "sync-download", name: t("cmd.syncDownload"), enabled: syncOn, run: () => sync.run("download") });
  ctx.ui.command({
    id: "sync-stop",
    name: t("cmd.syncStop"),
    enabled: () => sync.state.running,
    run: () => { sync.state.stop = true; note(t("sync.stopping"), "info"); },
  });
  ctx.ui.command({ id: "sync-test", name: t("cmd.syncTest"), enabled: syncOn, run: () => sync.test() });
  ctx.ui.command({ id: "open-panel", name: t("cmd.openPanel"), run: () => ctx.ui.openPanel("sync") });

  bar = ctx.ui.statusBar({ id: "sync", text: statusText, title: t("status.title"), onClick: () => ctx.ui.openPanel("sync") });
  ctx.ui.panel({
    id: "sync",
    name: t("panel.name"),
    icon: '<path d="M17.5 19a4.5 4.5 0 0 0 .4-8.98A7 7 0 0 0 4.4 12.1 4 4 0 0 0 6 19.9z"/>',
    render: async () => sync.renderPanel(),
  });

  // auto sync: a quiet window after the last save
  let autoTimer = null;
  const scheduleAuto = () => {
    const s = getSettings();
    if (!s.syncEnabled || !s.autoSync) return;
    if (autoTimer !== null) { try { ctx.timers.clear(autoTimer); } catch { /* already fired */ } }
    autoTimer = ctx.timers.setTimeout(() => {
      autoTimer = null;
      if (!sync.state.running) void sync.run("both");
    }, s.autoSyncDelaySec * 1000);
  };
  ctx.active.onSave(scheduleAuto);

  ctx.settings.onChange(async () => {
    const prev = settings;
    settings = normalizeSettings(await readSettings());
    if (settings.wysiwyg !== prev.wysiwyg) {
      lastWysiwyg = settings.wysiwyg;
      void applyWysiwyg(settings.wysiwyg);
    }
    refreshStatus();
  });

  activeKit = { ctx, sync };
}

function deactivate() {
  activeKit = null;
}

module.exports = { activate, deactivate };

/* Test hook: only attached under Node, never inside the Morz webview. */
if (typeof process !== "undefined" && process.versions && process.versions.node) {
  module.exports.__internals = {
    extractBlocks, extractHeadings, scoreMatch, parseTrigger, buildInsert, linkName,
    normalizeSettings, compileExclude, isHiddenPath, hashBytes, bytesToB64, b64ToBytes,
    readHostWysiwyg, writeHostWysiwyg, SyncError, STRINGS, isTextPath,
  };
}
