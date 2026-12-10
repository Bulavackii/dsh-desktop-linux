import assert from "node:assert/strict";
import { runSampling } from "../plugins/dsh-mcp-manager/lib/sampling.js";

let approvalOutcome = "allowed-once";
let seen = null;
const agent = { id: "agent-1", session: { id: "session-1", requestHeader: () => ({ config: { provider: "deepseek", model: "deepseek-chat" } }) } };
const ctx = {
  get(name) {
    if (name === "agents") return { currentInitiator: () => agent };
    if (name === "approval") {
      return {
        request: async (request) => {
          seen = request;
          return approvalOutcome;
        },
      };
    }
    if (name === "llm") {
      return {
        async *stream(options) {
          seen = { ...seen, llm: options };
          yield { type: "text-delta", text: "Hel" };
          yield { type: "block-end", index: 0, block: { type: "text", text: "lo" } };
          yield { type: "finish", reason: { kind: "stop" } };
        },
      };
    }
    return undefined;
  },
};

const server = { id: "srv", sampling: true };
const result = await runSampling(ctx, server, {
  messages: [{ role: "user", content: { type: "text", text: "Write a haiku" } }],
  maxTokens: 5000,
});
assert.equal(result.role, "assistant");
assert.equal(result.content.text, "Hello");
assert.equal(result.model, "deepseek/deepseek-chat");
assert.equal(seen.toolName, "mcp_sampling");
assert.match(seen.displayReason.en, /Write a haiku/u);
assert.equal(seen.llm.maxTokens, 1024);
assert.equal(seen.llm.tools, undefined);

approvalOutcome = "rejected";
await assert.rejects(() => runSampling(ctx, server, { messages: [] }), /rejected/u);
await assert.rejects(() => runSampling(ctx, { id: "srv" }, { messages: [] }), /disabled/u);
approvalOutcome = "allowed-once";
await assert.rejects(() => runSampling(ctx, server, { messages: [], tools: [{ name: "x" }] }), /tools/u);

console.log("mcp sampling tests: OK");
