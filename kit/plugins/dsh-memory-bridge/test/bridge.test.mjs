import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";

import {
  BridgeError,
  DEFAULT_LIMITS,
  FORMAT,
  buildBundle,
  canonicalizePaths,
  findSecretHits,
  hashContentMap,
  isTemplateContent,
  localizePaths,
  parseBundle,
  redactSecrets,
  safeRelPath,
  sha256,
  stripAutoScan,
} from "../lib/bridge.js";
import { templateFiles } from "../support/helpers.mjs";

const KEY = crypto.randomBytes(32);

function sampleContent() {
  return new Map([
    ["PROJECT.md", "# Demo\n\n- Стек: Node.js\n"],
    ["GOTCHAS.md", "# Грабли\n\n- факт\n"],
    ["JOURNAL/2026-11.md", "# Журнал — Demo, 2026-11\n\n## 2026-11-01 — старт\n- работа\n"],
  ]);
}

function sampleProject() {
  return {
    key: "a1b2c3d4e5f6",
    fingerprint: "git:https://example.org/demo.git",
    slug: "demo",
    name: "Demo",
    originHome: "C:\\Users\\old",
  };
}

test("redaction removes expanded secret corpus", () => {
  const input = [
    "APP_KEY=base64:abcdefghijklmnopqrstuvwxyz123456",
    "DB_PASS=hunter2",
    "GITLAB=glpat-abcdefghijklmnopqrst",
    "Authorization: Bearer abcdef123456",
    "password: supersecret",
    "email: owner@example.org",
    "phone: +7 (999) 123-45-67",
    "url: https://user:pass@example.org/path",
    "Set-Cookie: session=abcdef; HttpOnly",
    "inline ghp_abcdefghijklmnopqrstuvwx",
  ].join("\n");
  const redacted = redactSecrets(input);
  for (const banned of ["abcdefghijklmnopqrstuvwxyz123456", "hunter2", "glpat-abcdefghijklmnopqrst", "abcdef123456", "supersecret", "owner@example.org", "+7 (999) 123-45-67", "user:pass@", "session=abcdef", "ghp_abcdefghijklmnopqrstuvwx"]) {
    assert.equal(redacted.includes(banned), false, `redaction missed ${banned}`);
  }
  assert.ok(findSecretHits(input).length > 0);
});

test("template detection accepts fresh dossiers and rejects user content", () => {
  const targets = templateFiles();
  for (const [name, text] of Object.entries(targets)) {
    assert.equal(isTemplateContent(text), true, `${name} should be a template`);
  }
  const filled = `${targets["GOTCHAS.md"]}\n- Симптом: упал импорт\nПричина: гонка\nРешение: retry\n`;
  assert.equal(isTemplateContent(filled), false);
  assert.equal(isTemplateContent(""), true);

  // A real passport that filled most fields but left one placeholder is NOT a template.
  const almostFilled = targets["PROJECT.md"]
    .replace("- Стек: (не определён)", "- Стек: Node.js + PostgreSQL")
    .replace("(не заполнено)\n\n## Статус памяти", "Внутренний сервис\n\n## Статус памяти")
    .replace("- Прод: (не заполнено)", "- Прод: https://service.example.org");
  assert.equal(isTemplateContent(almostFilled), false);
});

test("home paths canonicalise and localise for different machines", () => {
  const text = "Root: C:\\Users\\alice\\work\\app and C:\\Users\\alice\\work\\app\\src";
  const canonical = canonicalizePaths(text, "C:\\Users\\alice");
  assert.match(canonical, /^Root: %DSH_HOME%\\work\\app/u);
  assert.equal(canonical.includes("alice"), false);
  const localized = localizePaths(canonical, "C:\\Users\\bob");
  assert.match(localized, /C:\\Users\\bob\\work\\app/u);
  assert.equal(localized.includes("alice"), false);
});

test("redaction covers key-rotation and OAuth token shapes", () => {
  const input = [
    "ENCRYPTION_KEY=0123456789abcdef0123456789abcdef",
    "ya29.a0AfH6SMBexampleTokenValue1234567890",
    `npm_${"a".repeat(36)}`,
    "SG.abcdefghijklmnop.qrstuvwxyz0123456789",
  ].join("\n");
  const redacted = redactSecrets(input);
  assert.equal(redacted.includes("0123456789abcdef0123456789abcdef"), false);
  assert.equal(redacted.includes("ya29.a0AfH6SMBexampleTokenValue1234567890"), false);
  assert.equal(redacted.includes(`npm_${"a".repeat(36)}`), false);
  assert.equal(redacted.includes("SG.abcdefghijklmnop.qrstuvwxyz0123456789"), false);
});

test("AUTO-SCAN blocks do not travel", () => {
  const text = [
    "# Грабли",
    "",
    "<!-- AUTO-SCAN:START v1 -->",
    "## Автоскан",
    "- Стек: Node.js",
    "<!-- AUTO-SCAN:END -->",
    "",
    "- ручной факт",
  ].join("\n");
  assert.equal(stripAutoScan(text), "# Грабли\n\n- ручной факт");
});

test("safeRelPath rejects traversal, absolute, ADS, reserved names", () => {
  assert.equal(safeRelPath("PROJECT.md"), "PROJECT.md");
  assert.equal(safeRelPath("JOURNAL/2026-11.md"), "JOURNAL/2026-11.md");
  for (const bad of ["../evil", "../../x.md", "C:\\temp\\x.md", "/etc/passwd", "JOURNAL/../x.md", "CON", "file.txt:ads", "__proto__", "JOURNAL//x.md", "JOURNAL/2026-11.md."]) {
    assert.throws(() => safeRelPath(bad), BridgeError, `should reject ${bad}`);
  }
});

test("bundle roundtrip, content hash and verification", () => {
  const content = sampleContent();
  const bundle = buildBundle({
    machineId: "machine-a",
    createdAt: "2026-11-07T10:00:00.000Z",
    revision: 3,
    project: sampleProject(),
    content,
  });
  assert.equal(bundle.format, FORMAT);
  assert.equal(bundle.encrypted, false);
  assert.equal(bundle.contentHash, hashContentMap(content));
  const parsed = parseBundle(JSON.stringify(bundle));
  assert.equal(parsed.header.revision, 3);
  assert.equal(parsed.project.fingerprint, sampleProject().fingerprint);
  assert.deepEqual([...parsed.content.keys()].sort(), [...content.keys()].sort());
  assert.equal(parsed.content.get("PROJECT.md"), content.get("PROJECT.md"));

  const tampered = structuredClone(bundle);
  tampered.content["PROJECT.md"] = "# hacked\n";
  assert.throws(() => parseBundle(JSON.stringify(tampered)), /хэш файла|contentHash/u);
});

test("bundle encryption roundtrip, wrong key, tampering", () => {
  const content = sampleContent();
  const bundle = buildBundle({
    machineId: "machine-a",
    createdAt: "2026-11-07T10:00:00.000Z",
    revision: 1,
    project: sampleProject(),
    content,
    key: KEY,
  });
  assert.equal(bundle.encrypted, true);
  assert.equal(typeof bundle.payload, "string");
  assert.equal(JSON.stringify(bundle).includes("ручной"), false);
  const parsed = parseBundle(JSON.stringify(bundle), { key: KEY });
  assert.equal(parsed.content.get("GOTCHAS.md"), content.get("GOTCHAS.md"));
  assert.throws(() => parseBundle(JSON.stringify(bundle), { key: crypto.randomBytes(32) }), /расшифровать/u);
  const tampered = structuredClone(bundle);
  const payload = Buffer.from(tampered.payload, "base64");
  payload[0] ^= 0xff;
  tampered.payload = payload.toString("base64");
  assert.throws(() => parseBundle(JSON.stringify(tampered), { key: KEY }), /расшифровать/u);
});

test("bundle rejects paths outside the memory contract and oversized files", () => {
  const content = new Map([["../evil.md", "# x"]]);
  assert.throws(
    () => buildBundle({ machineId: "m", createdAt: "2026-11-07T10:00:00.000Z", revision: 1, project: sampleProject(), content }),
    BridgeError,
  );
  const oversized = new Map([["PROJECT.md", "x".repeat(DEFAULT_LIMITS.maxFileBytes + 1)]]);
  assert.throws(
    () => buildBundle({ machineId: "m", createdAt: "2026-11-07T10:00:00.000Z", revision: 1, project: sampleProject(), content: oversized }),
    /больше лимита/u,
  );
  const bundle = buildBundle({
    machineId: "m",
    createdAt: "2026-11-07T10:00:00.000Z",
    revision: 1,
    project: sampleProject(),
    content: sampleContent(),
  });
  const bad = structuredClone(bundle);
  bad.files[0].path = "../evil.md";
  assert.throws(() => parseBundle(JSON.stringify(bad)), BridgeError);
});

test("sha256 helper is stable", () => {
  assert.equal(sha256("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
});
