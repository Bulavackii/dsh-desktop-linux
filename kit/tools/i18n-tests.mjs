#!/usr/bin/env node
/**
 * Tests for plugins/dsh-i18n.
 *
 *   node tools/i18n-tests.mjs
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { makeToolDefinition } from "../plugins/dsh-i18n/index.js";
import {
  applyTranslations,
  diffDictionary,
  flattenDictionary,
  parseJsonLang,
  parsePhpLang,
  placeholdersOf,
  readDictionary,
  samePlaceholders,
  serializePhpLang,
  usedKeys,
} from "../plugins/dsh-i18n/lib/lang.js";

const completed = [];
async function group(name, fn) {
  await fn();
  completed.push(name);
  console.log(`ok - ${name}`);
}

const root = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-i18n-"));
const project = path.join(root, "proj");
const write = (rel, content) => {
  const file = path.join(project, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content, "utf8");
};

write("lang/ru/admin.php", `<?php\n\nreturn [\n    'title' => 'Заголовок',\n    'count' => 'Всего :count записей',\n    'empty' => '',\n];\n`);
write("lang/ru/site.json", JSON.stringify({ menu: { home: "Главная" } }, null, 2));
write("lang/en/admin.php", `<?php\n\nreturn [\n    'title' => 'Title',\n    'count' => 'Total records',\n];\n`);
write("templates/page.blade.php", `{{ __('admin.title') }}\n{{ __('admin.missing') }}\n@lang('site.menu.home')\n`);

const tool = makeToolDefinition();
const exec = { agent: { session: { header: { cwd: project } } } };

await group("PHP and JSON dictionaries parse and serialize", () => {
  const php = parsePhpLang(`<?php return ['a' => 'A', "b" => "B's"];`);
  assert.deepEqual(php.pairs, { a: "A", b: "B's" });
  assert.equal(php.nested, false);
  assert.equal(parsePhpLang(`<?php return ['a' => ['b' => 'c']];`).nested, true);
  const back = parsePhpLang(serializePhpLang({ "it's": "a\\b" }));
  assert.deepEqual(back.pairs, { "it's": "a\\b" });
  const json = parseJsonLang(JSON.stringify({ menu: { home: "Главная" }, flat: "x" }));
  assert.deepEqual(json.pairs, { "menu.home": "Главная", flat: "x" });
});

await group("dictionary reads files and flattens keys", () => {
  const dict = readDictionary(path.join(project, "lang", "ru"));
  assert.deepEqual([...dict.keys()].sort(), ["admin", "site"]);
  const flat = flattenDictionary(dict);
  assert.equal(flat.get("admin.title"), "Заголовок");
  assert.equal(flat.get("site.menu.home"), "Главная");
});

await group("placeholders are compared, not guessed", () => {
  assert.deepEqual(placeholdersOf("Всего :count из {total} — %s"), ["%s", ":count", "{total}"]);
  assert.equal(samePlaceholders("Всего :count", "Total :count"), true);
  assert.equal(samePlaceholders("Всего :count", "Total records"), false);
});

await group("diff finds missing, untranslated and placeholder errors", () => {
  const rows = diffDictionary(readDictionary(path.join(project, "lang", "ru")), readDictionary(path.join(project, "lang", "en")));
  assert.ok(rows.missing.some((row) => row.key === "site.menu.home"), JSON.stringify(rows.missing));
  assert.ok(rows.missing.some((row) => row.key === "admin.empty"));
  assert.ok(rows.placeholders.some((row) => row.key === "admin.count"));
});

await group("usedKeys scans templates", () => {
  const used = usedKeys(project);
  assert.ok(used.has("admin.title"));
  assert.ok(used.has("admin.missing"));
  assert.ok(used.has("site.menu.home"));
  assert.equal(used.get("admin.title"), 1);
});

await group("coverage points at strings living outside the dictionary", async () => {
  const result = await tool.execute({ action: "coverage" }, exec);
  assert.equal(result.ok, false, result.text);
  assert.match(result.text, /missing-in-dict admin\.missing/u);
  assert.match(result.text, /unused/u);
});

await group("diff and check report per-locale state", async () => {
  const diff = await tool.execute({ action: "diff", extra: "en" }, exec);
  assert.match(diff.text, /en: missing/u);
  const check = await tool.execute({ action: "check", lang: "en" }, exec);
  assert.equal(check.ok, false);
  assert.match(check.text, /placeholder/u);
});

await group("plan emits a batch file with pending keys", async () => {
  const list = await tool.execute({ action: "plan", lang: "zh-CN" }, exec);
  assert.equal(list.ok, true, list.text);
  assert.match(list.text, /batch 1/u);
  const batch = await tool.execute({ action: "plan", lang: "zh-CN", batch: 1 }, exec);
  assert.equal(batch.ok, true, batch.text);
  assert.ok(fs.existsSync(batch.file));
  const payload = JSON.parse(fs.readFileSync(batch.file, "utf8"));
  assert.ok(Object.keys(payload).length > 0);
  assert.ok("site.menu.home" in payload || "admin.empty" in payload || "admin.title" in payload);
});

await group("apply writes a locale, keeps a backup and rejects bad placeholders", async () => {
  const result = await tool.execute(
    {
      action: "apply",
      lang: "zh-CN",
      translations: { "admin.title": "标题", "site.menu.home": "首页", "admin.count": "共 записи" },
    },
    exec,
  );
  assert.equal(result.ok, false, "placeholder mismatch must be rejected");
  assert.match(result.text, /отклонено admin\.count/u);
  assert.ok(fs.existsSync(path.join(project, "lang", "zh-CN", "admin.php")), "the file is created for a new locale");
  const written = parsePhpLang(fs.readFileSync(path.join(project, "lang", "zh-CN", "admin.php"), "utf8"));
  assert.equal(written.pairs.title, "标题");
  assert.equal(written.pairs.count, undefined, "the rejected key is not written");
  /* A second write into an existing file must leave a backup. */
  const second = await tool.execute({ action: "apply", lang: "zh-CN", translations: { "admin.title": "标题 2" } }, exec);
  assert.equal(second.ok, true, second.text);
  assert.ok(fs.existsSync(path.join(project, "lang", "zh-CN", "admin.php.bak")));
  assert.equal(parsePhpLang(fs.readFileSync(path.join(project, "lang", "zh-CN", "admin.php"), "utf8")).pairs.title, "标题 2");
});

await group("apply rejects unknown keys instead of inventing them", async () => {
  const result = await tool.execute({ action: "apply", lang: "zh-CN", translations: { "admin.nope": "x" } }, exec);
  assert.equal(result.ok, false);
  assert.match(result.text, /нет такого ключа/u);
});

await group("Arabic check warns about untranslated values", async () => {
  write("lang/ar/admin.php", `<?php\n\nreturn [\n    'title' => 'Header',\n    'count' => 'Всего :count',\n];\n`);
  const result = await tool.execute({ action: "check", lang: "ar" }, exec);
  assert.match(result.text, /RTL-проверка/u);
  assert.match(result.text, /без арабских символов/u);
});

await group("applyTranslations merges into an existing JSON file", () => {
  const result = applyTranslations(path.join(project, "lang", "zh-CN"), "site", { "menu.home": "首页" });
  assert.equal(result.ok, true, result.error);
  const merged = JSON.parse(fs.readFileSync(path.join(project, "lang", "zh-CN", "site.json"), "utf8"));
  assert.equal(merged["menu.home"], "首页", "Laravel JSON dictionaries are flat key -> value");
});

console.log(`\n${completed.length} group(s) passed`);
fs.rmSync(root, { recursive: true, force: true });
