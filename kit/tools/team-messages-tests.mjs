import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { sendTeamMessage } from "../plugins/dsh-agent-extensions/lib/messages.js";
import { readBoard } from "../plugins/dsh-agent-extensions/lib/board.js";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-messages-"));
fs.mkdirSync(path.join(root, ".dsh", "agents"), { recursive: true });
fs.writeFileSync(path.join(root, ".dsh", "agents", "runs.json"), JSON.stringify([
  { id: "run-a", childId: "child-a", parentId: "parent-1", status: "running" },
  { id: "run-b", childId: "child-b", parentId: "parent-1", status: "running" },
]), "utf8");

const sent = [];
const ctx = {
  get(name) {
    if (name !== "subagents") return undefined;
    return {
      sendMessage: async (sender, target, content) => {
        sent.push({ sender: sender.id, target, text: content[0].text });
        return `msg-${sent.length}`;
      },
    };
  },
};
const child = { id: "child-a", session: { id: "child-a", header: { cwd: root } } };
const lead = { id: "parent-1", session: { id: "parent-1", header: { cwd: root } } };

/* Live path: child → parent. */
const toParent = await sendTeamMessage(ctx, { agent: child }, { to: "parent", text: "found a bug", teamId: "t1" });
assert.equal(toParent.targetId, "parent-1");
assert.equal(toParent.messageId, "msg-1");
assert.equal(toParent.via, "live");
assert.equal(sent[0].target, "parent-1");

/* Live path: lead → member run id. */
const toChild = await sendTeamMessage(ctx, { agent: lead }, { to: "run-b", text: "check auth", teamId: "t1" });
assert.equal(toChild.targetId, "child-b");
assert.equal(toChild.via, "live");
assert.equal(sent[1].target, "child-b");

const board = readBoard(root, { teamId: "t1" });
assert.equal(board.messages.length, 2);
assert.equal(board.messages[0].text, "found a bug");
assert.equal(board.messages[1].to, "child-b");

/* Unknown target: no live hop possible → durable board relay, turn not failed. */
const missing = await sendTeamMessage(ctx, { agent: child }, { to: "missing", text: "who?", teamId: "t1" });
assert.equal(missing.via, "board");
assert.equal(missing.targetId, "missing");
assert.match(missing.note, /no team run/u);
const relayed = readBoard(root, { teamId: "t1" }).messages.at(-1);
assert.equal(relayed.to, "missing");
assert.match(relayed.text, /^\[relay → missing\] who\?/u);

/* Self-target: the live hop is rejected, the board keeps the copy. */
const self = await sendTeamMessage(ctx, { agent: child }, { to: "child-a", text: "self", teamId: "t1" });
assert.equal(self.via, "board");
assert.match(self.note, /yourself/u);

/* Missing subagents service: same relay fallback. */
const noService = { get() { return undefined; } };
const relayedNoService = await sendTeamMessage(noService, { agent: lead }, { to: "parent", text: "no service", teamId: "t1" });
assert.equal(relayedNoService.via, "board");
assert.match(relayedNoService.note, /subagents service is unavailable/u);

/* DSH refuses the live hop (e.g. a settled child): relay and keep both reasons. */
const refusing = { get() { return { async sendMessage() { throw new Error("subagent not found"); } }; } };
const refused = await sendTeamMessage(refusing, { agent: lead }, { to: "run-b", text: "nf", teamId: "t1" });
assert.equal(refused.via, "board");
assert.match(refused.note, /not found/u);

/* Empty text fails before any delivery; oversize text is rejected, not truncated. */
await assert.rejects(() => sendTeamMessage(ctx, { agent: child }, { to: "parent", text: "   " }), /required/u);
await assert.rejects(() => sendTeamMessage(ctx, { agent: child }, { to: "parent", text: "y".repeat(4_001) }), /too long/u);

/* Relay text is capped at the 4000-char board limit, including the prefix. */
const capped = await sendTeamMessage(noService, { agent: lead }, { to: "parent", text: "x".repeat(4_000), teamId: "t1" });
assert.equal(capped.via, "board");
const cappedText = readBoard(root, { teamId: "t1" }).messages.at(-1).text;
assert.equal(cappedText.length, 4_000);
assert.match(cappedText, /^\[relay → parent\] /u);

fs.rmSync(root, { recursive: true, force: true });

/* The team_message TOOL (not only the lib helper) must work through apply(ctx):
 * 2.23.24 fixed an out-of-scope `ctx` that made every live message fail with
 * "ctx is not defined". This mounts the real plugin with a fake Cordis ctx. */
const { apply } = await import("../plugins/dsh-agent-extensions/index.js");
const mountRoot = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-messages-mount-"));
fs.mkdirSync(path.join(mountRoot, ".dsh", "agents"), { recursive: true });
fs.writeFileSync(path.join(mountRoot, ".dsh", "agents", "runs.json"), JSON.stringify([
  { id: "run-a", childId: "child-a", parentId: "parent-1", status: "running" },
  { id: "run-b", childId: "child-b", parentId: "parent-1", status: "running" },
]), "utf8");
const liveSent = [];
const registered = new Map();
const mountCtx = {
  logger: { info() {}, warn() {}, debug() {} },
  effect(fn) { const dispose = fn(); return () => dispose?.(); },
  on() { return () => {}; },
  inject() {},
  get(name) {
    if (name !== "subagents") return undefined;
    return {
      async sendMessage(sender, target, content) {
        liveSent.push({ sender: sender.id, target, text: content[0].text });
        return `live-${liveSent.length}`;
      },
    };
  },
  tools: { register(tool) { registered.set(tool.name, tool); return () => {}; } },
  systemPrompt: { context() {} },
};
const previousHome = process.env.DSH_HOME;
const mountHome = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-messages-home-"));
process.env.DSH_HOME = mountHome;
apply(mountCtx);
const liveTool = registered.get("team_message");
assert.ok(liveTool, "apply() must register the team_message tool");
const liveLead = { id: "parent-1", session: { id: "parent-1", header: { cwd: mountRoot } } };
const liveResult = await liveTool.execute({ action: "send", to: "run-b", text: "live check", teamId: "t1" }, { agent: liveLead });
assert.equal(liveResult.ok, true, `team_message must not fail: ${JSON.stringify(liveResult)}`);
assert.match(liveResult.text, /team_message → child-b/u);
assert.equal(liveSent[0]?.target, "child-b");
assert.equal(readBoard(mountRoot, { teamId: "t1" }).messages.length, 1);
process.env.DSH_HOME = previousHome;
fs.rmSync(mountRoot, { recursive: true, force: true });
fs.rmSync(mountHome, { recursive: true, force: true });

console.log("team messages tests: OK (live, board relay, caps, tool registration)");
