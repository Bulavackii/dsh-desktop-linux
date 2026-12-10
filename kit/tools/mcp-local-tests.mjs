import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const home = fs.mkdtempSync(path.join(os.tmpdir(), "mcp-local-test-"));
process.env.DSH_HOME = home;

const { addLocalServer } = await import("../plugins/dsh-mcp-manager/index.js");
const { readGlobalConfig, removeGlobalServer } = await import("../plugins/dsh-mcp-manager/lib/config.js");

const file = addLocalServer({ id: "imagegen", command: "C:/AI/python.exe", args: ["C:/AI/mcp_server.py"] });
assert.ok(fs.existsSync(file));
const config = JSON.parse(fs.readFileSync(file, "utf8"));
assert.equal(config.mcpServers.imagegen.command, "C:/AI/python.exe");
assert.deepEqual(config.mcpServers.imagegen.args, ["C:/AI/mcp_server.py"]);
assert.equal(config.mcpServers.imagegen.enabled, false);
assert.equal(config.mcpServers.imagegen.trusted, false);
assert.ok(config.mcpServers.imagegen.timeoutMs >= 600000);

removeGlobalServer("imagegen");
assert.equal(Object.keys(readGlobalConfig().mcpServers ?? {}).length, 0);

assert.throws(() => addLocalServer({ id: "", command: "x" }));
assert.throws(() => addLocalServer({ id: "x", command: "" }));

fs.rmSync(home, { recursive: true, force: true });
console.log("mcp local server tests: OK");
