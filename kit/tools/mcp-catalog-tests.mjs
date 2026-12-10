import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const home = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-mcp-catalog-"));
process.env.DSH_HOME = home;

const { CATALOG, catalogText, installCatalog, listCatalog } = await import("../plugins/dsh-mcp-manager/lib/catalog.js");
const { readGlobalConfig } = await import("../plugins/dsh-mcp-manager/lib/config.js");

assert.equal(CATALOG.length >= 4, true);
assert.equal(listCatalog().some((entry) => entry.id === "filesystem"), true);
assert.match(catalogText("C:/work/demo"), /MCP marketplace/);
assert.match(catalogText("C:/work/demo"), /mcp install/);

const installed = installCatalog("filesystem", { cwd: "C:/work/demo" });
const config = readGlobalConfig();
assert.equal(config.mcpServers.filesystem.trusted, false, "marketplace install is not trusted by default");
assert.equal(config.mcpServers.filesystem.enabled, true);
assert.ok(config.mcpServers.filesystem.args.includes(path.resolve("C:/work/demo")), "cwd is resolved for the current platform");
assert.equal(installed.entry.id, "filesystem");

assert.throws(() => installCatalog("filesystem", { cwd: "C:/work/demo" }), /уже установлен/);
installCatalog("filesystem", { cwd: "C:/work/demo", force: true });
assert.throws(() => installCatalog("unknown-server"), /unknown id/);

const memory = installCatalog("memory", { cwd: "C:/work/demo" });
assert.equal(memory.server.env.MEMORY_FILE_PATH.includes("mcp-memory.json"), true);
const github = installCatalog("github", { cwd: "C:/work/demo" });
assert.equal(github.tokenRequired, true);
assert.equal(github.server.env.GITHUB_TOKEN, "${secret:github.token}");
assert.equal(JSON.stringify(github.server).includes("ghp_"), false, "no token value is written");

fs.rmSync(home, { recursive: true, force: true });
delete process.env.DSH_HOME;
console.log("mcp-catalog tests: OK");
