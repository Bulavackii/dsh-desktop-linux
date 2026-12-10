/**
 * DSH 0.2.2-rc.3 compatibility for `project_agent`.
 *
 * rc.3 removed `ctx.subagents.list()` and flattened `startActivation()`: the old
 * nested `request` object (rc.1/rc.2) was replaced by top-level `parent`,
 * `prompt`, `signal`, `cwd` and `agentOptions`. On rc.3 every agent run failed
 * with `no subagent provider is registered` before even reaching DSH.
 *
 * This test mounts `runProjectAgent` against both service shapes and asserts
 * the provider probe plus the exact activation payload.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { runProjectAgent } from "../plugins/dsh-agent-extensions/lib/agents.js";

const definition = {
  name: "researcher",
  body: "Ты исследователь.",
  tools: "read, grep",
  permission: "read-only",
  model: "deepseek-flash",
  effort: "high",
};

const parent = (root) => ({ id: "parent-session", session: { id: "parent-session", header: { cwd: root } } });
const ctxFor = (subagents) => ({
  logger: { info() {}, warn() {}, debug() {} },
  get(name) {
    if (name === "subagents") return subagents;
    if (name === "sessions") return { get: () => undefined };
    return undefined;
  },
});

function projectRoot() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-rc3-compat-"));
  fs.mkdirSync(path.join(root, ".dsh", "agents"), { recursive: true });
  return root;
}

const activationStub = (spec) => ({
  childId: spec.childId,
  result: Promise.resolve({ output: [{ type: "text", text: "RESULT_OK" }], stopReason: "completed" }),
  dispose: async () => {},
});

/* rc.3: getProvider() only, flat activation spec, legacy `request` must not be sent. */
{
  const root = projectRoot();
  const calls = [];
  const spawn = { name: "spawn", capabilities: { depthLimit: true, agentOptions: true }, prepareContinuable() { return Promise.resolve({}); } };
  const subagents = {
    getProvider(name) { return name === "spawn" ? spawn : name === "fork" ? { name: "fork" } : undefined; },
    async startActivation(spec) {
      calls.push(spec);
      assert.equal(spec.request, undefined, "rc.3 flat spec must not carry the legacy request object");
      assert.equal(spec.provider, "spawn");
      assert.equal(spec.delivery, "caller");
      assert.ok(spec.parent && spec.parent.id, "spec.parent is required");
      assert.ok(Array.isArray(spec.prompt) && spec.prompt[0]?.type === "text", "spec.prompt is required");
      assert.ok(spec.signal, "spec.signal is required");
      assert.equal(spec.cwd, root);
      assert.ok(spec.childId, "a reserved childId is required");
      assert.equal(spec.agentOptions?.model, "deepseek-flash");
      return activationStub(spec);
    },
  };
  const result = await runProjectAgent(ctxFor(subagents), { agent: parent(root) }, definition, "rc.3 probe", {});
  assert.equal(result.text, "RESULT_OK");
  assert.equal(calls.length, 1);
  fs.rmSync(root, { recursive: true, force: true });
}

/* rc.1/rc.2: list() still exists, activation keeps the nested request (backward compatibility). */
{
  const root = projectRoot();
  const calls = [];
  const subagents = {
    list() { return ["spawn"]; },
    async startActivation(spec) {
      calls.push(spec);
      assert.ok(spec.request, "legacy compositions must keep the nested request object");
      assert.equal(spec.request.cwd, root);
      assert.equal(spec.request.agentOptions?.model, "deepseek-flash");
      return activationStub(spec);
    },
  };
  const result = await runProjectAgent(ctxFor(subagents), { agent: parent(root) }, definition, "legacy probe", {});
  assert.equal(result.text, "RESULT_OK");
  assert.equal(calls.length, 1);
  fs.rmSync(root, { recursive: true, force: true });
}

/* Neither shape available: the error must be explicit, not a bare DSH failure. */
{
  const root = projectRoot();
  const subagents = {
    getProvider() { return undefined; },
    async startActivation() { throw new Error("must not be called"); },
  };
  await assert.rejects(
    () => runProjectAgent(ctxFor(subagents), { agent: parent(root) }, definition, "no provider", {}),
    /no subagent provider is registered/u,
  );
  fs.rmSync(root, { recursive: true, force: true });
}

/* A completed background run must still persist its transcript: rc.3 disposes
 * the child session before the result settles, so the live session is captured
 * at start time (regression for the silent "transcripts" miss). */
{
  const { loadTranscript } = await import("../plugins/dsh-agent-extensions/lib/transcripts.js");
  const root = projectRoot();
  const sessionEvents = [
    { type: "user/message", data: { content: [{ type: "text", text: "hi from the child" }] } },
    { type: "assistant/message", data: { message: { content: [{ type: "text", text: "done" }] } } },
  ];
  const liveSession = { ownEvents: () => sessionEvents };
  let settle;
  const spawn = { name: "spawn", capabilities: { depthLimit: true, agentOptions: true }, prepareContinuable() { return Promise.resolve({}); } };
  const subagents = {
    getProvider(name) { return name === "spawn" ? spawn : undefined; },
    async startActivation(spec) {
      return {
        childId: spec.childId,
        result: new Promise((resolve) => { settle = resolve; }),
        dispose: async () => {},
      };
    },
  };
  const ctx = {
    logger: { info() {}, warn() {}, debug() {} },
    get(name) {
      if (name === "subagents") return subagents;
      if (name === "agents") return { get: () => ({ id: "child", session: liveSession }) };
      if (name === "sessions") return { get: () => undefined };
      return undefined;
    },
  };
  const started = await runProjectAgent(ctx, { agent: parent(root) }, definition, "background probe", { background: true });
  assert.equal(started.background, true);
  settle({ output: [{ type: "text", text: "RESULT_OK" }], stopReason: "completed" });
  let transcript = null;
  for (let attempt = 0; attempt < 40 && transcript === null; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 25));
    transcript = loadTranscript(root, started.id);
  }
  assert.ok(transcript, "completed background run must write .dsh/agents/transcripts/<run>.json");
  assert.equal(transcript.entries.some((entry) => entry.role === "user" && entry.text.includes("hi from the child")), true);
  const runs = JSON.parse(fs.readFileSync(path.join(root, ".dsh", "agents", "runs.json"), "utf8"));
  assert.equal(runs.find((run) => run.id === started.id)?.status, "completed");
  fs.rmSync(root, { recursive: true, force: true });
}

console.log("rc3 compat tests: OK (flat spec, legacy request, missing provider, background transcript)");
