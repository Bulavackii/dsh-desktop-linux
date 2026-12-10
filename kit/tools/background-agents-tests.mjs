import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { cancelRun, listRuns, runProjectAgent } from "../plugins/dsh-agent-extensions/lib/agents.js";
import { loadAgents } from "../plugins/dsh-agent-extensions/lib/project.js";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-background-"));
fs.mkdirSync(path.join(root, ".dsh", "agents"), { recursive: true });
fs.writeFileSync(path.join(root, ".dsh", "agents", "worker.md"), "---\nname: worker\ndescription: test worker\n---\n\nWork.\n", "utf8");
const definition = loadAgents(root, path.join(root, ".dsh"))[0];
const session = { id: "session-parent", header: { cwd: root } };
const exec = { agent: { id: "parent", session }, signal: new AbortController().signal };

let resolveResult;
let disposed = false;
const interrupted = [];
const ctx = {
  logger: { warn() {}, info() {}, debug() {} },
  get(name) {
    if (name !== "subagents") return undefined;
    return {
      list: () => ["spawn"],
      startActivation: async () => ({
        childId: "session-child",
        result: new Promise((resolve) => { resolveResult = resolve; }),
        dispose: async () => { disposed = true; },
      }),
      interrupt: (id, authority) => { interrupted.push({ id, authority }); },
    };
  },
};

const started = await runProjectAgent(ctx, exec, definition, "do it", { background: true });
assert.equal(started.background, true);
assert.equal(started.name, "worker");
let runs = listRuns(root);
assert.equal(runs.length, 1);
assert.equal(runs[0].status, "running");
assert.equal(runs[0].parentId, "session-parent");

resolveResult({ output: [{ type: "text", text: "done" }], stopReason: "completed" });
await new Promise((resolve) => setTimeout(resolve, 20));
runs = listRuns(root);
assert.equal(runs[0].status, "completed");
assert.equal(runs[0].result, "done");
assert.equal(disposed, true);

const pending = await runProjectAgent(ctx, exec, definition, "cancel me", { background: true });
const canceled = await cancelRun(ctx, exec, pending.id);
assert.equal(canceled.canceled, true);
assert.equal(interrupted[0].id, "session-child");
runs = listRuns(root);
assert.equal(runs.find((run) => run.id === pending.id).status, "canceled");

const sensitive = await runProjectAgent(ctx, exec, definition, "use sk-1234567890abcdefgh and token=supersecret", { background: true });
runs = listRuns(root);
const record = runs.find((run) => run.id === sensitive.id);
assert.match(record.task, /\[redacted\]/u);
assert.doesNotMatch(record.task, /supersecret|sk-1234567890/u);
await cancelRun(ctx, exec, sensitive.id);

fs.rmSync(root, { recursive: true, force: true });
console.log("background agents tests: OK");
