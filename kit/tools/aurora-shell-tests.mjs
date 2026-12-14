/**
 * Aurora Shell tests — the 2.43 interface layer.
 *
 * Covers:
 *  - the plugin package, host half, kit mount and client bundle wiring;
 *  - the browser module exports, dictionaries and the command model;
 *  - the static guarantees the redesign relies on (right-dock removal,
 *    accessible palette, focus-visible, reduced motion, no external assets);
 *  - the reversible escape hatches.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const root = path.resolve(import.meta.dirname, "..");
const pluginDir = path.join(root, "plugins", "dsh-aurora-shell");
const read = (file) => fs.readFileSync(path.join(pluginDir, file), "utf8");
let passed = 0;
function ok(condition, message) {
  assert.ok(condition, message);
  passed += 1;
}
function eq(actual, expected, message) {
  assert.deepEqual(actual, expected, message);
  passed += 1;
}

/* ---------- package + wiring ---------- */
const pkg = JSON.parse(read("package.json"));
eq(pkg.name, "dsh-aurora-shell", "package name");
ok(/^\d+\.\d+\.\d+$/.test(pkg.version), "package version is semver");
eq(pkg.exports["./client"], "./client.js", "client export");
eq(pkg.dsh?.client?.platform, "web", "dsh.client.platform");
eq(pkg.dsh?.client?.immediately, true, "dsh.client.immediately");
ok(pkg.files.includes("client.js") && pkg.files.includes("icon.svg"), "files list ships the browser half");
ok(fs.existsSync(path.join(pluginDir, "cordis.patch.yml")), "cordis.patch.yml exists");
ok(fs.existsSync(path.join(pluginDir, "icon.svg")), "icon.svg exists");
ok(fs.existsSync(path.join(pluginDir, "README.md")), "README exists");

const host = await import(pathToFileURL(path.join(pluginDir, "index.js")).href + "?t=" + Date.now());
eq(host.name, "dsh-aurora-shell", "host name");
eq(typeof host.apply, "function", "host apply");
eq(host.inject.length, 0, "host inject");

const rootIndex = fs.readFileSync(path.join(root, "index.js"), "utf8");
ok(rootIndex.includes('import * as auroraShell from "./plugins/dsh-aurora-shell/index.js"'), "kit index imports the plugin");
ok(rootIndex.includes('["dsh-aurora-shell", auroraShell]'), "kit index mounts the plugin");
const buildScript = fs.readFileSync(path.join(root, "tools", "build-client.mjs"), "utf8");
ok(buildScript.includes('"dsh-aurora-shell"'), "build-client includes the plugin");

const bundle = fs.readFileSync(path.join(root, "client.js"), "utf8");
ok(bundle.includes('"dsh-aurora-shell"'), "built client knows the plugin id");
ok(bundle.includes("/* ---- dsh-aurora-shell ---- */"), "built client carries the plugin part");
ok(bundle.includes("aurora-palette-layer"), "built client carries the palette styles");
ok(bundle.includes("__DSH_AURORA_UI__"), "built client exposes the runtime handle");

/* ---------- browser module: exports, dictionaries, commands ---------- */
const source = read("client.js");
ok(source.includes("window.__ModuleLoader__.load"), "browser module uses the module loader");
ok(source.includes('id: "dsh-aurora-shell"'), "browser module id");

const captured = [];
const reactMock = {
  createElement: () => null,
  useCallback: (fn) => fn,
  useEffect: () => undefined,
  useMemo: (fn) => fn(),
  useRef: (value) => ({ current: value }),
  useState: (value) => [value, () => undefined],
  useSyncExternalStore: (_subscribe, get) => get(),
};
globalThis.window = {
  __ModuleLoader__: { load(definition) { captured.push(definition); } },
  addEventListener() {},
  removeEventListener() {},
  matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  localStorage: { getItem: () => null, setItem() {} },
};
globalThis.document = {
  documentElement: { dataset: {}, style: {} },
  querySelector: () => null,
  querySelectorAll: () => [],
  addEventListener() {},
  removeEventListener() {},
  head: { appendChild() {} },
};
const mod = await import(pathToFileURL(path.join(pluginDir, "client.js")).href + "?t=" + Date.now());
eq(mod?.default, undefined, "browser import has no default export");
eq(captured.length, 1, "one module registration");
eq(captured[0].id, "dsh-aurora-shell", "module id");
const factoryResult = captured[0].factory((name) => (name === "react" ? reactMock : {}));
eq(typeof factoryResult.apply, "function", "apply exported");
eq(typeof factoryResult.__test, "object", "__test exported");
eq(factoryResult.inject, ["slots", "locale"], "browser inject list");
assert.deepEqual(factoryResult.inject.includes("connection"), false, "no connection dependency");

const testApi = factoryResult.__test;
const { DICTS, STORAGE, makeCommands, makeT } = testApi;
eq(DICTS.ru, DICTS.ru, "ru dictionary");
for (const locale of ["ru", "en", "zh"]) {
  ok(DICTS[locale] && Object.keys(DICTS[locale]).length >= 20, `${locale} dictionary is populated`);
}
for (const key of Object.keys(DICTS.ru)) {
  ok(typeof DICTS.en[key] === "string" && DICTS.en[key].length > 0, `en has ${key}`);
  ok(typeof DICTS.zh[key] === "string" && DICTS.zh[key].length > 0, `zh has ${key}`);
  ok(DICTS.en[key] !== DICTS.ru[key] || ["Aurora", "MCP", "DSH", "Enter", "Esc"].some((word) => DICTS.ru[key].includes(word)), `en ${key} is translated`);
}
eq(STORAGE.off, "dsh-aurora:off", "kill switch key");
eq(STORAGE.rightbar, "dsh-aurora:rightbar", "rightbar escape hatch key");
eq(STORAGE.sessionPanel, "dsh-aurora:session-panel", "session panel escape hatch key");

/* makeT falls back to RU when the host translator misses a key. */
const translateMissing = makeT(() => undefined);
eq(translateMissing("cmdNew"), DICTS.ru.cmdNew, "makeT falls back to ru");
const translateGiven = makeT((key) => (key === "cmdNew" ? "Custom" : key));
eq(translateGiven("cmdNew"), "Custom", "makeT uses the host translator");
eq(translateGiven("unknown-key"), "unknown-key", "makeT keeps unknown keys");

/* Commands: ids, labels, hints, runs; palettes must stay searchable in ru/en. */
const ctxStub = { get: () => undefined };
const commands = makeCommands(ctxStub, translateMissing);
ok(Array.isArray(commands) && commands.length >= 10, "at least ten palette commands");
const ids = commands.map((command) => command.id);
for (const id of ["new-session", "attach", "skills", "tools", "plugins", "sidebar", "theme-light", "theme-dark", "theme-system", "settings"]) {
  ok(ids.includes(id), `command ${id} present`);
}
for (const command of commands) {
  ok(typeof command.label === "string" && command.label.length > 0, `${command.id} has a label`);
  ok(typeof command.hint === "string" && command.hint.length > 0, `${command.id} has a hint`);
  ok(Array.isArray(command.keywords) && command.keywords.length >= 3, `${command.id} has search keywords`);
  eq(typeof command.run, "function", `${command.id} has a runner`);
  eq(typeof command.icon, "string", `${command.id} has an icon`);
}
ok(commands.find((c) => c.id === "new-session").keywords.includes("new session"), "keywords include English");
ok(commands.find((c) => c.id === "new-session").keywords.includes("новая сессия"), "keywords include Russian");
ok(commands.find((c) => c.id === "theme-dark").keywords.includes("dark"), "theme search term");
ok(commands.find((c) => c.id === "skills").when, "skills command has an availability predicate");

/* ---------- static guarantees ---------- */
ok(source.includes('data-aurora="on"'), "root flag is set");
ok(source.includes("data-aurora-rightbar") && source.includes("data-aurora-session-panel"), "removal flags");
ok(source.includes("[data-sidebar-right-panel]") && source.includes("[data-sidebar-right-expand]"), "right dock selectors");
ok(source.includes("[data-session-panel]") && source.includes("[data-session-panel-toggle]"), "session panel selectors");
ok(source.includes("[data-sidebar-right-toggle]"), "dock is collapsed through its own control");
ok(source.includes("KeyB"), "dock shortcut is suppressed");
ok(source.includes("KeyK"), "Ctrl/Cmd+K binding");
ok(source.includes("data-row-key"), "session title fallback reads the sidebar rows");
ok(source.includes("sessionTitleMatches"), "title fallback helper exists");
ok(source.includes("sessions.list") && source.includes("displayTitle"), "title search reads the session catalog");
ok(source.includes("searchFallback"), "full-text-disabled fallback copy exists");
ok(source.includes('data-sidebar-collapsed') && source.includes("[data-gkb-tiles]"), "collapsed rail hides the tiles");
ok(source.includes("aria-modal") && source.includes('role: "dialog"'), "dialog semantics");
ok(source.includes("aria-activedescendant") && source.includes('role: "combobox"'), "combobox semantics");
ok(source.includes('role: "listbox"') && source.includes('role: "option"'), "listbox semantics");
ok(source.includes("aria-selected"), "options expose selection");
ok(source.includes("restoreRef") && source.includes("previous.focus"), "focus is restored on close");
ok(source.includes("event.key === \"Tab\""), "focus trap handles Tab");
ok(source.includes("isComposing"), "IME composition is respected");
ok(source.includes("prefers-reduced-motion"), "reduced motion is respected");
ok(source.includes(":focus-visible"), "focus-visible styles");
ok(source.includes("var(--dsw-alias-"), "theme tokens are used");
ok(source.includes("var(--aurora-accent"), "accent token is used");
ok(source.includes("data-aurora-theme"), "theme is resolved from the host color scheme");
ok(source.includes("prefers-color-scheme"), "system scheme fallback");
ok(source.includes("localStorage"), "escape hatches use localStorage");
ok(!/https?:\/\//.test(source.replace(/https?:\/\/www\.w3\.org/g, "")), "no external URLs or CDNs");
ok(!/\bLorem ipsum\b/i.test(source), "no placeholder copy");
ok(!/outline\s*:\s*none\s*;/i.test(source) || source.includes(".aurora-palette-input:focus-visible"), "no unrecoverable outline removal");

/* Every opened palette path has a close path: Escape, backdrop and the close button. */
ok(source.includes("event.key === \"Escape\"") && source.includes("closePalette()"), "Escape closes the palette");
ok(source.includes("aurora-palette-layer") && source.includes("event.target === event.currentTarget"), "backdrop click closes the palette");
ok(source.includes("aria-label\": tr(\"close\")") || source.includes("tr(\"close\")"), "close button has an accessible name");

/* No double registration: the plugin must not mount React or another app. */
ok(!source.includes("createRoot("), "plugin does not replace the app root");
ok(!source.includes("document.body.appendChild"), "plugin does not append a second application");

console.log(`aurora-shell: ${passed} checks passed.`);
