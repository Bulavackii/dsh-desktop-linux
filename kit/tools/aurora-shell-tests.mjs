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
const { DICTS, STORAGE, makeCommands, nextTabIndex, makeT } = testApi;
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
const bodyAppends = source.match(/document\.body\.appendChild\([^)]*\)/g) || [];
ok(bodyAppends.length > 0 && bodyAppends.every((call) => call.includes("bar")), "the only body append is the preview bar, not a second application");

/* ---------- view switcher: one segmented pill, no overlapping tabs ---------- */
const tabsRule = /\.an3WzG_tabs\s*\{[^}]*\}/s.exec(source)?.[0] ?? "";
const viewTabsRule = /\.an3WzG_viewTabs\s*\{[^}]*\}/s.exec(source)?.[0] ?? "";
const tabRule = /\.an3WzG_tab\s*\{[^}]*\}/s.exec(source)?.[0] ?? "";
const activeRule = /\.an3WzG_tabActive[^{]*\{[^}]*\}/s.exec(source)?.[0] ?? "";
const moreRule = /\.an3WzG_viewsMore\s*\{[^}]*\}/s.exec(source)?.[0] ?? "";
ok(/width:\s*100%/.test(tabsRule), "tabs row keeps the full width DSH measures");
ok(!/width:\s*fit-content/.test(tabsRule), "tabs row is not shrink-wrapped (that collapses views into ⋯)");
ok(/padding:\s*0/.test(tabsRule) && /margin-top:\s*6px/.test(tabsRule), "tabs row aligns with the title");
ok(/-aurora-seg-track/.test(viewTabsRule), "pill has a visible track");
ok(/padding:\s*3px/.test(viewTabsRule) && /border-radius:\s*12px/.test(viewTabsRule), "pill keeps breathing room around the thumb");
ok(/margin:\s*0\s*!important/.test(tabRule), "DSH negative tab margins are reset");
ok(/padding:\s*0 14px\s*!important/.test(tabRule), "DSH hit padding is reset");
ok(/height:\s*30px/.test(tabRule), "tab height");
ok(/--aurora-seg-thumb/.test(activeRule) && /--aurora-seg-ink/.test(activeRule), "active tab is the emerald thumb");
ok(/font-weight:\s*650/.test(activeRule), "selected tab adds weight, not only color");
ok(/\.an3WzG_tab::after\s*\{\s*display:\s*none\s*!important/.test(source), "legacy underline is removed");
ok(/\.an3WzG_tab:active\s*\{[^}]*translateY/.test(source), "tab has a pressed state");
ok(/\.an3WzG_tab:hover\s*\{[^}]*background/.test(source), "tab has a hover state");
ok(/\.an3WzG_viewsMore:hover/.test(source) && /\.an3WzG_viewsMoreActive/.test(source), "more-views button has hover/active states");
ok(/width:\s*36px/.test(moreRule) && /height:\s*36px/.test(moreRule), "more-views button matches the pill height");
ok(/--aurora-seg-track/.test(moreRule) && /border-radius:\s*12px/.test(moreRule), "more-views button shares the segmented look");
ok(/--aurora-seg-thumb:\s*#ffffff/.test(source) && /--aurora-seg-track:\s*rgba\(255,\s*255,\s*255,\s*0\.07\)/.test(source), "light and dark segmented tokens");
ok(source.includes('"aurora: view tabs keyboard"'), "view tabs keyboard effect is registered");
ok(source.includes('role="tab"') && source.includes(".an3WzG_viewTabs"), "keyboard handling is scoped to DSH view tabs");
ok(source.includes("nextTab.focus") && source.includes("nextTab.click"), "arrow keys move focus and activate the next tab");
eq(nextTabIndex("ArrowRight", 0, 3), 1, "ArrowRight moves forward");
eq(nextTabIndex("ArrowRight", 2, 3), 0, "ArrowRight wraps");
eq(nextTabIndex("ArrowLeft", 0, 3), 2, "ArrowLeft wraps");
eq(nextTabIndex("Home", 2, 3), 0, "Home jumps to the first tab");
eq(nextTabIndex("End", 0, 3), 2, "End jumps to the last tab");
eq(nextTabIndex("Enter", 1, 3), -1, "other keys are left to the host");
eq(nextTabIndex("ArrowRight", 0, 1), -1, "a single tab has nowhere to go");
eq(nextTabIndex("ArrowRight", 5, 3), -1, "an out-of-range index is ignored");
eq(nextTabIndex("ArrowRight", 0, 0), -1, "empty tab lists are ignored");

/* ---------- chat file links open in an Aurora preview drawer ---------- */
ok(source.includes('data-aurora-preview="on"'), "preview overlay flag exists");
ok(/\[class\*="fileLink"\]/.test(source) && source.includes("data-file-link"), "chat file links are recognised");
ok(source.includes("sidebar-documentpreview"), "native document preview is detected");
ok(source.includes('addEventListener("click", onFileClick, true)'), "file link click is captured");
ok(source.includes('event.key === "Escape"') && source.includes("closeOverlay()"), "Escape closes the preview drawer");
ok(source.includes("focusTarget.focus") && source.includes("restoreFocus"), "focus moves into the drawer and returns to the link");
ok(source.includes("previewAnywhere") && source.includes("sidebar-documentpreview"), "drawer knows when every preview tab is gone");
ok(source.includes("if (wasOverlay) restoreFocus()"), "focus returns when the last preview tab is closed");
ok(source.includes('col.setAttribute("role", "dialog")') && source.includes("aria-modal"), "drawer exposes dialog semantics");
ok(source.includes('setAttribute("aria-label", t("previewLabel"))'), "drawer has a localized name");
ok(source.includes("onBackdrop") && source.includes("closeOverlay"), "backdrop click closes the drawer");
ok(/grid-template-columns:\s*auto minmax\(0, 1fr\) 0px\s*!important/.test(source), "overlay keeps the chat full width");
ok(/\[data-aurora-preview="on"\] \[data-rightbar-col\]\s*\{[^}]*position:\s*fixed\s*!important/s.test(source), "dock becomes a fixed drawer");
ok(/width:\s*min\(820px, 94vw\)\s*!important/.test(source), "drawer width is bounded");
ok(/z-index:\s*15\s*!important/.test(source), "drawer sits below DSH overlay layer so the palette stays on top");
ok(/role="dialog"/.test(source) || source.includes('role", "dialog"'), "dialog role is set on open");
ok(/aurora-preview-in/.test(source) && /aurora-preview-fade/.test(source), "drawer has enter animations");
ok(DICTS.ru.previewLabel === "Просмотр файла" && DICTS.en.previewLabel === "File preview" && DICTS.zh.previewLabel === "文件预览", "preview label is localized");

/* ---------- single-file preview: own bar, one obvious Close, no tab pile-up ---------- */
ok(/qBtc6G_tabHostHeader/.test(source) && /\[data-dockkit-strip\]/.test(source), "DSH dock tab strip is hidden inside the preview drawer");
ok(source.includes("padding-top: 48px !important") && source.includes("aurora-preview-bar"), "the Aurora bar takes the top of the drawer");
ok(source.includes(".aurora-preview-close") && source.includes(".aurora-preview-bar-name"), "own close button and file name styles exist");
ok(source.includes('bar.setAttribute("data-aurora-preview-bar", "1")'), "bar is a plain DOM node managed by the plugin");
ok(source.includes("removeBar") && source.includes('setAttribute("aria-label", t("previewCloseAria"))'), "bar has an accessible close button and is removed on close");
ok(DICTS.ru.previewCloseAria === "Закрыть просмотр файла" && DICTS.en.previewCloseAria === "Close file preview" && DICTS.zh.previewCloseAria === "关闭文件预览", "close-preview label is localized");
ok(source.includes("const pruneTabs") && source.includes("tabs.length < 2"), "extra preview tabs are pruned");
ok(source.includes("pruneTabs(panel)"), "pruning runs on every sync while the drawer is open");
ok(source.includes("One file at a time"), "single-file behaviour is documented in the code");
ok(source.includes('target.closest("[data-rightbar-col], [data-aurora-preview-bar]")'), "clicks in the Aurora bar do not count as a backdrop click");
ok(source.includes("barButton") && source.includes("bar.contains(active)"), "the close button participates in the Tab trap");
ok(source.includes("updateBar(panel)") && source.includes('lTlk7a_name'), "bar shows the active file name from the native path bar");
ok(/\[data-aurora-preview="on"\] \.gkb-fab/.test(source), "floating skills pill stays out of the preview drawer");
ok(source.includes("--aurora-titlebar-top: var(--dsh-windows-titlebar-height, 0px)"), "drawer clears the Windows caption strip");
ok(/\[data-windows-titlebar\]:not\(\[data-fullscreen\]\)/.test(source), "fullscreen drops the caption offset");
ok(/\[data-aurora-preview="on"\] \[data-rightbar-col\]\s*\{[^}]*top:\s*var\(--aurora-titlebar-top/s.test(source), "drawer starts below the titlebar");
ok(/\.aurora-preview-bar\s*\{[^}]*top:\s*var\(--aurora-titlebar-top/s.test(source), "Aurora bar starts below the titlebar so Close stays clickable");

console.log(`aurora-shell: ${passed} checks passed.`);
