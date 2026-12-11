// Tools Hub: the catalog, the dictionaries and the Host snapshot are cheap to
// verify without a browser. These tests fail the kit suite when a translation
// key disappears, when a tool points at a status the Host never returns, or
// when the fallback decision regresses.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

import { snapshot } from "../plugins/dsh-tools-hub/index.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const clientPath = path.join(root, "plugins", "dsh-tools-hub", "client.js");
const source = fs.readFileSync(clientPath, "utf8");

function loadClient() {
  let captured;
  const sandbox = {
    window: { __ModuleLoader__: { load: (options) => { captured = options; } } },
    document: { createElement: () => ({ style: {}, remove() {}, setAttribute() {} }), head: { appendChild() {} } },
    navigator: {},
    localStorage: { getItem: () => null },
    console,
  };
  vm.runInNewContext(source, sandbox, { filename: clientPath });
  assert.ok(captured, "client registers a module through __ModuleLoader__");
  const React = {
    createElement: () => ({ type: "div" }),
    useEffect: () => undefined,
    useState: (value) => [typeof value === "function" ? value() : value, () => undefined],
    useCallback: (fn) => fn,
    useMemo: (fn) => fn(),
    useRef: (value) => ({ current: value }),
  };
  const module = captured.factory((id) => {
    if (id === "react") return React;
    throw new Error(`unexpected require: ${id}`);
  });
  return { id: captured.id, module };
}

const { id, module: client } = loadClient();
const { TOOLS, GROUPS, DICTS, chooseMode } = client.__test;

test("module id and injections", () => {
  assert.equal(id, "dsh-tools-hub");
  assert.equal(JSON.stringify(client.inject), JSON.stringify(["slots", "locale", "connection"]));
  assert.equal(typeof client.apply, "function");
});

test("catalog is complete and unique", () => {
  assert.ok(TOOLS.length >= 10, "catalog lists the kit tools");
  const ids = TOOLS.map((tool) => tool.id);
  assert.equal(new Set(ids).size, ids.length, "tool ids are unique");
  const statusKeys = TOOLS.map((tool) => tool.status);
  assert.equal(new Set(statusKeys).size, statusKeys.length, "status keys are unique");
  for (const tool of TOOLS) {
    assert.ok(GROUPS.some((group) => group.id === tool.group), `${tool.id}: known group`);
    assert.ok(tool.icon.length > 0, `${tool.id}: icon`);
    assert.ok(["command", "settings", "hook", "none"].includes(tool.action.kind), `${tool.id}: action kind`);
    if (tool.action.kind === "command") assert.ok(tool.action.value.startsWith("/"), `${tool.id}: command starts with /`);
    if (tool.action.kind === "settings") assert.ok(tool.action.section.startsWith("section"), `${tool.id}: section key`);
    if (tool.action.kind === "hook") assert.ok(tool.action.name.startsWith("__DSH_"), `${tool.id}: hook name`);
  }
});

test("host snapshot exposes every status the catalog uses", () => {
  const data = snapshot();
  assert.equal(typeof data.kit.version, "string");
  assert.ok(data.kit.version.length > 0);
  assert.ok(data.kit.plugins >= 20, "kit plugin count");
  assert.ok(data.kit.skills >= 30, "kit skill count");
  assert.ok(["win32", "darwin", "linux"].includes(data.kit.platform));
  for (const tool of TOOLS) {
    const row = data.tools[tool.status];
    assert.ok(row !== undefined, `${tool.id}: status present`);
    assert.ok(["ready", "warn", "empty", "error", "unknown"].includes(row.state), `${tool.id}: state vocabulary`);
    assert.equal(typeof row.value, "number", `${tool.id}: numeric value`);
    assert.equal(typeof row.facts, "object");
  }
});

test("ru, en and zh translate every key the UI uses", () => {
  const keys = new Set();
  // Keys used literally in t("...") calls.
  for (const match of source.matchAll(/\bt\("([A-Za-z][A-Za-z0-9]*)"\)/g)) keys.add(match[1]);
  // Keys built dynamically from the catalog.
  for (const tool of TOOLS) {
    const suffix = tool.id.charAt(0).toUpperCase() + tool.id.slice(1);
    keys.add(`tool${suffix}Title`);
    keys.add(`tool${suffix}Desc`);
    keys.add(`status${tool.id === "tokens" ? "Ready" : "Empty"}`);
  }
  for (const group of GROUPS) keys.add(group.label);
  for (const tool of TOOLS) for (const [labelKey] of tool.facts) keys.add(labelKey === "factsGlobal" ? "factsGlobal" : labelKey);
  for (const tool of TOOLS) if (tool.action.section) keys.add(tool.action.section);
  for (const tool of TOOLS) if (tool.action.hint) keys.add(tool.action.hint);
  for (const statusWord of ["Ready", "Warn", "Empty", "Error", "Unknown"]) keys.add(`status${statusWord}`);
  for (const key of ["hintSettings", "hintCommand", "hintHook", "searchCount", "hubTitle", "hubSub", "hubEyebrow", "hubClose", "hubRefresh", "hubRetry", "hubLoading", "tabTitle", "guideTitle", "guideDesc", "menuOpen", "searchLabel", "searchPlaceholder", "searchClear", "searchEmpty", "groupSetup", "groupInsight", "groupChecks", "actionCopy", "actionCopied", "actionCopyFailed", "actionOpen", "actionCommandLabel", "actionMissing", "footerNote", "footerVersion", "platformWin", "platformMac", "platformLinux", "platformOther", "live"]) keys.add(key);
  const missing = [];
  for (const locale of ["ru", "en", "zh"]) {
    const dict = DICTS[locale];
    assert.ok(dict !== undefined, `locale ${locale} registered`);
    for (const key of keys) if (typeof dict[key] !== "string" || dict[key].length === 0) missing.push(`${locale}.${key}`);
  }
  assert.deepEqual(missing, [], `missing translations:\n${missing.join("\n")}`);
});

test("other shipped locales fall back to English, never to raw keys", () => {
  for (const locale of ["ja", "es", "fr", "de", "pt"]) {
    assert.equal(DICTS[locale], DICTS.en, `${locale} uses the English dictionary`);
  }
});

test("mode decision: private registry, override and fallback", () => {
  assert.equal(chooseMode(null, true), "tabs");
  assert.equal(chooseMode(null, false), "menu");
  assert.equal(chooseMode("menu", true), "menu");
  assert.equal(chooseMode("tabs", false), "menu");
});
