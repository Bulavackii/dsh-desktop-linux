import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { createUiGate, readUiCoverage, strictModeFor } from "../plugins/dsh-browser-qa/lib/ui-gate.js";

const handlers = new Map();
const ctx = {
  logger: { info() {}, warn() {}, debug() {} },
  get(name) {
    return name === "agents" ? { currentInitiator: () => ({ id: "session-gate" }) } : undefined;
  },
  on(event, handler) {
    handlers.set(event, handler);
    return () => handlers.delete(event);
  },
};

const gate = createUiGate(ctx);
assert.equal(typeof handlers.get("fs/write-intent"), "function");
assert.equal(typeof handlers.get("agent/turn-stopping"), "function");
assert.equal(typeof handlers.get("tools/result"), "function");

const messages = [];
const agent = {
  id: "session-gate",
  steer(message) {
    messages.push(message);
  },
};

/* A UI write arms the gate. */
await handlers.get("fs/write-intent")(
  { displayPath: "C:\\project\\index.html" },
  { id: "session-gate" },
  async () => ({ kind: "allow" }),
);
await handlers.get("agent/turn-stopping")({ agent, turn: 1 });
assert.equal(messages.length, 1, "turn-stopping steers after an unverified UI edit");
assert.match(messages[0].content[0].text, /browser_qa action=audit/u);
assert.match(messages[0].content[0].text, /markup/u);
assert.equal(messages[0].role, "user");
assert.equal(messages[0].source.kind, "user");

/* An audit with issues keeps the gate armed and asks for a fix. */
handlers.get("tools/result")(
  { name: "browser_qa", arguments: { action: "audit" }, agent },
  { content: [{ type: "text", text: "browser_qa audit: http://x/\nИтог: overflow на 1 из 3 ширин · console errors: 0 · markup: 2" }] },
);
await handlers.get("agent/turn-stopping")({ agent, turn: 1 });
assert.equal(messages.length, 2, "issues trigger another step");
assert.match(messages[1].content[0].text, /overflow/u);
assert.match(messages[1].content[0].text, /markup 2/u);

/* A clean 3-width audit is not enough: the orientation matrix must be covered. */
handlers.get("tools/result")(
  { name: "browser_qa", arguments: { action: "audit" }, agent },
  { content: [{ type: "text", text: "browser_qa audit: http://x/\nИтог: overflow на 0 из 3 ширин · console errors: 0 · markup: 0" }] },
);
await handlers.get("agent/turn-stopping")({ agent, turn: 1 });
assert.equal(messages.length, 3, "clean audit without the matrix keeps the gate armed");
assert.match(messages[2].content[0].text, /matrix=full/u);

/* A clean audit with the full orientation matrix closes the gate. */
handlers.get("tools/result")(
  { name: "browser_qa", arguments: { action: "audit", matrix: "full" }, agent },
  {
    content: [{
      type: "text",
      text: [
        "browser_qa audit: http://x/",
        "- 390px: overflow нет, элементов: 0, console errors: 0, markup: 0 [phone-portrait]",
        "- 844px: overflow нет, элементов: 0, console errors: 0, markup: 0 [phone-landscape]",
        "- 768px: overflow нет, элементов: 0, console errors: 0, markup: 0 [tablet-portrait]",
        "- 1024px: overflow нет, элементов: 0, console errors: 0, markup: 0 [tablet-landscape]",
        "- 1440px: overflow нет, элементов: 0, console errors: 0, markup: 0 [desktop]",
        "Покрытие: phone-portrait ✓ · phone-landscape ✓ · tablet-portrait ✓ · tablet-landscape ✓ (matrix 4/4)",
        "Итог: overflow на 0 из 5 ширин · console errors: 0 · markup: 0 · matrix: полная",
      ].join("\n"),
    }],
  },
);
await handlers.get("agent/turn-stopping")({ agent, turn: 1 });
assert.equal(messages.length, 3, "clean matrix audit closes without another steer");

/* Non-UI edits never arm the gate. */
await handlers.get("fs/edit-intent")(
  { displayPath: "C:\\project\\README.md" },
  { id: "session-gate" },
  async () => ({ kind: "allow" }),
);
await handlers.get("agent/turn-stopping")({ agent, turn: 2 });
assert.equal(messages.length, 3, "markdown edit does not trigger the UI gate");

/* Shell writes to UI files also arm the gate. */
await handlers.get("tools/pre-execute")(
  { name: "pwsh", arguments: { command: "Set-Content -Path index.html -Value '<h1>x</h1>'" }, agent },
  async () => ({ kind: "allow" }),
);
await handlers.get("agent/turn-stopping")({ agent, turn: 2 });
assert.equal(messages.length, 4, "shell write to UI arms the gate");

/* ---- strict mode: a mission with profile standard/turnkey also needs a11y ---- */
const strictRoot = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-ui-gate-strict-"));
fs.mkdirSync(path.join(strictRoot, ".dsh", "quality"), { recursive: true });
fs.writeFileSync(path.join(strictRoot, ".dsh", "quality", "mission.json"), JSON.stringify({ version: 1, phase: "build", profile: "standard" }), "utf8");

const strictHandlers = new Map();
const strictCtx = {
  logger: { info() {}, warn() {}, debug() {} },
  get: () => undefined,
  on(event, handler) {
    strictHandlers.set(event, handler);
    return () => strictHandlers.delete(event);
  },
};
const strictGate = createUiGate(strictCtx);
const strictMessages = [];
const strictAgent = {
  id: "session-strict",
  session: { header: { cwd: strictRoot } },
  steer(message) {
    strictMessages.push(message);
  },
};
const CLEAN_AUDIT = [
  "browser_qa audit: http://x/",
  "- 390px: overflow нет, элементов: 0, console errors: 0, markup: 0 [phone-portrait]",
  "- 844px: overflow нет, элементов: 0, console errors: 0, markup: 0 [phone-landscape]",
  "- 768px: overflow нет, элементов: 0, console errors: 0, markup: 0 [tablet-portrait]",
  "- 1024px: overflow нет, элементов: 0, console errors: 0, markup: 0 [tablet-landscape]",
  "- 1440px: overflow нет, элементов: 0, console errors: 0, markup: 0 [desktop]",
  "Покрытие: phone-portrait ✓ · phone-landscape ✓ · tablet-portrait ✓ · tablet-landscape ✓ (matrix 4/4)",
  "Итог: overflow на 0 из 5 ширин · console errors: 0 · markup: 0 · matrix: полная",
].join("\n");

assert.equal(strictModeFor(strictRoot), true);
assert.equal(strictModeFor(null), false);

const coverageRoot = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-ui-coverage-"));
fs.mkdirSync(path.join(coverageRoot, ".dsh", "quality"), { recursive: true });
fs.writeFileSync(path.join(coverageRoot, ".dsh", "quality", "ui.json"), JSON.stringify({ scenarios: ["menu", { name: "checkout" }, ""] }), "utf8");
assert.deepEqual(readUiCoverage(coverageRoot), ["menu", "checkout"]);
assert.deepEqual(readUiCoverage(strictRoot), []);
fs.rmSync(coverageRoot, { recursive: true, force: true });

/* Zero-config: with no mission at all the kit default profile is standard,
 * so the strict gate is on right after installation. `fast` turns it off. */
const plainRoot = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-ui-gate-plain-"));
const settingsHome = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-ui-gate-home-"));
const previousHome = process.env.DSH_HOME;
process.env.DSH_HOME = settingsHome;
try {
  assert.equal(strictModeFor(plainRoot), true, "standard profile is the default");
  fs.writeFileSync(path.join(settingsHome, "kit.settings.json"), JSON.stringify({ quality: { profile: "fast" } }), "utf8");
  assert.equal(strictModeFor(plainRoot), false, "fast profile disables the strict gate");
  fs.writeFileSync(path.join(settingsHome, "kit.settings.json"), JSON.stringify({ quality: { enabled: false } }), "utf8");
  assert.equal(strictModeFor(strictRoot), false, "quality.enabled=false wins over the mission");
  fs.writeFileSync(path.join(settingsHome, "kit.settings.json"), JSON.stringify({ quality: { profile: "standard" } }), "utf8");
  assert.equal(strictModeFor(strictRoot), true);
} finally {
  if (previousHome === undefined) delete process.env.DSH_HOME;
  else process.env.DSH_HOME = previousHome;
  fs.rmSync(plainRoot, { recursive: true, force: true });
  fs.rmSync(settingsHome, { recursive: true, force: true });
}

await strictHandlers.get("fs/write-intent")({ displayPath: path.join(strictRoot, "index.html") }, { id: "session-strict", session: { header: { cwd: strictRoot } } }, async () => ({ kind: "allow" }));
strictHandlers.get("tools/result")({ name: "browser_qa", arguments: { action: "audit", matrix: "full" }, agent: strictAgent }, { content: [{ type: "text", text: CLEAN_AUDIT }] });
await strictHandlers.get("agent/turn-stopping")({ agent: strictAgent, turn: 1 });
assert.equal(strictMessages.length, 1, "clean audit without a11y keeps the strict gate armed");
assert.match(strictMessages[0].content[0].text, /action=a11y/u);

strictHandlers.get("tools/result")(
  { name: "browser_qa", arguments: { action: "a11y" }, agent: strictAgent },
  { content: [{ type: "text", text: "browser_qa a11y: http://x/ @ 1440x900\nserious 2 · moderate 1 · minor 0 · фокус: невидим 0, перекрыт 0\nИтог: FAIL" }] },
);
await strictHandlers.get("agent/turn-stopping")({ agent: strictAgent, turn: 1 });
assert.equal(strictMessages.length, 2, "a11y with serious issues keeps the gate armed");
assert.match(strictMessages[1].content[0].text, /serious 2/u);

strictHandlers.get("tools/result")(
  { name: "browser_qa", arguments: { action: "a11y" }, agent: strictAgent },
  { content: [{ type: "text", text: "browser_qa a11y: http://x/ @ 1440x900\nserious 0 · moderate 3 · minor 1 · фокус: невидим 0, перекрыт 0\nИтог: PASS — serious 0, фокус виден" }] },
);
await strictHandlers.get("agent/turn-stopping")({ agent: strictAgent, turn: 1 });
assert.equal(strictMessages.length, 3, "clean audit + clean a11y still needs interact");
assert.equal(strictMessages[2].content[0].text.includes("action=interact"), true, "interact is requested");

strictHandlers.get("tools/result")(
  { name: "browser_qa", arguments: { action: "interact" }, agent: strictAgent },
  { content: [{ type: "text", text: "browser_qa interact: http://x/\n PASS 1. click .menu — элемент найден, видим\nИтог: PASS — 1 шагов" }] },
);
await strictHandlers.get("agent/turn-stopping")({ agent: strictAgent, turn: 1 });
assert.equal(strictMessages.length, 3, "clean audit + a11y + interact closes the strict gate");

/* A failing interact scenario re-arms the gate even with clean audit + a11y. */
await strictHandlers.get("fs/edit-intent")({ displayPath: path.join(strictRoot, "index.html") }, { id: "session-strict", session: { header: { cwd: strictRoot } } }, async () => ({ kind: "allow" }));
strictHandlers.get("tools/result")({ name: "browser_qa", arguments: { action: "audit", matrix: "full" }, agent: strictAgent }, { content: [{ type: "text", text: CLEAN_AUDIT }] });
strictHandlers.get("tools/result")(
  { name: "browser_qa", arguments: { action: "a11y" }, agent: strictAgent },
  { content: [{ type: "text", text: "browser_qa a11y: http://x/\nserious 0 · moderate 0 · minor 0 · фокус: невидим 0, перекрыт 0\nИтог: PASS" }] },
);
strictHandlers.get("tools/result")(
  { name: "browser_qa", arguments: { action: "interact" }, agent: strictAgent },
  { content: [{ type: "text", text: "browser_qa interact: http://x/\n FAIL 1. click .menu — элемент перекрыт: div.overlay\nИтог: FAIL — 1 шагов" }] },
);
await strictHandlers.get("agent/turn-stopping")({ agent: strictAgent, turn: 2 });
assert.equal(strictMessages.length, 4, "a failed interact keeps the gate armed");
assert.match(strictMessages[3].content[0].text, /interact/u);

strictGate.dispose();
fs.rmSync(strictRoot, { recursive: true, force: true });

/* Explicit dispose removes handlers. */
gate.dispose();
assert.equal(handlers.size, 0);

console.log("ui gate tests: OK");
