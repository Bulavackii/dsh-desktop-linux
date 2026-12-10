import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { listRuns, runProjectTeam } from "../plugins/dsh-agent-extensions/lib/agents.js";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-team-"));
fs.mkdirSync(path.join(root, ".dsh", "agents"), { recursive: true });
fs.writeFileSync(path.join(root, ".dsh", "agents", "reviewer.md"), "---\nname: reviewer\npermission: read-only\n---\nReview.\n", "utf8");
fs.writeFileSync(path.join(root, ".dsh", "agents", "researcher.md"), "---\nname: researcher\npermission: read-only\n---\nResearch.\n", "utf8");
const definitions = [
  { name: "reviewer", body: "Review.", permission: "read-only" },
  { name: "researcher", body: "Research.", permission: "read-only" },
];
const session = { id: "session-parent", header: { cwd: root } };
const exec = { agent: { id: "parent", session }, signal: undefined };
let started = 0;
const ctx = {
  logger: { warn() {}, info() {}, debug() {} },
  get(name) {
    if (name !== "subagents") return undefined;
    return {
      list: () => ["spawn"],
      startActivation: async () => {
        started += 1;
        return {
          childId: `child-${started}`,
          result: new Promise(() => {}),
          dispose: async () => {},
        };
      },
      interrupt: () => {},
    };
  },
};

const results = await runProjectTeam(ctx, exec, definitions, "audit the diff");
assert.equal(results.length, 2);
assert.equal(results.every((result) => result.ok), true);
assert.equal(started, 2);
const runs = listRuns(root);
assert.equal(runs.length, 2);
assert.deepEqual(runs.map((run) => run.name).sort(), ["researcher", "reviewer"]);
assert.equal(runs.every((run) => run.status === "running"), true);

fs.rmSync(root, { recursive: true, force: true });
console.log("team agents tests: OK");
