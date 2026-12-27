// Node test harness for Link & Sync Kit. Runs main.js against a fake Morz ctx:
// an in-memory vault, a GitHub-style Contents API, a WebDAV server and a
// minimal CodeMirror stand-in. Usage: node test/run-tests.mjs
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const require = createRequire(import.meta.url);
const plugin = require(join(root, "main.js"));
const I = plugin.__internals;

let passed = 0;
let failed = 0;
const failures = [];
const ok = (cond, name, detail) => {
  if (cond) passed++;
  else {
    failed++;
    failures.push(name + (detail ? ` — ${detail}` : ""));
    console.log("FAIL", name, detail ?? "");
  }
};
const eq = (a, b, name) => ok(Object.is(a, b), name, `expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b64 = (s) => Buffer.from(s, "utf8").toString("base64");

/* ---------- minimal DOM stand-in ---------- */
class FakeElement {
  constructor(tag) {
    this.tag = tag;
    this.children = [];
    this.attrs = {};
    this.style = {};
    this.listeners = {};
    this.textContent = "";
    this.className = "";
    this.parent = null;
  }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return this.attrs[k]; }
  append(...nodes) { for (const n of nodes) { n.parent = this; this.children.push(n); } }
  replaceChildren(...nodes) { this.children = []; this.append(...nodes); }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; }
  get textTree() { return this.textContent + this.children.map((c) => c.textTree).join(""); }
}
const nativePopup = { present: false };
globalThis.document = {
  head: new FakeElement("head"),
  body: new FakeElement("body"),
  createElement: (tag) => new FakeElement(tag),
};

/* ---------- minimal XML parser (WebDAV responses) ---------- */
class XNode {
  constructor(name) { this.localName = name; this.children = []; this.parent = null; this.text = ""; }
  get textContent() { return this.text + this.children.map((c) => c.textContent).join(""); }
  getElementsByTagName(name) {
    const out = [];
    const walk = (node) => { for (const c of node.children) { if (name === "*" || c.localName === name) out.push(c); walk(c); } };
    walk(this);
    return out;
  }
}
globalThis.DOMParser = class {
  parseFromString(xml) {
    const doc = new XNode("#document");
    let cur = doc;
    let last = 0;
    for (const m of xml.matchAll(/<([^>]+)>/g)) {
      cur.text += xml.slice(last, m.index);
      const raw = m[1];
      last = m.index + m[0].length;
      if (raw.startsWith("?") || raw.startsWith("!")) continue;
      if (raw.startsWith("/")) { if (cur.parent) cur = cur.parent; continue; }
      const node = new XNode(raw.replace(/\/$/, "").split(/\s/)[0].split(":").pop());
      node.parent = cur;
      cur.children.push(node);
      if (!raw.endsWith("/")) cur = node;
    }
    return doc;
  }
};

/* ---------- fake CodeMirror ---------- */
function fakeCm() {
  fakeCm.nodeName = fakeCm.nodeName || "Paragraph";
  const StateEffect = {
    define: () => {
      const type = { of: (value) => ({ type, value }), is: (e) => !!e && e.type === type };
      return type;
    },
  };
  return {
    StateEffect,
    StateField: { define: (spec) => ({ ...spec, __field: true }) },
    ViewPlugin: { fromClass: (cls) => ({ cls }) },
    keymap: { of: (keys) => ({ keys }) },
    Prec: { highest: (x) => x },
    showTooltip: { computeN: (deps, fn) => ({ deps, fn }) },
    syntaxTree: () => ({ resolveInner: () => ({ name: fakeCm.nodeName, parent: null }) }),
  };
}

function fakeView(doc, head, extras = {}) {
  const lines = [];
  let from = 0;
  for (const text of doc.split("\n")) {
    lines.push({ from, to: from + text.length, text, number: lines.length + 1 });
    from += text.length + 1;
  }
  const view = {
    composing: false,
    hasFocus: true,
    effects: [],
    dom: { ownerDocument: { querySelector: (sel) => (sel === ".cm-tooltip-autocomplete" && nativePopup.present ? {} : null), body: null } },
    state: {
      readOnly: false,
      doc: {
        length: doc.length,
        lineAt: (p) => lines.find((l) => p >= l.from && p <= l.to) || lines[lines.length - 1],
        sliceString: (a, b) => doc.slice(a, b),
      },
      selection: { main: { from: head, to: head, head, empty: true } },
      field: () => (view.effects.length ? view.effects[view.effects.length - 1].value : null),
    },
    dispatch: (tr) => { for (const e of tr.effects || []) view.effects.push(e); },
    coordsAtPos: () => ({ left: 100, bottom: 200 }),
    ...extras,
  };
  return view;
}

/* ---------- fake GitHub Contents API ---------- */
function fakeGitHub(opts = {}) {
  const repo = new Map(); // path -> { sha, content }
  const log = [];
  const shaOf = (content) => I.hashBytes(Buffer.from(content, "utf8")) + "g";
  const router = async (url, init = {}) => {
    const u = new URL(url);
    const method = init.method || "GET";
    log.push({ method, path: u.pathname, search: u.search });
    if (opts.token && (init.headers || {}).authorization !== `Bearer ${opts.token}`) return { status: 401, headers: {}, body: JSON.stringify({ message: "Bad credentials" }) };
    if (opts.failAll && method !== "GET") return { status: opts.failAll, headers: {}, body: JSON.stringify({ message: "Nope" }) };
    const m = /^\/repos\/([^/]+)\/([^/]+)(\/.*)?$/.exec(u.pathname);
    if (!m) return { status: 404, headers: {}, body: "{}" };
    const [, owner, name, rest = ""] = m;
    if (opts.missingRepo) return { status: 404, headers: {}, body: JSON.stringify({ message: "Not Found" }) };
    if (rest === "" || rest === "/") return { status: 200, headers: {}, body: JSON.stringify({ full_name: `${owner}/${name}` }) };
    if (rest.startsWith("/git/trees/")) {
      const tree = [...repo].map(([path, e]) => ({ path, type: "blob", sha: e.sha, size: Buffer.from(e.content, "base64").length }));
      return { status: 200, headers: {}, body: JSON.stringify({ tree, truncated: !!opts.truncated }) };
    }
    if (rest.startsWith("/git/blobs/")) {
      const sha = rest.slice("/git/blobs/".length);
      for (const [, e] of repo) if (e.sha === sha) return { status: 200, headers: {}, body: JSON.stringify({ content: e.content }) };
      return { status: 404, headers: {}, body: "{}" };
    }
    const contents = /^\/contents\/(.+)$/.exec(rest);
    if (contents) {
      const path = decodeURIComponent(contents[1]);
      const existing = repo.get(path);
      if (method === "GET") {
        if (!existing) return { status: 404, headers: {}, body: JSON.stringify({ message: "Not Found" }) };
        return { status: 200, headers: {}, body: JSON.stringify({ type: "file", encoding: "base64", content: existing.content.replace(/(.{60})/g, "$1\n"), sha: existing.sha, size: 0 }) };
      }
      const body = JSON.parse(init.body || "{}");
      if (method === "PUT") {
        if (existing && body.sha !== existing.sha) return { status: 409, headers: {}, body: JSON.stringify({ message: "sha wasn't supplied" }) };
        if (!existing && body.sha) return { status: 422, headers: {}, body: JSON.stringify({ message: "sha mismatch" }) };
        const entry = { sha: shaOf(body.content), content: body.content };
        repo.set(path, entry);
        return { status: existing ? 200 : 201, headers: {}, body: JSON.stringify({ content: { sha: entry.sha }, commit: { sha: "c" + entry.sha } }) };
      }
      if (method === "DELETE") {
        if (!existing || body.sha !== existing.sha) return { status: 404, headers: {}, body: JSON.stringify({ message: "Not Found" }) };
        repo.delete(path);
        return { status: 200, headers: {}, body: "{}" };
      }
    }
    return { status: 404, headers: {}, body: "{}" };
  };
  return { repo, router, log, shaOf };
}

/* ---------- fake WebDAV server ---------- */
function fakeWebdav(opts = {}) {
  const files = new Map(); // rel path -> { content, etag }
  const collections = new Set([""]);
  const log = [];
  const router = async (url, init = {}) => {
    const method = init.method || "GET";
    const u = new URL(url);
    const rel = decodeURIComponent(u.pathname).replace(/^\/dav\/?/, "").replace(/\/+$/, "");
    log.push({ method, rel, depth: (init.headers || {}).depth });
    if (opts.refuseMethods?.includes(method)) return { status: 405, headers: {}, body: "" };
    if ((init.headers || {}).authorization !== "Basic " + Buffer.from("me:pw").toString("base64")) return { status: 401, headers: {}, body: "" };
    if (method === "PROPFIND") {
      const base = (init.headers || {}).depth === "0" ? "" : "/dav/" + rel + (rel ? "/" : "/");
      const self = files.get(rel);
      const entries = [];
      if (self) entries.push(`<d:response><d:href>/dav/${rel}</d:href><d:propstat><d:prop><d:getetag>"${self.etag}"</d:getetag><d:getcontentlength>${Buffer.byteLength(self.content)}</d:getcontentlength></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`);
      if ((init.headers || {}).depth === "1") {
        const prefix = rel ? rel + "/" : "";
        for (const dir of collections) if (dir.startsWith(prefix) && dir !== rel && !dir.slice(prefix.length).includes("/")) {
          entries.push(`<d:response><d:href>/dav/${encodeURI(dir)}/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`);
        }
        for (const [p, e] of files) if (p.startsWith(prefix) && !p.slice(prefix.length).includes("/")) {
          entries.push(`<d:response><d:href>/dav/${encodeURI(p)}</d:href><d:propstat><d:prop><d:getetag>"${e.etag}"</d:getetag><d:getcontentlength>${Buffer.byteLength(e.content)}</d:getcontentlength></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`);
        }
      }
      if (!self && (init.headers || {}).depth === "0" && !collections.has(rel)) return { status: 404, headers: {}, body: "" };
      return { status: 207, headers: {}, body: `<?xml version="1.0"?><d:multistatus xmlns:d="DAV:">${entries.join("")}</d:multistatus>` };
    }
    if (method === "MKCOL") {
      if (collections.has(rel)) return { status: 405, headers: {}, body: "" };
      collections.add(rel);
      return { status: 201, headers: {}, body: "" };
    }
    if (method === "PUT") {
      const content = init.body;
      const etag = I.hashBytes(Buffer.from(content, "utf8"));
      files.set(rel, { content, etag });
      return { status: files.has(rel) ? 204 : 201, headers: {}, body: "" };
    }
    if (method === "GET") {
      const e = files.get(rel);
      if (!e) return { status: 404, headers: {}, body: "" };
      return { status: 200, headers: {}, body: "", bytes: new TextEncoder().encode(e.content) };
    }
    if (method === "DELETE") {
      files.delete(rel);
      return { status: 204, headers: {}, body: "" };
    }
    return { status: 405, headers: {}, body: "" };
  };
  return { files, collections, router, log };
}

/* ---------- fake Morz ctx ---------- */
function fakeCtx(overrides = {}) {
  const settings = { data: {}, schema: null, listeners: [] };
  const vault = { files: new Map(), events: {}, trashed: [] };
  const notices = [];
  const commands = new Map();
  const ctx = {
    i18n: { language: () => "zh", t: (key, pair) => (overrides.lang === "en" ? pair.en : pair.zh) },
    settings: {
      get: async () => ({ ...settings.data }),
      set: async (patch) => { Object.assign(settings.data, patch); for (const fn of settings.listeners) await fn(); },
      defineSchema: (fields) => { settings.schema = fields; },
      onChange: (fn) => { settings.listeners.push(fn); return () => {}; },
    },
    storage: {
      scope: () => {
        const mem = fakeCtx.store ||= new Map();
        return { get: async (k) => mem.get(k), set: async (k, v) => { mem.set(k, v); }, keys: async () => [...mem.keys()] };
      },
    },
    vault: {
      list: async () => [...vault.files.values()].filter((f) => f.text !== undefined).map(fileInfo),
      attachments: async () => [...vault.files.values()].filter((f) => f.bytes !== undefined).map((f) => ({ ...fileInfo(f), ext: "." + f.path.split(".").pop() })),
      read: async (p) => { const f = vault.files.get(p); if (!f || f.text === undefined) throw new Error("no such text " + p); return f.text; },
      write: async (p, text) => { vault.files.set(p, { path: p, text, mtime: 2000, size: text.length }); },
      create: async (p, text) => { vault.files.set(p, { path: p, text, mtime: 2000, size: text.length }); return fileInfo(vault.files.get(p)); },
      exists: async (p) => vault.files.has(p),
      stat: async (p) => { const f = vault.files.get(p); return f ? { mtime: f.mtime, size: f.text !== undefined ? f.text.length : f.bytes.length } : null; },
      mkdir: async () => {},
      remove: async (p) => { vault.files.delete(p); },
      trash: async (p) => { vault.trashed.push(p); vault.files.delete(p); },
      readBlob: async (p) => { const f = vault.files.get(p); return f && f.bytes ? new Blob([f.bytes]) : null; },
      writeBlob: async (p, blob) => { vault.files.set(p, { path: p, bytes: new Uint8Array(await blob.arrayBuffer()), mtime: 2000 }); },
      on: (event, fn) => { (vault.events[event] ||= []).push(fn); return () => {}; },
      resolveLink: async (ref) => { const hit = [...vault.files.values()].find((f) => f.path.replace(/\.md$/i, "") === ref.replace(/\.md$/i, "")); return hit ? hit.path : null; },
    },
    meta: { headings: async (p) => I.extractHeadings(await ctx.vault.read(p)), onChange: () => () => {} },
    active: {
      current: null,
      path() { return this.current; },
      text() { return this.current ? vault.files.get(this.current).text : ""; },
      headings() { return I.extractHeadings(this.text()); },
      replaceRange: async (from, to, insert) => { (ctx.active.edits ||= []).push({ from, to, insert }); },
      onSave: (fn) => { ctx.active.saveHook = fn; },
      isDirty: () => false,
      save: async () => ({ ok: true }),
    },
    editor: { cm: fakeCm(), registered: [], registerExtension(ext) { this.registered.push(ext); return () => {}; } },
    ui: {
      command: (spec) => { commands.set(spec.id, spec); },
      statusBar: (spec) => { ctx.ui.bar = spec; return { refresh() {} }; },
      panel: (spec) => { ctx.ui.panelSpec = spec; },
      notice: (msg, opts) => notices.push({ msg, kind: opts && opts.kind }),
      openPanel: () => {},
      confirm: async () => overrides.confirm ?? false,
      floatingHost: null,
    },
    timers: {
      debounce: (fn, ms) => { let id = null; const wrapped = () => { clearTimeout(id); id = setTimeout(fn, Math.min(ms, 15)); }; wrapped.cancel = () => clearTimeout(id); return wrapped; },
      setTimeout: (fn, ms) => setTimeout(fn, ms),
      clear: (id) => clearTimeout(id),
    },
    lifecycle: { signal: new AbortController().signal, onDispose: () => {} },
    onDispose: () => {},
    http: { request: async (url, init) => ({ status: 404, headers: {}, body: "{}" }) },
  };
  ctx.commands = commands;
  ctx.vaultHandle = vault;
  return { ctx, settings, vault, notices, commands };
}
function fileInfo(f) {
  const name = f.path.split("/").pop();
  const basename = name.replace(/\.[^.]+$/, "");
  return { path: f.path, name, basename, mtime: f.mtime || 0, size: f.text !== undefined ? f.text.length : f.bytes.length };
}
function addText(vault, path, text, mtime = 1000) { vault.files.set(path, { path, text, mtime }); }
function addBinary(vault, path, bytes, mtime = 1000) { vault.files.set(path, { path, bytes, mtime }); }

async function enableSync(ctx, patch = {}) {
  await ctx.settings.set({ syncEnabled: true, repoOwner: "me", repoName: "notes", token: "test-token", ...patch });
}

/* ================================================================== *
 * A. manifest
 * ================================================================== */
{
  const manifest = JSON.parse(readFileSync(join(root, "manifest.json"), "utf8"));
  eq(manifest.sdk, 1, "manifest.sdk is 1");
  ok(/^[a-z0-9-]+$/.test(manifest.id), "manifest.id charset");
  ok(manifest.nameI18n && manifest.nameI18n.zh && manifest.descriptionI18n && manifest.descriptionI18n.zh, "manifest has zh name + description");
  ok(["editing", "navigation", "data", "files", "visualization", "ai", "appearance", "integration", "fun", "other"].includes(manifest.category), "manifest.category valid");
  const allowed = ["vault:read", "vault:write", "workspace", "editor:insert", "editor:highlight", "editor:direct", "editor:word-segmenter", "views", "settings", "http", "tools", "ai"];
  ok(manifest.permissions.every((p) => allowed.includes(p)), "manifest.permissions valid", manifest.permissions.join(","));
  ok(manifest.permissions.includes("http") && Array.isArray(manifest.network), "http permission paired with network list");
  ok(/^\d+\.\d+\.\d+$/.test(manifest.version), "manifest.version semver");
}

/* ================================================================== *
 * B. pure helpers
 * ================================================================== */
{
  const blocks = I.extractBlocks("# Title\n\npara one ^blk1\n\n- [ ] task ^t2\n\n```js\nx ^incode\n```\nstandalone\n^sa\n```\ncode ^no\n");
  eq(blocks.map((b) => b.id).join(","), "blk1,t2,sa", "extractBlocks finds anchors and skips code fences");
  eq(blocks[0].text, "para one", "extractBlocks preview strips the id");
  eq(blocks[2].text, "standalone", "standalone anchor borrows the previous line");
  const heads = I.extractHeadings("# A\n## B ##\n```\n# not\n```\n### C\n");
  eq(heads.map((h) => h.level + h.text).join(","), "1A,2B,3C", "extractHeadings");
  eq(I.scoreMatch("Section A", "sec"), 4, "scoreMatch prefix");
  eq(I.scoreMatch("Section A", "tion"), 3, "scoreMatch substring");
  eq(I.scoreMatch("layout gallery", "lay gal"), 2, "scoreMatch subsequence");
  eq(I.scoreMatch("layout gallery", "zzz"), 0, "scoreMatch miss");
  eq(I.scoreMatch("anything", ""), 1, "scoreMatch empty query");
  const t1 = I.parseTrigger("see ![[Untitled#Sec", 0);
  ok(t1 && t1.kind === "heading" && t1.embed && t1.target === "Untitled" && t1.query === "Sec" && t1.replaceFrom === 16, "parseTrigger heading", JSON.stringify(t1));
  const t2 = I.parseTrigger("[[Untitled^bl", 0);
  ok(t2 && t2.kind === "block" && t2.shorthand && t2.replaceFrom === 10, "parseTrigger shorthand block (replaceFrom = the ^)", JSON.stringify(t2));
  const t3 = I.parseTrigger("[[Untitled#^", 0);
  ok(t3 && t3.kind === "block" && !t3.shorthand && t3.target === "Untitled" && t3.query === "" && t3.replaceFrom === 12, "parseTrigger #^ block (replaceFrom = after ^)", JSON.stringify(t3));
  const t4 = I.parseTrigger("[[lay gal", 0);
  ok(t4 && t4.kind === "file" && t4.query === "lay gal", "parseTrigger file");
  eq(I.parseTrigger("[[a|alias", 0), null, "parseTrigger ignores alias position");
  eq(I.parseTrigger("[[a]] tail [[", 0).kind, "file", "parseTrigger after a closed link");
  eq(I.buildInsert(t1, "]]", { label: "Section A" }).insert, "Section A]]", "buildInsert heading");
  eq(I.buildInsert(t2, "]]", { id: "blk1" }).insert, "#^blk1]]", "buildInsert shorthand → canonical");
  eq(JSON.stringify(I.buildInsert(t3, "", { id: "blk1" })), JSON.stringify({ insert: "blk1]]", end: 0 }), "buildInsert #^ without closing");
  eq(I.buildInsert(t4, "", { insert: "Layout Gallery" }).insert, "Layout Gallery]]", "buildInsert file");
  const files = [{ path: "a/Note.md", basename: "Note", kind: "note" }, { path: "b/Note.md", basename: "Note", kind: "note" }, { path: "img.png", basename: "img", kind: "attachment" }];
  eq(I.linkName(files[0], files), "a/Note", "linkName ambiguous → path");
  eq(I.linkName(files[2], files), "img.png", "linkName attachment keeps extension");
  eq(I.linkName({ path: "x/Solo.md", basename: "Solo", kind: "note" }, files).replace(/^.*\//, ""), "Solo", "linkName unique → basename");
  const rules = I.compileExclude("Morz Guides\n*.tmp\n# comment\ndrafts/old");
  eq(rules.length, 3, "compileExclude: comment lines skipped");
  ok(rules[0].test("Morz Guides/手册/x.md") && rules[1].test("a/b.tmp") && rules[2].test("drafts/old/x.md") && !rules[0].test("Morz.md") && !rules[2].test("drafts/new/x.md"), "compileExclude");
  ok(I.isHiddenPath(".git/x") && I.isHiddenPath("a/.b/c") && !I.isHiddenPath("a/b/c"), "isHiddenPath");
  eq(I.hashBytes(new Uint8Array([1, 2, 3])), I.hashBytes(new Uint8Array([1, 2, 3])), "hashBytes stable");
  ok(I.hashBytes(new Uint8Array([1, 2, 3])) !== I.hashBytes(new Uint8Array([1, 2, 4])), "hashBytes sensitive");
  const bytes = new TextEncoder().encode("中文 ✓ text");
  eq(new TextDecoder().decode(I.b64ToBytes(I.bytesToB64(bytes))), "中文 ✓ text", "base64 round trip");
  const ns = I.normalizeSettings({ provider: "nope", direction: "upload", maxFileSizeKB: "abc", completionEnabled: "yes" });
  eq(ns.provider, "github", "normalizeSettings falls back on bad enum");
  eq(ns.direction, "upload", "normalizeSettings keeps valid enum");
  eq(ns.maxFileSizeKB, 512, "normalizeSettings number default");
  eq(ns.completionEnabled, false, "normalizeSettings boolean strict");
}

/* ================================================================== *
 * C. activation
 * ================================================================== */
{
  const { ctx, settings, commands } = fakeCtx();
  await plugin.activate(ctx);
  ok(commands.has("toggle-wysiwyg") && commands.has("sync-now") && commands.has("open-panel") && commands.has("sync-test"), "commands registered");
  eq(commands.size, 8, "eight commands");
  ok(settings.schema && settings.schema.length >= 20, "settings schema defined", String(settings.schema && settings.schema.length));
  const keys = new Set(settings.schema.map((f) => f.key));
  for (const key of Object.keys(I.normalizeSettings({}))) ok(keys.has(key), `schema covers ${key}`);
  ok(settings.schema.every((f) => f.label && f.type), "every schema field has label + type");
  ok(settings.schema.every((f) => !f.options || f.options.every((o) => o[1])), "select/radio options labelled");
  ok(ctx.editor.registered.length === 1, "completion extension registered");
  const english = fakeCtx({ lang: "en" });
  await plugin.activate(english.ctx);
  ok(english.settings.schema.every((f) => /[A-Za-z]/.test(f.label)), "English labels under the en locale");
}

/* ================================================================== *
 * D. completion runtime through the fake editor
 * ================================================================== */
{
  const { ctx, vault } = fakeCtx();
  addText(vault, "Untitled.md", "# Title\n\n## Section A\n\npara ^blk1\n\n[[Note#");
  addText(vault, "Note.md", "# Alpha\n\n## Beta\n\n### Gamma\n\nbody ^beta\n");
  addText(vault, "Layout Gallery.md", "# x");
  ctx.active.current = "Untitled.md";
  await plugin.activate(ctx);
  const [, pluginSpec, keyExt] = ctx.editor.registered[0];
  const run = async (doc, head, wait = 40) => {
    const view = fakeView(doc, head);
    const inst = new pluginSpec.cls(view);
    inst.update({ view, docChanged: true, selectionSet: true, focusChanged: true });
    await sleep(wait);
    return view;
  };
  const lastTip = (view) => (view.effects.length ? view.effects[view.effects.length - 1].value : null);
  const labels = (view) => { const tip = lastTip(view); return tip ? tip.create(view).dom.children[0].children.map((c) => c.children[1].textContent) : []; };
  const press = (key, view) => keyExt.keys.find((k) => k.key === key).run(view);

  // heading list after `[[Note#` — the gap this plugin fills
  let view = await run("[[Note#", 7);
  ok(lastTip(view) && lastTip(view).pos === 7, "heading: tooltip dispatched at the cursor");
  eq(labels(view).join("|"), "Alpha|Beta|Gamma", "heading: lists the note's headings");
  eq(press("ArrowDown", view), true, "ArrowDown handled");
  eq(press("Enter", view), true, "Enter handled");
  eq(JSON.stringify(ctx.active.edits.pop()), JSON.stringify({ from: 7, to: 7, insert: "Beta]]" }), "heading: Enter inserts heading + ]]");
  ok(lastTip(view) === null, "heading: tooltip cleared after accept");

  // the closing brackets the editor auto-inserts are consumed, not duplicated
  view = await run("[[Note#]]", 7);
  press("Enter", view);
  eq(JSON.stringify(ctx.active.edits.pop()), JSON.stringify({ from: 7, to: 9, insert: "Alpha]]" }), "heading: existing ]] replaced");

  // filter by query
  view = await run("[[Note#zz", 9);
  ok(lastTip(view) === null, "heading: no match → no popup");

  // current document headings with `[[#`
  view = await run("[[#", 3);
  eq(labels(view).join("|"), "Section A|Title", "heading: `[[#` lists the current document");
  press("Escape", view);
  ok(lastTip(view) === null, "Escape closes the popup");

  // yields when Morz's own popup is open
  nativePopup.present = true;
  view = await run("[[Note#", 7);
  ok(lastTip(view) === null, "heading: yields to the native popup");
  nativePopup.present = false;

  // fallbacks: files, shorthand blocks, #^ blocks
  view = await run("[[lay gal", 10);
  ok(labels(view).join("|") === "Layout Gallery", "file fallback: fuzzy file match", labels(view).join("|"));
  press("Enter", view);
  eq(ctx.active.edits.pop().insert, "Layout Gallery]]", "file fallback: inserts the note name");
  view = await run("[[Note^be", 9);
  eq(labels(view).join("|"), "body", "block fallback: shorthand lists blocks");
  press("Tab", view);
  eq(JSON.stringify(ctx.active.edits.pop()), JSON.stringify({ from: 6, to: 9, insert: "#^beta]]" }), "block fallback: shorthand becomes canonical");
  view = await run("[[Note#^", 8);
  eq(labels(view).join("|"), "body", "block fallback: `#^` lists blocks");
  press("Enter", view);
  eq(JSON.stringify(ctx.active.edits.pop()), JSON.stringify({ from: 8, to: 8, insert: "beta]]" }), "block fallback: `#^` inserts the id");

  // alias position and code are ignored
  view = await run("[[Note|Alp", 10);
  ok(lastTip(view) === null, "alias position → no popup");
  fakeCm.nodeName = "InlineCode";
  view = await run("[[Note#", 7);
  ok(lastTip(view) === null, "no popup inside code");
  fakeCm.nodeName = "Paragraph";

  // disabled by setting
  await ctx.settings.set({ completionEnabled: false });
  view = await run("[[Note#", 7);
  ok(lastTip(view) === null, "completion can be switched off");
  await ctx.settings.set({ completionEnabled: true });

  // name-matching fallback when resolveLink cannot help
  ctx.vault.resolveLink = async () => null;
  view = await run("[[Note#", 7);
  eq(labels(view).join("|"), "Alpha|Beta|Gamma", "target resolved by name when resolveLink fails");
}

/* ================================================================== *
 * E. sync engine — GitHub Contents API
 * ================================================================== */
{
  const { ctx, settings, vault, notices } = fakeCtx();
  const gh = fakeGitHub({ token: "test-token" });
  ctx.http.request = gh.router;
  addText(vault, "a/One.md", "# One\n", 1000);
  addText(vault, "Two.md", "two", 1000);
  addText(vault, ".hidden/Secret.md", "x", 1000);
  addText(vault, "Morz Guides/手册/x.md", "guide", 1000);
  await plugin.activate(ctx);
  await enableSync(ctx);

  // 1. first sync uploads everything local
  let report = await ctx.commands.get("sync-now").run();
  eq(report && report.uploaded.length, 2, "first sync uploads the notes");
  eq([...gh.repo.keys()].sort().join(","), "Two.md,a/One.md", "hidden + excluded folders stay local");
  eq(new TextDecoder().decode(I.b64ToBytes(gh.repo.get("a/One.md").content)), "# One\n", "uploaded content intact");
  ok(notices.at(-1).msg.includes("上传 2"), "notice summarises the run", notices.at(-1).msg);

  // 2. nothing to do
  report = await ctx.commands.get("sync-now").run();
  ok(report && report.uploaded.length === 0 && notices.at(-1).msg.includes("一致"), "second sync is a no-op", notices.at(-1).msg);

  // 3. local edit → upload
  vault.files.get("Two.md").text = "two v2";
  vault.files.get("Two.md").mtime = 2000;
  report = await ctx.commands.get("sync-now").run();
  eq(report.uploaded.join(","), "Two.md", "local change is uploaded");
  eq(gh.log.filter((l) => l.method === "PUT").at(-1).path, "/repos/me/notes/contents/Two.md", "PUT goes to the contents path");

  // 4. remote edit → download
  gh.repo.set("Two.md", { sha: "remote2", content: b64("two v3") });
  report = await ctx.commands.get("sync-now").run();
  eq(report.downloaded.join(","), "Two.md", "remote change is downloaded");
  eq(vault.files.get("Two.md").text, "two v3", "downloaded content written");

  // 5. remote-only file → download; local-only → upload
  gh.repo.set("New.md", { sha: "n1", content: b64("from remote") });
  addText(vault, "Local.md", "from local", 3000);
  report = await ctx.commands.get("sync-now").run();
  eq(report.downloaded.join(","), "New.md", "remote-only file downloaded");
  eq(report.uploaded.join(","), "Local.md", "local-only file uploaded");
  eq(vault.files.get("New.md").text, "from remote", "remote-only content written");

  // 6. direction guards
  vault.files.get("Local.md").text = "local v2";
  vault.files.get("Local.md").mtime = 4000;
  gh.repo.set("Two.md", { sha: "remote3", content: b64("two v4") });
  report = await ctx.commands.get("sync-upload").run();
  eq(report.uploaded.join(","), "Local.md", "upload-only pushes the local change");
  ok(report.skipped.some((s) => s.path === "Two.md"), "upload-only skips the remote change", JSON.stringify(report.skipped));
  report = await ctx.commands.get("sync-download").run();
  eq(report.downloaded.join(","), "Two.md", "download-only pulls the remote change");

  // 7. conflicts
  const shaBefore = gh.shaOf(b64("two v4"));
  vault.files.get("Two.md").text = "mine";
  vault.files.get("Two.md").mtime = 5000;
  gh.repo.set("Two.md", { sha: "theirs1", content: b64("theirs") });
  report = await ctx.commands.get("sync-now").run();
  eq(report.conflicts.join(","), "Two.md", "both changed → conflict reported");
  eq(vault.files.get("Two.md").text, "mine", "conflict policy skip keeps local");
  await ctx.settings.set({ onConflict: "local" });
  report = await ctx.commands.get("sync-now").run();
  eq(report.uploaded.join(","), "Two.md", "conflict policy local uploads");
  eq(new TextDecoder().decode(I.b64ToBytes(gh.repo.get("Two.md").content)), "mine", "local version wins remotely");
  vault.files.get("Two.md").text = "mine2";
  vault.files.get("Two.md").mtime = 6000;
  gh.repo.set("Two.md", { sha: "theirs2", content: b64("theirs2") });
  await ctx.settings.set({ onConflict: "remote" });
  report = await ctx.commands.get("sync-now").run();
  eq(vault.files.get("Two.md").text, "theirs2", "conflict policy remote downloads");
  await ctx.settings.set({ onConflict: "skip" });
  void shaBefore;

  // 8. deletions
  vault.files.delete("Local.md");
  report = await ctx.commands.get("sync-now").run();
  eq(report.localDeleted.join(","), "Local.md", "local deletion kept remotely by default");
  ok(gh.repo.has("Local.md"), "remote copy untouched");
  gh.repo.delete("a/One.md");
  report = await ctx.commands.get("sync-now").run();
  eq(report.remoteDeleted.join(","), "a/One.md", "remote deletion kept locally by default");
  ok(vault.files.has("a/One.md"), "local copy untouched");
  await ctx.settings.set({ mirrorDeletes: true });
  report = await ctx.commands.get("sync-now").run();
  eq(report.deletedRemote.join(","), "Local.md", "mirrorDeletes removes the remote copy");
  eq(report.deletedLocal.join(","), "a/One.md", "mirrorDeletes trashes the local copy");
  ok(!gh.repo.has("Local.md") && !vault.files.has("a/One.md") && vault.trashed.includes("a/One.md"), "deletions applied");
  await ctx.settings.set({ mirrorDeletes: false });

  // 9. first-seen pair with identical content is adopted, differing content conflicts
  addText(vault, "Same.md", "identical", 7000);
  gh.repo.set("Same.md", { sha: "same1", content: b64("identical") });
  report = await ctx.commands.get("sync-now").run();
  eq(report.uploaded.length + report.downloaded.length + report.conflicts.length, 0, "identical pair adopted silently");
  addText(vault, "Diff.md", "local diff", 7000);
  gh.repo.set("Diff.md", { sha: "diff1", content: b64("remote diff") });
  report = await ctx.commands.get("sync-now").run();
  eq(report.conflicts.join(","), "Diff.md", "differing first-seen pair conflicts");

  // 10. attachments, size cap, exclude patterns
  await ctx.settings.set({ syncAttachments: true, maxFileSizeKB: 16 });
  addBinary(vault, "img/pic.png", new Uint8Array(50), 1000);
  addBinary(vault, "img/big.jpg", new Uint8Array(20000), 1000);
  addBinary(vault, "img/skip.exe", new Uint8Array(10), 1000);
  report = await ctx.commands.get("sync-now").run();
  ok(report.uploaded.includes("img/pic.png"), "small attachment uploaded", JSON.stringify(report.uploaded));
  ok(report.skipped.some((s) => s.path === "img/big.jpg" && s.reason.includes("上限")), "oversized attachment skipped", JSON.stringify(report.skipped));
  ok(!gh.repo.has("img/skip.exe"), "non-attachment types ignored");
  await ctx.settings.set({ syncAttachments: false, maxFileSizeKB: 512 });
  await ctx.settings.set({ exclude: "Morz Guides\nSub/" });
  addText(vault, "Sub/x.md", "x", 1000);
  report = await ctx.commands.get("sync-now").run();
  ok(!gh.repo.has("Sub/x.md"), "exclude pattern honoured");

  // 10b. a kept deletion is remembered: no re-upload, no repeat report, later edit = conflict
  addText(vault, "Keep.md", "keep", 8000);
  addText(vault, "Keep2.md", "keep2", 8000);
  await ctx.commands.get("sync-now").run();
  gh.repo.delete("Keep.md");
  vault.files.delete("Keep2.md");
  report = await ctx.commands.get("sync-now").run();
  eq(report.remoteDeleted.join(","), "Keep.md", "remote deletion reported once");
  eq(report.localDeleted.join(","), "Keep2.md", "local deletion reported once");
  report = await ctx.commands.get("sync-now").run();
  ok(report.uploaded.length === 0 && report.remoteDeleted.length === 0 && report.localDeleted.length === 0 && gh.repo.has("Keep2.md") && !gh.repo.has("Keep.md"), "kept deletions are not resurrected or re-reported", JSON.stringify(report));
  vault.files.get("Keep.md").text = "keep edited";
  vault.files.get("Keep.md").mtime = 9000;
  report = await ctx.commands.get("sync-now").run();
  ok(report.conflicts.includes("Keep.md"), "editing a remotely deleted note is a conflict", JSON.stringify(report.conflicts));
  eq(vault.files.get("Keep.md").text, "keep edited", "conflict leaves the local edit alone");
  await ctx.settings.set({ onConflict: "local" });
  report = await ctx.commands.get("sync-now").run();
  eq(report.uploaded.join(","), "Keep.md", "policy local re-uploads the edited note");
  await ctx.settings.set({ onConflict: "skip" });

  // 11. remote folder prefix
  const scoped = fakeCtx();
  scoped.ctx.http.request = gh.router;
  addText(scoped.vault, "R.md", "in folder", 1000);
  await plugin.activate(scoped.ctx);
  await enableSync(scoped.ctx, { remoteDir: "vault/main" });
  report = await scoped.ctx.commands.get("sync-now").run();
  eq(report.uploaded.join(","), "R.md", "remote folder: upload");
  ok(gh.repo.has("vault/main/R.md") && !gh.repo.has("R.md"), "remote folder: file lands under the folder");
  scoped.vault.files.delete("R.md");
  fakeCtx.store = new Map();
  await plugin.activate(scoped.ctx);
  await enableSync(scoped.ctx, { remoteDir: "vault/main" });
  report = await scoped.ctx.commands.get("sync-now").run();
  eq(report.downloaded.join(","), "R.md", "remote folder: download back");
  ok(!report.downloaded.includes("Two.md"), "remote folder: files outside are ignored");

  // 12. failures
  const bad = fakeCtx();
  const gh401 = fakeGitHub({ token: "other" });
  bad.ctx.http.request = gh401.router;
  addText(bad.vault, "A.md", "a", 1000);
  await plugin.activate(bad.ctx);
  await enableSync(bad.ctx);
  report = await bad.ctx.commands.get("sync-now").run();
  eq(report, null, "auth failure aborts the run");
  ok(bad.notices.at(-1).kind === "error" && bad.notices.at(-1).msg.includes("认证失败"), "auth failure reported", bad.notices.at(-1).msg);
  const ghDown = fakeCtx();
  ghDown.ctx.http.request = async () => { throw new Error("ECONNRESET"); };
  addText(ghDown.vault, "A.md", "a", 1000);
  await plugin.activate(ghDown.ctx);
  await enableSync(ghDown.ctx);
  report = await ghDown.ctx.commands.get("sync-now").run();
  eq(report, null, "network failure aborts the run");
  ok(ghDown.notices.at(-1).msg.includes("网络错误"), "network failure reported", ghDown.notices.at(-1).msg);
  const notConfigured = fakeCtx();
  await plugin.activate(notConfigured.ctx);
  await notConfigured.ctx.settings.set({ syncEnabled: true });
  report = await notConfigured.ctx.commands.get("sync-now").run();
  eq(report, null, "missing settings refuse to run");
  ok(notConfigured.notices.at(-1).msg.includes("请先填写"), "missing settings listed", notConfigured.notices.at(-1).msg);
  const off = fakeCtx();
  await plugin.activate(off.ctx);
  report = await off.ctx.commands.get("sync-now").run();
  eq(report, null, "sync disabled refuses to run");
  ok(off.notices.at(-1).msg.includes("未启用"), "disabled notice");
  await off.ctx.settings.set({ syncEnabled: false });
  eq(off.commands.get("sync-now").enabled(), false, "command hidden while disabled");
}

/* ================================================================== *
 * F. sync engine — WebDAV
 * ================================================================== */
{
  const { ctx, settings, vault, notices } = fakeCtx();
  const dav = fakeWebdav();
  ctx.http.request = dav.router;
  addText(vault, "Dav/One.md", "dav one", 1000);
  addText(vault, "Two.md", "two", 1000);
  await plugin.activate(ctx);
  await ctx.settings.set({ syncEnabled: true, provider: "webdav", webdavUrl: "https://dav.example.com/dav/", webdavUser: "me", webdavPass: "pw", remoteDir: "vault" });
  let report = await ctx.commands.get("sync-now").run();
  eq(report.uploaded.length, 2, "webdav: text files uploaded", JSON.stringify(report));
  eq([...dav.files.keys()].sort().join(","), "vault/Dav/One.md,vault/Two.md", "webdav: nested folder created with MKCOL");
  ok(dav.log.some((l) => l.method === "MKCOL" && l.rel === "vault/Dav"), "webdav: MKCOL for the parent folder", JSON.stringify(dav.log));
  report = await ctx.commands.get("sync-now").run();
  ok(report && report.uploaded.length === 0 && report.downloaded.length === 0 && report.remoteDeleted.length === 0 && report.localDeleted.length === 0, "webdav: second run is a no-op", JSON.stringify(report) + JSON.stringify(notices.at(-1)) + JSON.stringify(dav.log));
  dav.files.set("vault/Three.md", { content: "three", etag: "e3" });
  report = await ctx.commands.get("sync-now").run();
  eq(report.downloaded.join(","), "Three.md", "webdav: remote file downloaded");
  eq(vault.files.get("Three.md").text, "three", "webdav: downloaded content");
  addBinary(vault, "pic.png", new Uint8Array(4), 1000);
  await ctx.settings.set({ syncAttachments: true });
  report = await ctx.commands.get("sync-now").run();
  ok(report.skipped.some((s) => s.path === "pic.png" && s.reason.includes("WebDAV")), "webdav: binary skipped as text-only");
  const refused = fakeCtx();
  const dav405 = fakeWebdav({ refuseMethods: ["PROPFIND"] });
  refused.ctx.http.request = dav405.router;
  await plugin.activate(refused.ctx);
  await refused.ctx.settings.set({ syncEnabled: true, provider: "webdav", webdavUrl: "https://dav.example.com/dav/", webdavUser: "me", webdavPass: "pw" });
  const okConn = await refused.ctx.commands.get("sync-test").run();
  eq(okConn, false, "webdav: refused method fails the connection test");
  ok(refused.notices.at(-1).msg.includes("PROPFIND") && refused.notices.at(-1).kind === "error", "webdav: refused method explained", refused.notices.at(-1).msg);
  ok(notices.length > 0, "webdav notices emitted");
}

/* ================================================================== *
 * G. pure WYSIWYG switch
 * ================================================================== */
{
  const store = new Map();
  const fakeWindow = {
    localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) },
  };
  eq(I.readHostWysiwyg(fakeWindow), false, "wysiwyg: default off");
  store.set("morz.experimental", JSON.stringify({ wysiwyg: true }));
  eq(I.readHostWysiwyg(fakeWindow), true, "wysiwyg: reads localStorage");
  eq(I.writeHostWysiwyg(false, fakeWindow), true, "wysiwyg: write via localStorage");
  eq(JSON.parse(store.get("morz.experimental")).wysiwyg, false, "wysiwyg: flag flipped");
  let called = null;
  eq(I.writeHostWysiwyg(true, { __MORZ_EXPERIMENTAL_SET__: (flags) => { called = flags; } }), true, "wysiwyg: write via host setter");
  eq(called && called.wysiwyg, true, "wysiwyg: setter receives the flag");
  eq(I.writeHostWysiwyg(true, {}), false, "wysiwyg: no host support reports failure");
}

/* ================================================================== *
 * H. bilingual strings
 * ================================================================== */
{
  const missing = Object.entries(I.STRINGS).filter(([, pair]) => !pair[0] || !pair[1] || !/[A-Za-z]/.test(pair[0]));
  eq(missing.length, 0, "every string has English and Chinese", missing.map(([k]) => k).join(","));
  const zhOnly = Object.entries(I.STRINGS).filter(([, pair]) => !/[\u4e00-\u9fff]/.test(pair[1]) && !/^(GitHub|WebDAV)/.test(pair[1]));
  eq(zhOnly.length, 0, "every zh string contains Chinese", zhOnly.map(([k]) => k).join(","));
}

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) {
  console.log(failures.map((f) => " - " + f).join("\n"));
  process.exit(1);
}
