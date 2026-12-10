import assert from "node:assert/strict";
import http from "node:http";
import { McpClient } from "../plugins/dsh-mcp-manager/lib/client.js";

let held;
let callId;
let samplingSeen = false;
const server = http.createServer((request, response) => {
  let body = "";
  request.on("data", (chunk) => { body += chunk; });
  request.on("end", () => {
    const message = JSON.parse(body || "{}"); console.error("[server]", message.method || message.id, Boolean(message.result));
    if (message.method === "initialize") {
      response.writeHead(200, { "content-type": "text/event-stream", "mcp-session-id": "sess-1" });
      response.end(`event: message\ndata: ${JSON.stringify({ jsonrpc: "2.0", id: message.id, result: { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "http-fake", version: "1.0.0" } } })}\n\n`);
      return;
    }
    if (message.method === "notifications/initialized") {
      response.writeHead(202);
      response.end();
      return;
    }
    if (message.method === "tools/call") {
      held = response;
      callId = message.id;
      response.writeHead(200, { "content-type": "text/event-stream" });
      response.write(`event: message\ndata: ${JSON.stringify({ jsonrpc: "2.0", id: "sampling-1", method: "sampling/createMessage", params: { messages: [{ role: "user", content: { type: "text", text: "hello" } }], maxTokens: 10 } })}\n\n`);
      return;
    }
    if (message.id === "sampling-1" && message.result) {
      samplingSeen = true;
      held.end(`event: message\ndata: ${JSON.stringify({ jsonrpc: "2.0", id: callId, result: { content: [{ type: "text", text: "tool-ok" }] } })}\n\n`);
      return;
    }
    response.writeHead(400);
    response.end();
  });
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const port = server.address().port;
console.error("[test] connect"); const client = await new McpClient({
  id: "http-fake",
  url: `http://127.0.0.1:${port}/mcp`,
  timeoutMs: 5000,
  sampling: true,
  trusted: true,
  onServerRequest: async (message) => {
    assert.equal(message.method, "sampling/createMessage");
    return { role: "assistant", content: { type: "text", text: "sampled" }, model: "fake" };
  },
}, { warn() {} }).connect();
console.error("[test] connected", client.connected); const result = await client.callTool("echo", { text: "x" });
assert.equal(result.content[0].text, "tool-ok");
assert.equal(samplingSeen, true);
await client.close();
await new Promise((resolve) => server.close(resolve));
console.log("mcp http server-request tests: OK");
