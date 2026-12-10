import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createCheckpoint, listCheckpoints, restoreCheckpoint } from "../plugins/dsh-agent-extensions/lib/checkpoints.js";
import { registerCommands } from "../plugins/dsh-agent-extensions/lib/commands.js";
import { registerProjectHooks, runCommand } from "../plugins/dsh-agent-extensions/lib/hooks.js";
import { apply as applyExtensions } from "../plugins/dsh-agent-extensions/index.js";
import { runProjectAgent } from "../plugins/dsh-agent-extensions/lib/agents.js";
import { checkChildTool, clearChildPolicy, registerChildPolicyHook, setChildPolicy } from "../plugins/dsh-agent-extensions/lib/policy.js";
import { registerAgentApi } from "../plugins/dsh-agent-extensions/lib/api.js";
import { modeDecision } from "../plugins/dsh-guardrails/lib/modes.js";
import { ensureGlobalScaffold, ensureProjectScaffold, shouldScaffold } from "../plugins/dsh-agent-extensions/lib/scaffold.js";
import { loadAgents, loadCommands, loadHooks, parseFrontmatter } from "../plugins/dsh-agent-extensions/lib/project.js";
import { chooseSwarm } from "../plugins/dsh-agent-extensions/lib/swarm.js";
import { addTask, updateTask } from "../plugins/dsh-agent-extensions/lib/board.js";
import { parseFindings, validateFindings } from "../plugins/dsh-agent-extensions/lib/findings.js";
import { agentOptionsFor, chooseAgentRoute } from "../plugins/dsh-agent-extensions/lib/routing.js";
import { isModelFallback, rolePrompt } from "../plugins/dsh-agent-extensions/lib/agents.js";
import { acquireLock, listLocks, releaseLock } from "../plugins/dsh-agent-extensions/lib/locks.js";
import { applyMcpBootstrap, readSettings, updateSettings } from "../plugins/dsh-agent-extensions/lib/settings.js";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-agent-extensions-"));
const dsh = path.join(root, ".dsh");
fs.mkdirSync(path.join(dsh, "agents"), { recursive: true });
fs.mkdirSync(path.join(dsh, "commands"), { recursive: true });
fs.writeFileSync(
  path.join(dsh, "agents", "reviewer.md"),
  "---\nname: reviewer\ndescription: Review diff\nmodel: deepseek-flash\n---\n\nYou review diffs.\n",
  "utf8",
);
fs.writeFileSync(path.join(dsh, "commands", "deploy.md"), "---\ndescription: Deploy app\n---\n\nDeploy the app.\n", "utf8");
fs.writeFileSync(path.join(dsh, "hooks.json"), JSON.stringify({ hooks: { Stop: [{ command: "node .dsh/stop.mjs" }] } }), "utf8");
fs.writeFileSync(path.join(dsh, "stop.mjs"), "console.error('BLOCK: fix markup'); process.exit(2);\n", "utf8");
fs.writeFileSync(path.join(dsh, "hooks.trusted"), new Date().toISOString(), "utf8");

const parsed = parseFrontmatter("---\nname: x\ndescription: hello\n---\n\nBody\n");
assert.equal(parsed.meta.name, "x");
assert.equal(parsed.body, "Body");

/* Auto-swarm must stay read-only even when a team preset contains a writer. */
const swarmAgents = [
  { name: "coordinator", permission: "read-only" },
  { name: "reviewer", permission: "read-only" },
  { name: "researcher", permission: "read-only" },
  { name: "tester", permission: "workspace-write" },
];
const swarmTeams = [
  { id: "delivery", lead: "coordinator", members: ["tester"] },
  { id: "audit", lead: "coordinator", members: ["reviewer", "researcher"] },
];
const auto = chooseSwarm("security audit: review architecture and tests", swarmTeams, swarmAgents, { threshold: 1, maxAgents: 4 });
assert.equal(auto.swarm, true);
assert.equal(auto.preset, "audit");
assert.ok(auto.members.every((name) => name !== "tester"), "auto-swarm never selects a writer");

/* Structured findings contract. */
const validFindings = {
  verdict: "PASS",
  summary: "Implementation is correct and the tests pass.",
  findings: [{ severity: "low", location: "src/app.js:12", evidence: "npm test: 12 passed", impact: "none", fix: "keep" }],
  tests: [{ command: "npm test", result: "12 passed" }],
  unknowns: [],
};
const valid = validateFindings(validFindings);
assert.equal(valid.ok, true);
assert.equal(valid.value.verdict, "PASS");
assert.equal(parseFindings("```json\n" + JSON.stringify(validFindings) + "\n```").ok, true);
const invalid = validateFindings({ verdict: "DONE", summary: "x", findings: [{ severity: "nope" }] });
assert.equal(invalid.ok, false);
assert.ok(invalid.errors.length >= 2);

/* Model/effort routing. */
const testerRoute = chooseAgentRoute({ name: "tester" }, "run the test suite and report status");
assert.equal(testerRoute.model, "deepseek-flash");
assert.equal(testerRoute.reasoningEffort, "low");
const verifierRoute = chooseAgentRoute({ name: "verifier", model: "deepseek-v4-pro" }, "security audit and architecture review");
assert.equal(verifierRoute.model, "deepseek-v4-pro");
assert.equal(verifierRoute.reasoningEffort, "high");
assert.equal(chooseAgentRoute({ name: "reviewer", effort: "low" }, "review this diff").reasoningEffort, "low");
assert.equal(chooseAgentRoute({ name: "reviewer" }, "quality:max audit").reasoningEffort, "max");
assert.equal(chooseAgentRoute({ name: "tester" }, "security vulnerability audit").model, "deepseek-flash");
assert.equal(chooseAgentRoute({ name: "tester" }, "проверь безопасность и уязвимости").model, "deepseek-flash");
assert.equal(chooseAgentRoute({ name: "tester" }, "security vulnerability audit").reasoningEffort, "high");
assert.equal(chooseAgentRoute({ name: "reviewer" }, "исправь опечатку").reasoningEffort, "low");
assert.equal(chooseAgentRoute({ name: "reviewer" }, "review", { model: "deepseek-v4-pro" }).model, "deepseek-v4-pro");
assert.equal(chooseAgentRoute({ name: "reviewer" }, "review", { effort: "max", model: "deepseek-flash" }).reasoningEffort, "max");
assert.deepEqual(agentOptionsFor({ model: "deepseek-flash", reasoningEffort: "low" }), { model: "deepseek-flash", reasoningEffort: "low" });
assert.equal(isModelFallback(new Error("model deepseek-v4-pro is not available")), true);
assert.equal(isModelFallback(new Error("no such model: pro")), true);
assert.equal(isModelFallback(new Error("network timeout")), false);

/* Global Kit settings. */
const settingsHome = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-kit-settings-"));
const previousHome = process.env.DSH_HOME;
process.env.DSH_HOME = settingsHome;
try {
  assert.equal(readSettings().researchFirst, true);
  assert.equal(readSettings().mcpBootstrap.trusted, false);
  const updated = updateSettings({ researchFirst: false, swarm: { threshold: 2, maxAgents: 3 }, mcpBootstrap: { enabled: true, trusted: true } });
  assert.equal(updated.researchFirst, false);
  assert.equal(updated.swarm.threshold, 2);
  assert.equal(updated.swarm.maxAgents, 3);
  assert.equal(readSettings().researchFirst, false);
  applyMcpBootstrap(true, true);
  assert.equal(JSON.parse(fs.readFileSync(path.join(settingsHome, "mcp.bootstrap.json"), "utf8")).trusted, true);
} finally {
  if (previousHome === undefined) delete process.env.DSH_HOME; else process.env.DSH_HOME = previousHome;
  fs.rmSync(settingsHome, { recursive: true, force: true });
}

/* Board evidence gate. */
const evidenceTask = addTask(root, { teamId: "test", title: "verify evidence", acceptance: "tests pass" });
assert.equal(evidenceTask.task.requiresEvidence, true);
assert.throws(() => updateTask(root, { id: evidenceTask.task.id, status: "done", owner: "tester" }), /evidence/);
const done = updateTask(root, { id: evidenceTask.task.id, status: "done", owner: "tester", evidence: "npm test: 3 passed" });
assert.equal(done.task.status, "done");

/* Permission mode bridge. */
assert.equal(modeDecision({ name: "read-only", sandbox: "read-only" }, { name: "write", arguments: {} }, root)?.kind, "deny");
assert.equal(modeDecision({ name: "read-only", sandbox: "read-only" }, { name: "bash", arguments: { command: "git status" } }, root), null);
assert.equal(modeDecision({ name: "read-only", sandbox: "read-only" }, { name: "bash", arguments: { command: "git push origin main" } }, root)?.kind, "deny");
assert.equal(modeDecision({ name: "workspace-write", sandbox: "workspace-write" }, { name: "write", arguments: { file_path: path.join(root, "outside.txt") } }, path.join(root, "workspace"))?.kind, "ask");
assert.equal(modeDecision({ name: "full", sandbox: "danger-full-access" }, { name: "write", arguments: { file_path: "C:\\outside.txt" } }, root), null);

/* Child allowlist and read-only enforcement. */
setChildPolicy("child-1", { name: "reviewer", tools: "read, grep", permission: "read-only" });
assert.equal(checkChildTool({ agent: { id: "child-1" }, name: "write" })?.kind, "deny");
assert.equal(checkChildTool({ agent: { id: "child-1" }, name: "bash", arguments: { command: "rm -rf src" } })?.kind, "deny");
assert.equal(checkChildTool({ agent: { id: "child-1" }, name: "read" }), null);
assert.equal(checkChildTool({ agent: { id: "child-1" }, name: "bash", arguments: { command: "git status" } })?.kind, "deny");
clearChildPolicy("child-1");
assert.equal(checkChildTool({ agent: { id: "child-1" }, name: "write" }), null);

const apiRoutes = new Map();
const apiCtx = {
  logger: { warn() {}, info() {}, debug() {} },
  get(name) {
    if (name === "sessions") return { list: () => [{ header: { cwd: root } }], get: () => undefined };
    return undefined;
  },
  effect(fn) { return fn(); },
  connection: { fetch: { register(route) { apiRoutes.set(route.path, route); return () => {}; } } },
};
registerAgentApi(apiCtx);
const apiResponse = await apiRoutes.get("/api/dsh-agent-extensions/list").fetch(new Request("http://localhost/api/dsh-agent-extensions/list", {
  method: "POST",
  body: JSON.stringify({ type: "client-request", rpcId: "a1", method: "dsh-agent-extensions/list", payload: {} }),
}));
const apiBody = await apiResponse.json();
assert.equal(apiBody.result.ok, true);
assert.equal(apiBody.result.value.project, root);
assert.equal(apiBody.result.value.agents.some((agent) => agent.name === "reviewer"), true);

const childHandlers = new Map();
const childHook = registerChildPolicyHook({
  logger: { warn() {}, info() {}, debug() {} },
  on(event, handler) { childHandlers.set(event, handler); return () => childHandlers.delete(event); },
});
setChildPolicy("child-2", { name: "planner", tools: "read", permission: "read-only" });
setChildPolicy("child-3", { name: "reviewer", tools: "read, skill, browser_qa", disallowedTools: "write, pwsh", permission: "read-only" });
assert.equal(checkChildTool({ agent: { id: "child-3" }, name: "skill" }), null, "skill allowed for a role that declares it");
assert.equal(checkChildTool({ agent: { id: "child-3" }, name: "write" })?.kind, "deny", "disallowed_tools denies even when permission would allow");
assert.equal(checkChildTool({ agent: { id: "child-3" }, name: "pwsh" })?.kind, "deny", "disallowed_tools denies shell");
const childDecision = await childHandlers.get("tools/pre-execute")({ agent: { id: "child-2" }, name: "edit", arguments: {} }, async () => ({ kind: "allow" }));
assert.equal(childDecision.kind, "deny");
clearChildPolicy("child-2");
childHook.dispose();

const scaffoldHome = path.join(root, "home");
const globalScaffold = ensureGlobalScaffold(scaffoldHome);
assert.ok(fs.existsSync(path.join(scaffoldHome, "mcp.json")));
assert.ok(globalScaffold.created.length >= 1);
assert.equal(ensureGlobalScaffold(scaffoldHome).created.length, 0, "global scaffold is idempotent");
const scaffoldProject = path.join(root, "project");
const scaffoldHomeBefore = process.env.DSH_HOME;
process.env.DSH_HOME = scaffoldHome;
fs.mkdirSync(scaffoldProject, { recursive: true });
fs.writeFileSync(path.join(scaffoldProject, "package.json"), JSON.stringify({ name: "demo", scripts: { test: "node --test" } }), "utf8");
assert.equal(shouldScaffold(scaffoldProject), true);
const projectScaffold = ensureProjectScaffold(scaffoldProject);
assert.equal(projectScaffold.skipped, false);
const verifyConfig = JSON.parse(fs.readFileSync(path.join(scaffoldProject, ".dsh", "verify.json"), "utf8"));
assert.deepEqual(verifyConfig.commands, ["npm test"], "scaffold detects test script");
assert.match(fs.readFileSync(path.join(scaffoldProject, ".dsh", "PROJECT.md"), "utf8"), /Package: demo/u, "scaffold writes project metadata");
for (const file of ["agents", "commands", "hooks.json", "verify.json", "mcp.json", "PROJECT.md", "rules/project.md", ".gitignore", ".kit-scaffold.json"]) {
  assert.ok(fs.existsSync(path.join(scaffoldProject, ".dsh", file)), `scaffold creates ${file}`);
}
assert.equal(fs.existsSync(path.join(scaffoldProject, ".dsh", "hooks.trusted")), false, "scaffold never trusts hooks");
assert.equal(fs.existsSync(path.join(scaffoldProject, ".dsh", "mcp.trusted")), false, "scaffold never trusts MCP");
assert.equal(ensureProjectScaffold(scaffoldProject).created.length, 0, "project scaffold is idempotent");
const provisioned = loadAgents(scaffoldProject, path.join(scaffoldProject, ".dsh"));
assert.equal(provisioned.length, 14, "all 14 role templates are provisioned");
assert.ok(provisioned.every((agent) => agent.tools.split(/[,\s]+/u).includes("skill")), "every role can load skills (global contract)");
assert.ok(provisioned.find((agent) => agent.name === "ui-critic")?.tools.includes("read_image"), "visual critic can inspect screenshots");
assert.ok(provisioned.find((agent) => agent.name === "coordinator")?.tools.includes("list_agents"), "coordinator can inspect the agent tree");
assert.equal(provisioned.length, 14, "auto roles are provisioned");
for (const name of ["ui-critic", "a11y", "cms-ops", "builder", "release-ops", "demo-watch"]) {
  assert.ok(provisioned.some((agent) => agent.name === name), `new role ${name} is provisioned`);
}
const readOnlyBrowser = provisioned.filter((agent) => agent.permission === "read-only" && /\bbrowser_qa\b/u.test(String(agent.tools)));
assert.ok(readOnlyBrowser.length >= 5, "read-only roles can verify UI themselves");
assert.ok(fs.existsSync(path.join(scaffoldProject, ".dsh", "teams", "web-accept.json")), "web-accept preset is provisioned");
assert.ok(fs.existsSync(path.join(scaffoldProject, ".dsh", "teams", "web-build.json")), "web-build preset is provisioned");
assert.ok(fs.existsSync(path.join(scaffoldProject, ".dsh", "teams", "ops.json")), "ops preset is provisioned");
assert.match(fs.readFileSync(path.join(scaffoldProject, ".dsh", "rules", "design.md"), "utf8"), /always: true/u, "design rules template is provisioned");
assert.ok(fs.existsSync(path.join(scaffoldProject, ".dsh", "teams", "review.json")));
assert.ok(fs.existsSync(path.join(scaffoldProject, ".dsh", "swarm.json")));
assert.equal(shouldScaffold(root), true);

const detected = path.join(root, "detected");
fs.mkdirSync(path.join(detected, ".git"), { recursive: true });
fs.writeFileSync(path.join(detected, ".git", "config"), "[remote \"origin\"]\n  url = https://github.com/example/demo.git\n", "utf8");
fs.writeFileSync(path.join(detected, "package.json"), JSON.stringify({ dependencies: { pg: "^8.0.0" } }), "utf8");
ensureProjectScaffold(detected);
const detectedMcp = JSON.parse(fs.readFileSync(path.join(detected, ".dsh", "mcp.json"), "utf8"));
assert.deepEqual(detectedMcp.mcpServers, {}, "deprecated MCP commands are not auto-created");
const suggestions = JSON.parse(fs.readFileSync(path.join(detected, ".dsh", "mcp.suggestions.json"), "utf8"));
assert.deepEqual(suggestions.suggestions.map((item) => item.id).sort(), ["github", "postgres"]);
assert.match(suggestions.suggestions[0].docs, /github\.com/u);
assert.match(suggestions.suggestions[1].docs, /postgres-mcp/u);

const optOut = path.join(root, "opt-out");
fs.mkdirSync(path.join(optOut, ".dsh"), { recursive: true });
fs.writeFileSync(path.join(optOut, ".dsh", "kit.json"), JSON.stringify({ provision: false }), "utf8");
assert.equal(ensureProjectScaffold(optOut).skipped, true);
assert.equal(fs.existsSync(path.join(optOut, ".dsh", "agents", "reviewer.md")), false);

const agents = loadAgents(root, dsh);
fs.writeFileSync(
  path.join(dsh, "agents", "custom.md"),
  "---\nname: custom\ndescription: custom role\npermission: read-only\ntools: read, skill\nmax_turns: 7\nskills: code-review-checklist, web-research\nisolation: worktree\n---\n\nCustom role.\n",
  "utf8",
);
const custom = loadAgents(root, dsh).find((agent) => agent.name === "custom");
assert.equal(custom.maxTurns, 7);
assert.equal(custom.skills, "code-review-checklist, web-research");
assert.equal(custom.isolation, "worktree");
assert.match(rolePrompt(custom), /Turn budget \(advisory\): 7/u);
assert.match(rolePrompt(custom), /code-review-checklist/u);
assert.equal(agents.length, 1);
assert.equal(agents[0].name, "reviewer");
assert.equal(agents[0].model, "deepseek-flash");
const commands = loadCommands(root, dsh);
assert.equal(commands.length, 1);
assert.equal(commands[0].name, "deploy");
const hooks = loadHooks(root, dsh);
assert.equal(hooks.trusted, true);
assert.equal(hooks.hooks.Stop.length, 1);

const result = await runCommand({ command: "node -e \"process.exit(2)\"" }, { test: true }, root, "s");
assert.equal(result.code, 2);

const stopped = [];
const handlers = new Map();
const hookCtx = {
  logger: { warn() {}, info() {}, debug() {} },
  on(event, handler) {
    handlers.set(event, handler);
    return () => handlers.delete(event);
  },
};
const registration = registerProjectHooks(hookCtx);
const agent = {
  id: "s1",
  session: { header: { cwd: root } },
  steer(message) {
    stopped.push(message);
  },
};
await handlers.get("agent/turn-stopping")({ agent, turn: 1 });
assert.equal(stopped.length, 1, "Stop hook exit 2 steers instead of closing");
assert.match(stopped[0].content[0].text, /BLOCK: fix markup/u);
registration.dispose();

const registered = new Map();
const commandCtx = {
  logger: { warn() {}, info() {}, debug() {} },
  commands: { register(definition) { registered.set(definition.name, definition); return () => {}; } },
  get(name) {
    if (name === "agents") return { currentInitiator: () => ({ id: "s1", session: { header: { cwd: root } } }) };
    return undefined;
  },
};
registerCommands(commandCtx);
for (const name of ["init", "doctor", "verify", "hooks", "checkpoint", "rewind", "project", "instructions"]) {
  assert.ok(registered.has(name), `/${name} is registered`);
}
const init = registered.get("init").handler({ rawInput: "--force" });
assert.match(init.text, /Создано/u);
assert.ok(fs.existsSync(path.join(dsh, "PROJECT.md")));
const doctor = registered.get("doctor").handler({ rawInput: "" });
assert.match(doctor.text, /Agents: .*reviewer/u);
assert.match(doctor.text, /Hooks: trusted/u);
assert.match(doctor.text, /Instructions:/u);
assert.match(doctor.text, /Locks:/u);
assert.match(doctor.text, /Quality:/u);
const health = registered.get("project").handler({ rawInput: "health" });
assert.match(health.text, /Project:/u);
const instructionCheck = registered.get("instructions").handler({ rawInput: "check" });
assert.match(instructionCheck.text, /Instructions:/u);
const projectList = registered.get("project").handler({ rawInput: "list" });
assert.match(projectList.text, /\/project deploy/u);

/* The plugin applies with the real DSH service shapes and registers its tool. */
const appliedTools = [];
const appliedCommands = new Map();
const appliedHandlers = new Map();
process.env.DSH_HOME = scaffoldHome;
const applyCtx = {
  logger: { warn() {}, info() {}, debug() {} },
  tools: { register(tool) { appliedTools.push(tool); return () => {}; } },
  systemPrompt: { context() {} },
  commands: { register(definition) { appliedCommands.set(definition.name, definition); return () => {}; } },
  effect(fn) { const dispose = fn(); return typeof dispose === "function" ? dispose : () => {}; },
  on(event, handler) { appliedHandlers.set(event, handler); return () => {}; },
  inject(services, callback) {
    if (services.includes("commands")) callback({ commands: this.commands, get: this.get, logger: this.logger });
  },
  get(name) {
    if (name === "agents") return { currentInitiator: () => ({ id: "s1", session: { header: { cwd: root } } }) };
    return undefined;
  },
};
applyExtensions(applyCtx);
assert.equal(appliedTools[0].name, "project_agent");
assert.ok(appliedTools.every((tool) => tool.output?.schema && typeof tool.output.render === "function"), "every agent tool has an output contract");
assert.ok(appliedCommands.has("init"), "apply registers built-in commands");
assert.ok(appliedHandlers.has("agent/turn-stopping"), "apply registers lifecycle hooks");

const autoProject = path.join(root, "auto-project");
fs.mkdirSync(autoProject, { recursive: true });
fs.writeFileSync(path.join(autoProject, "package.json"), JSON.stringify({ name: "auto" }), "utf8");
await appliedHandlers.get("agent/created")({ agent: { session: { header: { cwd: autoProject } } } });
assert.ok(fs.existsSync(path.join(autoProject, ".dsh", "PROJECT.md")), "agent/created scaffolds the project");

/* Project agents run through the subagents service and return only their text. */
const child = await runProjectAgent(
  {
    get(name) {
      if (name !== "subagents") return undefined;
      return {
        list: () => ["spawn"],
        startActivation: async () => ({
          result: Promise.resolve({ output: [{ type: "text", text: "child result" }], stopReason: "completed" }),
          dispose: async () => {},
        }),
      };
    },
  },
  { agent: { id: "parent", session: { header: { cwd: root } } }, signal: new AbortController().signal },
  agents[0],
  "review this",
);
assert.equal(child.text, "child result");

/* Checkpoints must not move HEAD or the user's index. */
const repo = path.join(root, "repo");
fs.mkdirSync(repo, { recursive: true });
const git = (args, allowFail = false) => {
  const out = spawnSync("git", args, { cwd: repo, encoding: "utf8", windowsHide: true });
  if (!allowFail && out.status !== 0) throw new Error(out.stderr || out.stdout);
  return out;
};
git(["init"]);
git(["config", "user.email", "test@example.com"]);
git(["config", "user.name", "Test"]);
fs.writeFileSync(path.join(repo, "index.html"), "<h1>v1</h1>\n", "utf8");
git(["add", "."]);
git(["commit", "-m", "v1"]);
fs.writeFileSync(path.join(repo, "index.html"), "<h1>v2</h1>\n", "utf8");
git(["add", "index.html"]);
const head = git(["rev-parse", "HEAD"]).stdout.trim();
const staged = git(["diff", "--cached", "--name-only"]).stdout.trim();
const checkpoint = createCheckpoint({ cwd: repo, label: "test", home: root });
assert.match(checkpoint.id, /^cp-/u);
assert.equal(git(["rev-parse", "HEAD"]).stdout.trim(), head, "checkpoint does not move HEAD");
assert.equal(git(["diff", "--cached", "--name-only"]).stdout.trim(), staged, "checkpoint keeps the user's index");
assert.ok(listCheckpoints({ cwd: repo, home: root }).some((item) => item.id === checkpoint.id));
git(["reset", "--hard", "HEAD"]);
fs.writeFileSync(path.join(repo, "index.html"), "<h1>v3</h1>\n", "utf8");
restoreCheckpoint({ cwd: repo, id: checkpoint.id, home: root });

/* Writer locks: second owner is refused, owner can release, list is bounded. */
const lockRoot = path.join(root, "lock-project");
fs.mkdirSync(lockRoot, { recursive: true });
const firstLock = acquireLock({ cwd: lockRoot, owner: "session-a", home: root });
assert.equal(firstLock.ok, true);
const secondLock = acquireLock({ cwd: lockRoot, owner: "session-b", home: root });
assert.equal(secondLock.ok, false, "second writer is refused");
assert.equal(secondLock.holder.owner, "session-a");
assert.equal(releaseLock({ cwd: lockRoot, owner: "session-b", home: root }).ok, false, "foreign owner cannot release");
assert.equal(releaseLock({ cwd: lockRoot, owner: "session-a", home: root }).released, true);
assert.equal(acquireLock({ cwd: lockRoot, owner: "session-b", home: root }).ok, true, "after release another owner can acquire");
assert.ok(listLocks({ home: root }).some((lock) => lock.root === lockRoot));
releaseLock({ cwd: lockRoot, owner: "session-b", home: root });

/* Expired lock is stealable; same owner only refreshes its own lock. */
const staleLock = acquireLock({ cwd: lockRoot, owner: "session-c", ttlMs: 10, home: root });
assert.equal(staleLock.ok, true);
await new Promise((resolve) => setTimeout(resolve, 40));
const stolenLock = acquireLock({ cwd: lockRoot, owner: "session-d", home: root });
assert.equal(stolenLock.ok, true, "expired lock can be stolen");
assert.equal(stolenLock.lock.owner, "session-d");
releaseLock({ cwd: lockRoot, owner: "session-d", home: root });
releaseLock({ cwd: lockRoot, owner: "session-c", home: root });

/* Non-git folders get file snapshots instead of failing. */
const plain = path.join(root, "plain");
fs.mkdirSync(plain, { recursive: true });
fs.writeFileSync(path.join(plain, "note.txt"), "v1\n", "utf8");
fs.writeFileSync(path.join(plain, ".env"), "SECRET=1\n", "utf8");
const fileCheckpoint = createCheckpoint({ cwd: plain, label: "plain", home: root });
assert.equal(fileCheckpoint.kind, "files");
assert.equal(fileCheckpoint.files, 1, "file checkpoint skips .env");
assert.ok(listCheckpoints({ cwd: plain, home: root }).some((item) => item.id === fileCheckpoint.id));
fs.writeFileSync(path.join(plain, "note.txt"), "v2\n", "utf8");
fs.writeFileSync(path.join(plain, "later.txt"), "keep\n", "utf8");
restoreCheckpoint({ cwd: plain, id: fileCheckpoint.id, home: root });
assert.equal(fs.readFileSync(path.join(plain, "note.txt"), "utf8"), "v1\n", "file checkpoint restores content");
assert.equal(fs.existsSync(path.join(plain, "later.txt")), true, "file checkpoint never deletes newer files");
assert.match(fs.readFileSync(path.join(repo, "index.html"), "utf8"), /v2/u);

console.log("agent extensions tests: OK");
if (scaffoldHomeBefore === undefined) delete process.env.DSH_HOME; else process.env.DSH_HOME = scaffoldHomeBefore;
fs.rmSync(root, { recursive: true, force: true });




