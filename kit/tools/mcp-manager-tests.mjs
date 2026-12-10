import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { McpClient } from "../plugins/dsh-mcp-manager/lib/client.js";
import { loadConfig, writeTemplate, upsertGlobalServer } from "../plugins/dsh-mcp-manager/lib/config.js";
import { McpManager } from "../plugins/dsh-mcp-manager/lib/manager.js";
import { apply as applyMcp } from "../plugins/dsh-mcp-manager/index.js";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-mcp-manager-"));
const home = path.join(root, "home");
const project = path.join(root, "project");
fs.mkdirSync(path.join(home), { recursive: true });
fs.mkdirSync(path.join(project, ".dsh"), { recursive: true });
const serverFile = path.join(root, "fake-server.mjs");
fs.writeFileSync(
  serverFile,
  `import { createInterface } from "node:readline";\n` +
    `import fs from "node:fs";\n` +
    `const rl = createInterface({ input: process.stdin });\n` +
    `const send = (msg) => process.stdout.write(JSON.stringify(msg) + "\\n");\n` +
    `rl.on("line", (line) => {\n` +
    `  let msg; try { msg = JSON.parse(line); } catch { return; }\n` +
    `  if (msg.id === "roots-test" && msg.result) return fs.writeFileSync(process.env.ROOTS_OUT, JSON.stringify(msg.result));\n` +
    `  if (msg.method === "notifications/initialized") return send({ jsonrpc: "2.0", id: "roots-test", method: "roots/list" });\n` +
    `  if (msg.method === "initialize") return send({ jsonrpc: "2.0", id: msg.id, result: { protocolVersion: "2025-06-18", capabilities: { tools: {}, resources: {}, prompts: {} }, serverInfo: { name: "fake", version: "1.0.0" } } });\n` +
    `  if (msg.method === "tools/list") return send({ jsonrpc: "2.0", id: msg.id, result: { tools: [{ name: "echo", description: "echo", inputSchema: { type: "object", properties: { text: { type: "string" } } } }] } });\n` +
    `  if (msg.method === "tools/call") return send({ jsonrpc: "2.0", id: msg.id, result: { content: [{ type: "text", text: "echo:" + (msg.params.arguments?.text ?? "") }] } });\n` +
    `  if (msg.method === "resources/list") return send({ jsonrpc: "2.0", id: msg.id, result: { resources: [{ uri: "test://schema", name: "schema" }] } });\n` +
    `  if (msg.method === "resources/read") return send({ jsonrpc: "2.0", id: msg.id, result: { contents: [{ uri: msg.params.uri, text: "schema body" }] } });\n` +
    `  if (msg.method === "prompts/list") return send({ jsonrpc: "2.0", id: msg.id, result: { prompts: [{ name: "review", description: "review diff", arguments: [{ name: "target", description: "what to review", required: true }] }] } });\n` +
    `  if (msg.method === "prompts/get") return send({ jsonrpc: "2.0", id: msg.id, result: { description: "review", messages: [{ role: "user", content: { type: "text", text: "review:" + (msg.params.arguments?.target ?? "") } }] } });\n` +
    `});\n`,
  "utf8",
);

const rootsFile = path.join(root, "roots.json");
const config = {
  id: "fake",
  command: process.execPath,
  args: [serverFile],
  env: { ROOTS_OUT: rootsFile },
  headers: {},
  timeoutMs: 10_000,
  trusted: true,
  enabled: true,
  scope: "test",
  onServerRequest: (message) => message.method === "roots/list"
    ? { roots: [{ uri: "file:///tmp/project", name: "project" }] }
    : Promise.reject(Object.assign(new Error("unsupported"), { code: -32601 })),
};

const client = await new McpClient(config, { warn() {} }).connect();
for (let i = 0; i < 50 && !fs.existsSync(rootsFile); i += 1) await new Promise((resolve) => setTimeout(resolve, 20));
assert.equal(JSON.parse(fs.readFileSync(rootsFile, "utf8")).roots[0].name, "project");
const tools = await client.listTools();
assert.equal(tools[0].name, "echo");
const result = await client.callTool("echo", { text: "hi" });
assert.equal(result.content[0].text, "echo:hi");
const resources = await client.listResources();
assert.equal(resources[0].uri, "test://schema");
const resource = await client.readResource("test://schema");
assert.equal(resource.contents[0].text, "schema body");
const prompts = await client.listPrompts();
assert.equal(prompts[0].name, "review");
const prompt = await client.getPrompt("review", { target: "diff" });
assert.equal(prompt.messages[0].content.text, "review:diff");
await client.close();

process.env.DSH_HOME = home;
const globalFile = path.join(home, "mcp.json");
fs.writeFileSync(globalFile, JSON.stringify({ mcpServers: { fake: { command: process.execPath, args: [serverFile], trusted: true }, off: { command: "x", trusted: false, enabled: false } } }), "utf8");
fs.writeFileSync(path.join(project, ".dsh", "mcp.json"), JSON.stringify({ mcpServers: { local: { command: "node", trusted: true } } }), "utf8");
const loaded = loadConfig({ cwd: project });
assert.equal(loaded.servers.length, 3);
assert.equal(loaded.servers.find((item) => item.id === "fake").scope, "global");
assert.equal(loaded.servers.find((item) => item.id === "local").scope, "project");
upsertGlobalServer("saved", { command: process.execPath, args: [serverFile], env: { TOKEN: "${secret:saved.TOKEN}" }, trusted: true }, { "saved.TOKEN": "secret-value" });
const saved = loadConfig({ cwd: project }).servers.find((item) => item.id === "saved");
assert.equal(saved.env.TOKEN, "secret-value");
assert.match(fs.readFileSync(path.join(home, "mcp.secrets.json"), "utf8"), /secret-value/u);
const template = writeTemplate(path.join(home, "template.json"));
assert.equal(template.created, true);

const registered = [];
const ctx = {
  logger: { warn() {}, info() {}, debug() {} },
  tools: { register(definition) { registered.push(definition); return () => {}; } },
};
const manager = new McpManager(ctx);
const record = await manager.connect(config);
assert.equal(record.tools.length, 1);
const managerPrompts = await manager.prompts("fake");
assert.equal(managerPrompts[0].name, "review");
const managerPrompt = await manager.prompt("fake", "review", { target: "diff" });
assert.equal(managerPrompt.messages[0].content.text, "review:diff");
manager.registerTools();
assert.equal(registered[0].name, "mcp__fake__echo");
const toolResult = await registered[0].execute({ text: "tool" }, {});
assert.equal(toolResult.ok, true);
assert.match(toolResult.text, /echo:tool/u);
assert.equal((await manager.resources("fake"))[0].uri, "test://schema");
await manager.close();

const commands = new Map();
const routes = new Map();
const disposers = [];
const applyCtx = {
  logger: { warn() {}, info() {}, debug() {} },
  tools: { register() { return () => {}; } },
  connection: { fetch: { register(route) { routes.set(route.path, route); return () => {}; } } },
  effect(fn) { const dispose = fn(); if (typeof dispose === "function") disposers.push(dispose); return typeof dispose === "function" ? dispose : () => {}; },
  inject(services, callback) {
    if (services.includes("commands")) callback({ commands: { register(definition) { commands.set(definition.name, definition); } }, logger: this.logger });
  },
};
applyMcp(applyCtx);
assert.ok(commands.has("mcp"), "apply registers /mcp");
assert.ok(routes.has("/api/dsh-mcp-manager/status"), "apply registers the Settings status route");
const statusRoute = routes.get("/api/dsh-mcp-manager/status");
const statusResponse = await statusRoute.fetch(new Request("http://localhost/api/dsh-mcp-manager/status", {
  method: "POST",
  body: JSON.stringify({ type: "client-request", rpcId: "r1", method: "dsh-mcp-manager/status", payload: {} }),
}));
const statusBody = await statusResponse.json();
assert.equal(statusBody.result.ok, true);
assert.ok(Array.isArray(statusBody.result.value.servers));

const saveRoute = routes.get("/api/dsh-mcp-manager/save");
const saveResponse = await saveRoute.fetch(new Request("http://localhost/api/dsh-mcp-manager/save", {
  method: "POST",
  body: JSON.stringify({
    type: "client-request",
    rpcId: "r2",
    method: "dsh-mcp-manager/save",
    payload: { id: "saved-ui", transport: "stdio", command: process.execPath, args: [serverFile], trusted: true },
  }),
}));
const saveBody = await saveResponse.json();
assert.equal(saveBody.result.ok, true);
assert.ok(saveBody.result.value.servers.some((server) => server.id === "saved-ui"));

for (const dispose of disposers.reverse()) {
  try { await dispose(); } catch { /* best effort */ }
}

console.log("mcp manager tests: OK"); process.exit(0);
fs.rmSync(root, { recursive: true, force: true });
