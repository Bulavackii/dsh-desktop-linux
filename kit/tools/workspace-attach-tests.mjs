// Workspace attach: pure helpers, dictionaries and registration contract.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";

const root = path.resolve(import.meta.dirname, "..");
const file = path.join(root, "plugins", "dsh-workspace-attach", "client.js");
const source = fs.readFileSync(file, "utf8");

let captured;
vm.runInNewContext(source, { window: { __ModuleLoader__: { load: (options) => { captured = options; } } }, console, setTimeout, clearTimeout }, { filename: file });
assert.ok(captured, "client registers through __ModuleLoader__");
const React = {
  createElement: () => null,
  useEffect: () => undefined,
  useState: (value) => [typeof value === "function" ? value() : value, () => undefined],
  useCallback: (fn) => fn,
  useMemo: (fn) => fn(),
  useRef: (value) => ({ current: value }),
};
const client = captured.factory((id) => {
  if (id === "react") return React;
  throw new Error(`unexpected require: ${id}`);
});
const t = client.__test;

test("module contract", () => {
  assert.equal(captured.id, "dsh-workspace-attach");
  assert.equal(JSON.stringify(client.inject), JSON.stringify(["slots", "locale", "remote", "remote.fileReferences"]));
  assert.equal(typeof client.apply, "function");
});

test("top-level configuration mounts the plugin", () => {
  const kit = fs.readFileSync(path.join(root, "index.js"), "utf8");
  assert.ok(kit.includes("dsh-workspace-attach"), "kit umbrella imports and mounts the plugin");
  const build = fs.readFileSync(path.join(root, "tools", "build-client.mjs"), "utf8");
  assert.ok(build.includes("dsh-workspace-attach"), "the client bundle includes the plugin");
});

test("mentions are native @-references", () => {
  assert.equal(t.formatMention("/home/me/README.md", "file"), "@/home/me/README.md");
  assert.equal(t.formatMention("/home/me/docs", "directory"), "@/home/me/docs/");
  assert.equal(t.formatMention("/home/me/my file.md", "file"), '@"/home/me/my file.md"');
  assert.equal(t.formatMention("/home/me/my dir", "directory"), '@"/home/me/my dir/"');
  assert.equal(t.formatMention('/home/me/quo"te', "file"), undefined);
});

test("paths join against the session working directory", () => {
  assert.equal(t.joinPath("/home/me/project", "docs/a.md"), "/home/me/project/docs/a.md");
  assert.equal(t.joinPath("/home/me/project/", "./docs/a.md"), "/home/me/project/docs/a.md");
  assert.equal(t.joinPath("C:\\Users\\me\\project", "docs\\a.md"), "C:\\Users\\me\\project\\docs\\a.md");
  assert.equal(t.joinPath("/home/me/project", "/absolute/a.md"), "/absolute/a.md");
  assert.equal(t.isAbsolutePath("C:\\x"), true);
  assert.equal(t.isAbsolutePath("docs"), false);
  assert.equal(t.basename("/a/b/c.md"), "c.md");
  assert.equal(t.dirname("/a/b/c.md"), "/a/b");
});

test("candidates normalize from every remote shape", () => {
  const fromArray = t.normalizeCandidates(["/repo/README.md", "/repo/docs/"], "/repo");
  assert.equal(fromArray.length, 2);
  assert.equal(fromArray[0].kind, "file");
  assert.equal(fromArray[1].kind, "directory");
  assert.equal(fromArray[1].path, "/repo/docs");

  const wrapped = t.normalizeCandidates(
    { ok: true, value: { items: [{ path: "a.md", kind: "file" }, { path: "docs", kind: "directory" }] } },
    "/repo",
  );
  assert.equal(wrapped.length, 2);
  assert.equal(wrapped[0].path, "/repo/a.md");
  assert.equal(wrapped[1].label, "docs");

  const failed = t.normalizeCandidates({ ok: false, error: { code: "x" } }, "/repo");
  assert.equal(failed.length, 0);
  assert.equal(t.normalizeCandidates(undefined, "/repo").length, 0);
  assert.ok(t.normalizeCandidates(Array.from({ length: 80 }, (_, i) => `f${i}.md`), "/r").length <= 40);
});

test("ru, en and zh describe every control", () => {
  const keys = [...source.matchAll(/\bt\("([A-Za-z][A-Za-z0-9]*)"\)/g)].map((match) => match[1]);
  const unique = [...new Set(keys)];
  const dicts = { ru: {}, en: {}, zh: {} };
  // The dictionaries live inside the factory: read them through a light VM run of the factory scope.
  const factorySource = source;
  for (const locale of Object.keys(dicts)) {
    const block = factorySource.match(new RegExp(`const ${locale === "ru" ? "RU" : locale === "en" ? "EN" : "ZH"} = \\{([\\s\\S]*?)\\n    \\};`));
    assert.ok(block, `${locale} dictionary present`);
    for (const [, key] of block[1].matchAll(/^\s{6}([A-Za-z][A-Za-z0-9]*):/gm)) dicts[locale][key] = true;
  }
  for (const locale of Object.keys(dicts)) {
    const missing = unique.filter((key) => dicts[locale][key] !== true);
    assert.deepEqual(missing, [], `${locale} is missing: ${missing.join(", ")}`);
  }
});
