#!/usr/bin/env node
// Smoke tests without a running DSH: host plugins get a fake Cordis context,
// client bundles get a fake slot registry. Catches registration errors, bad
// service assumptions and broken skill editing before touching the live GUI.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { pathToFileURL } from "node:url";

const repoRoot = path.resolve(import.meta.dirname, "..");
const results = [];
function test(name, fn) {
  try {
    fn();
    results.push({ name, ok: true });
    console.log(`ok   ${name}`);
  } catch (error) {
    results.push({ name, ok: false, error });
    console.error(`FAIL ${name}\n     ${error && error.stack ? error.stack.split("\n").slice(0, 4).join("\n     ") : error}`);
  }
}

function fakeContext(services) {
  const registrations = { contexts: [], sections: [], routes: [], effects: [] };
  const ctx = {
    logger: { info() {}, warn() {}, debug() {}, error() {} },
    get(name) { return services[name]; },
    effect(fn, label) {
      const disposer = fn();
      registrations.effects.push({ label, disposer });
      return () => { if (typeof disposer === "function") disposer(); };
    },
    systemPrompt: {
      context(section) { registrations.contexts.push(section); return () => {}; },
      section(section) { registrations.sections.push(section); return () => {}; },
    },
    connection: {
      fetch: {
        register(route) { registrations.routes.push(route); return () => {}; },
      },
    },
    tools: { register() { return () => {}; } },
  };
  return { ctx, registrations };
}

function fakeSession({ id = "session-test", messages = [], cwd = "C:/work/project" } = {}) {
  const events = messages.map((message, index) => ({
    type: message.role === "user" ? "user/message" : "assistant/message",
    seq: index + 1,
    time: Date.now(),
    data: { message },
  }));
  return {
    id,
    header: { cwd, origin: "user" },
    seq: events.length,
    surface: { nodes: events.map((event) => event.seq) },
    eventAt(seq) { return events.find((event) => event.seq === seq); },
    deriveEventMessage(event) { return event.data.message; },
    requestContext() { return { provider: "deepseek", model: "deepseek-flash", contextWindow: 128000 }; },
  };
}

function fakeMeter() {
  return {
    measure() {
      return {
        logRevision: 10,
        baseline: { kind: "usage", tokens: 9000, usage: { inputTokens: 9000, outputTokens: 700 } },
        surfaceDeltaTokens: 120,
        totalTokens: 12480,
        surfaceTokens: 11000,
        nodes: [
          { seq: 1, tokens: 7000, heuristicTokens: 6900 },
          { seq: 2, tokens: 4000, heuristicTokens: 3900 },
          { seq: 3, tokens: 1480, heuristicTokens: 1400 },
        ],
      };
    },
    estimateMessage() { return 100; },
  };
}

/* host: skill-autopilot */
const home = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-kit-smoke-"));
const skillBody = (name, description) => `---\nname: ${name}\ndescription: "${description}"\n---\n\n# ${name}\n` + "Правило. ".repeat(300);
for (const [name, description] of [["wow-design", "ui"], ["seo", "seo"]]) {
  fs.mkdirSync(path.join(home, "skills", name), { recursive: true });
  fs.writeFileSync(path.join(home, "skills", name, "SKILL.md"), skillBody(name, description));
}
fs.mkdirSync(path.join(home, "skills", "design-system"), { recursive: true });
fs.writeFileSync(path.join(home, "skills", "design-system", "SKILL.md"), "---\nname: design-system\ndescription: \"UI craft test skill with enough description length\"\nwhenToUse: \"UI work and spacing checks for the test\"\nuser-invocable: true\nautoLoad: true\n---\n\n# Design system\nDESIGN-SYSTEM-AUTOLOAD-MARKER\n");
fs.mkdirSync(path.join(home, ".dsh", "rules"), { recursive: true });
fs.writeFileSync(path.join(home, ".dsh", "rules", "style.md"), "---\nalways: true\n---\n\nPROJECT-RULE-MARKER: use pnpm and 4/8 spacing.\n");
fs.writeFileSync(path.join(home, ".dsh", "rules", "api.md"), "---\npaths: src/api/**, *.ts\n---\n\nAPI-RULE-MARKER: API handlers need validation and tests.\n");
process.env.DSH_HOME = home;

const autopilot = await import(pathToFileURL(path.join(repoRoot, "plugins/dsh-skill-autopilot/index.js")).href);
assert.equal(typeof autopilot.apply, "function");
const autopilotCtx = fakeContext({});
autopilot.apply(autopilotCtx.ctx);
assert.equal(autopilotCtx.registrations.contexts.length, 1, "one prompt context registered");

const route = autopilot.routeMessage("Сделай красивый лендинг для клиники, адаптив и тёмную тему", new Map([["wow-design", 1500], ["seo", 1800], ["context-economy", 900]]), 3);
assert.ok(route.skills.some((skill) => skill.name === "wow-design"), "UI message matches wow-design");
const markup = autopilot.routeMessage(
  "Исправь разметку формы: alt, label, aria и дубли id",
  new Map([["design-system", 900], ["ui-batch", 800], ["seo", 1800]]),
  3,
);
assert.ok(markup.skills.some((skill) => skill.name === "design-system" || skill.name === "ui-batch"), "markup routes to UI QA");
const irrelevant = autopilot.routeMessage("просто расскажи анекдот", new Map([["wow-design", 1500]]), 3);
assert.equal(irrelevant.skills.length, 0, "unrelated message yields no hint");
const contractOnly = autopilotCtx.registrations.contexts[0].text({ agent: { id: "session-contract", session: fakeSession({ id: "session-contract", messages: [{ role: "user", content: [{ type: "text", text: "просто расскажи анекдот" }] }] }) } });
assert.match(contractOnly, /quality-contract/, "quality contract applies even without a skill match");
assert.match(contractOnly, /Референс сначала/, "reference-first policy is always injected");
assert.match(contractOnly, /премиального уровня/, "premium UI bar is always injected");
assert.match(contractOnly, /matrix=full/, "overflow matrix check is always injected");

const hint = autopilotCtx.registrations.contexts[0].text({ agent: { id: "session-test", session: fakeSession({ messages: [{ role: "user", content: [{ type: "text", text: "свёрстай лендинг с seo" }] }] }) } });
assert.match(hint, /skill-autopilot/);
assert.match(hint, /wow-design/);
assert.match(hint, /seo/);
assert.match(hint, /auto-skill name="design-system"/, "compact autoLoad skill is injected automatically");
assert.match(hint, /DESIGN-SYSTEM-AUTOLOAD-MARKER/, "auto-loaded skill body reaches the prompt");

const rulesHint = autopilotCtx.registrations.contexts[0].text({ agent: { id: "session-rules", session: fakeSession({ id: "session-rules", cwd: home, messages: [{ role: "user", content: [{ type: "text", text: "поправь вёрстку" }] }] }) } });
assert.match(rulesHint, /project-rules/, "project rules block is injected");
assert.match(rulesHint, /PROJECT-RULE-MARKER/, "always project rule reaches the prompt");

const apiHint = autopilotCtx.registrations.contexts[0].text({ agent: { id: "session-api", session: fakeSession({ id: "session-api", cwd: home, messages: [{ role: "user", content: [{ type: "text", text: "поправь src/api/users.ts" }] }] }) } });
assert.match(apiHint, /API-RULE-MARKER/, "path-scoped rule loads for a matching file");
const unrelatedHint = autopilotCtx.registrations.contexts[0].text({ agent: { id: "session-unrelated", session: fakeSession({ id: "session-unrelated", cwd: home, messages: [{ role: "user", content: [{ type: "text", text: "просто расскажи анекдот" }] }] }) } });
assert.doesNotMatch(unrelatedHint, /API-RULE-MARKER/, "path-scoped rule does not leak without a matching path");

/* host: token-lab */
const tokenLab = await import(pathToFileURL(path.join(repoRoot, "plugins/dsh-token-lab/lib/index.js")).href);
const messages = [
  { role: "user", content: [{ type: "text", text: "сделай лендинг" }] },
  { role: "assistant", content: [{ type: "text", text: "готово" }] },
  { role: "tool", content: [{ type: "text", text: "file contents" }] },
];
const session = fakeSession({ messages });
const labCtx = fakeContext({
  sessions: { get: () => session, list: () => [session] },
  tokenMeter: fakeMeter(),
});
tokenLab.apply(labCtx.ctx);
assert.equal(labCtx.registrations.routes.length, 2, "report + ping routes");
const reportRoute = labCtx.registrations.routes.find((item) => item.path.endsWith("/report"));
const response = await reportRoute.fetch(new Request("http://localhost" + reportRoute.path, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ type: "client-request", rpcId: "r1", method: "dsh-token-lab/report", payload: {} }),
}));
const payload = await response.json();
assert.equal(payload.result.ok, true, "report route ok");
assert.equal(payload.result.value.totalTokens, 12480);
assert.ok(payload.result.value.groups.length >= 1);

/* host: skills studio */
const skills = await import(pathToFileURL(path.join(repoRoot, "plugins/dsh-gkb-ru-ui/lib/skills.js")).href);
const list = skills.listSkills(home);
assert.equal(list.length, 3);
assert.ok(typeof list[0].tokens === "number");
const read = skills.readSkillContent(home, "wow-design");
assert.ok(read.content.includes("# wow-design"));
assert.ok(Array.isArray(read.resources));
const saved = skills.saveSkillContent(home, "wow-design", read.content + "\n\n## Новое\n- правило\n");
assert.ok(saved.content.includes("## Новое"));
assert.ok(saved.backup && fs.existsSync(saved.backup), "backup written");
const created = skills.createSkill(home, { name: "my-skill", description: "test skill" });
assert.equal(created.directory, "my-skill");
const duplicated = skills.duplicateSkill(home, "my-skill", "my-skill-copy");
assert.equal(duplicated.directory, "my-skill-copy");
assert.match(duplicated.content, /name: my-skill-copy/);
const deleted = skills.deleteSkill(home, "my-skill-copy");
assert.ok(fs.existsSync(deleted.trash));
assert.ok(!fs.existsSync(path.join(home, "skills", "my-skill-copy")));
assert.throws(() => skills.createSkill(home, { name: "Bad Name" }), /kebab-case/);

/* client bundles */
function checkClient(file, expectedId) {
  const code = fs.readFileSync(file, "utf8");
  let registration = null;
  const sandbox = {
    console,
    TextEncoder,
    Response,
    AbortSignal,
    setInterval: () => 0,
    clearInterval() {},
    setTimeout: () => 0,
    clearTimeout() {},
    requestAnimationFrame() {},
    localStorage: { getItem: () => null, setItem() {} },
    sessionStorage: { getItem: () => null, setItem() {} },
    MutationObserver: class { observe() {} disconnect() {} },
    document: { body: { appendChild() {} }, createElement: () => ({ style: {}, remove() {} }), head: { appendChild() {} }, addEventListener() {}, removeEventListener() {}, querySelector: () => null, querySelectorAll: () => [] },
    navigator: { language: "ru-RU", clipboard: { writeText() {} } },
    window: {
      addEventListener() {},
      removeEventListener() {},
      __ModuleLoader__: { load(entry) { registration = entry; } },
    },
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox, { filename: file });
  assert.equal(registration.id, expectedId);
  const stubReact = {
    createElement: () => null,
    Fragment: {},
    useState: () => [null, () => {}],
    useEffect() {},
    useMemo: (fn) => fn(),
    useRef: () => ({ current: null }),
    useSyncExternalStore: () => null,
  };
  const exported = registration.factory((name) => {
    if (name === "react") return stubReact;
    throw new Error("unexpected require: " + name);
  });
  assert.equal(typeof exported.apply, "function");
  const slotRegistrations = [];
  const ctx = {
    effect: (fn) => { fn(); },
    slots: {
      inject(name, callback) { return callback(); },
      register(config, component) { slotRegistrations.push({ config, component }); return () => {}; },
    },
    connection: { rpc: { call: async () => ({ ok: true, value: {} }) } },
    locale: { addLanguage() {}, getSnapshot: () => ({ active: "ru" }), setLocale() {}, register() {}, bind: () => (key) => key },
    remote: { account: {} },
    // Older contexts expose no service lookup: the hub then settles on the
    // menu/overlay integration synchronously, which keeps this stub simple.
    get: undefined,
  };
  exported.apply(ctx);
  assert.ok(slotRegistrations.length >= 1, `${expectedId}: slot registrations`);
  if (expectedId === "dsh-desktop-kit") {
    const diagnostics = sandbox.window.__DSH_DESKTOP_KIT__;
    const packageVersion = JSON.parse(fs.readFileSync(path.join(repoRoot, "package.json"), "utf8")).version;
    assert.equal(diagnostics.version, packageVersion);
    assert.equal(diagnostics.parts.length, 13);
    assert.equal(diagnostics.ready, true);
    /* A registration failure must not take the whole bundle down. */
    assert.doesNotThrow(() => exported.apply({ ...ctx, effect() { throw new Error("slot missing"); } }));
    assert.ok(diagnostics.errors.length > 0, "registration errors are reported");
  }
  slotRegistrations.sandbox = sandbox;
  return slotRegistrations;
}

test("client: combined kit registers", () => {
  const registrations = checkClient(path.join(repoRoot, "client.js"), "dsh-desktop-kit");
  assert.ok(registrations.some((item) => item.config.name === "sidebar.footer.action"));
  assert.ok(registrations.some((item) => item.config.name === "shell.overlay"));
  assert.ok(registrations.some((item) => item.config.name === "conversation.composer.dock" && item.config.id === "peak-guard"));
  assert.ok(registrations.some((item) => item.config.name === "conversation.session.header.utilities" && item.config.id === "peak-guard"));
  assert.ok(!registrations.some((item) => item.config.id === "peak-guard-toast"), "2.23.20 dropped the duplicate toast surface");
  assert.ok(registrations.some((item) => item.config.name === "settings.section" && item.config.id === "mcp-manager"));
  assert.ok(registrations.some((item) => item.config.name === "settings.section" && item.config.id === "dsh-project-agents"));
  assert.ok(registrations.some((item) => item.config.name === "settings.section" && item.config.id === "guardrails" || item.config.id === "dsh-integrations"));
  assert.ok(registrations.some((item) => item.config.name === "conversation.input.left" && item.config.id === "dsh-tools-hub"), "tools hub composer button");
  assert.ok(registrations.some((item) => item.config.name === "sidebar.right.tab.guide.actions" && item.config.id === "dsh-tools-hub"), "tools hub fallback menu row");
  assert.ok(registrations.some((item) => item.config.name === "conversation.input.left" && item.config.id === "dsh-workspace-attach"), "workspace attach composer button");
  assert.ok(registrations.some((item) => item.config.name === "shell.overlay" && item.config.id === "dsh-aurora-palette"), "aurora command palette overlay");
  assert.ok(registrations.some((item) => item.config.name === "conversation.session.header.utilities" && item.config.id === "dsh-aurora-commands"), "aurora header commands trigger");
  assert.ok(registrations.some((item) => item.config.name === "conversation.hero.options" && item.config.id === "dsh-aurora-commands"), "aurora hero commands trigger");
});

test("client: peak-guard corner toast and Chinese holidays", () => {
  const registrations = checkClient(path.join(repoRoot, "client.js"), "dsh-desktop-kit");
  const hook = registrations.sandbox.window.__DSH_PEAK_GUARD__;
  assert.ok(hook, "peak-guard debug hook is exposed");
  hook.preview("2026-02-16T02:00:00.000Z"); // Spring Festival Monday, Beijing holiday
  assert.notEqual(hook.state().mode, "peak", "Chinese holiday must be off-peak");
  hook.preview("2026-11-10T02:00:00.000Z"); // ordinary Tuesday, 09:00–12:00 Beijing
  assert.equal(hook.state().mode, "peak", "ordinary Tuesday inside the UTC window is peak");
  hook.preview("2027-02-08T02:00:00.000Z"); // 2027 Spring Festival Monday
  assert.notEqual(hook.state().mode, "peak", "2027 holiday calendar is embedded");
  hook.clearPreview();
});
test("client: token-lab registers its panel", () => {
  const registrations = checkClient(path.join(repoRoot, "plugins/dsh-token-lab/lib/client.js"), "dsh-token-lab");
  assert.ok(registrations.some((item) => item.config.id === "token-lab-panel"));
});

const failed = results.filter((item) => !item.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
if (failed.length > 0) process.exit(1);
