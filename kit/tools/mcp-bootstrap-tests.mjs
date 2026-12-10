import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const home = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-mcp-bootstrap-"));
process.env.DSH_HOME = home;

const { readBootstrap, runBootstrap, setBootstrap, setBootstrapTrusted } = await import("../plugins/dsh-mcp-manager/lib/bootstrap.js");
const { readGlobalConfig } = await import("../plugins/dsh-mcp-manager/lib/config.js");

assert.equal(readBootstrap().enabled, false, "bootstrap is opt-in");
assert.deepEqual(runBootstrap({ cwd: "C:/work/demo" }).installed, [], "disabled bootstrap does nothing");
assert.deepEqual(readGlobalConfig().mcpServers, {}, "no config written while disabled");

setBootstrap(true);
const first = runBootstrap({ cwd: "C:/work/demo" });
assert.deepEqual(first.installed.sort(), ["github", "memory", "sequential-thinking"]);
const config = readGlobalConfig();
for (const id of first.installed) {
  assert.equal(config.mcpServers[id].trusted, false, `${id} must not be auto-trusted`);
  assert.equal(config.mcpServers[id].enabled, true);
}
assert.equal(config.mcpServers.github.env.GITHUB_TOKEN, "${secret:github.token}");

const second = runBootstrap({ cwd: "C:/work/demo" });
assert.deepEqual(second.installed, [], "bootstrap is idempotent");
assert.equal(second.skipped.length, 3);
assert.ok(fs.existsSync(path.join(home, "mcp.bootstrap.json")));
assert.equal(readBootstrap().enabled, true);
assert.equal(readBootstrap().trusted, false);

const trusted = setBootstrapTrusted(true);
assert.equal(trusted.trusted, true);
assert.equal(readBootstrap().trusted, true);
assert.equal(readGlobalConfig().mcpServers.memory.trusted, true, "explicit bulk trust updates installed servers");
setBootstrapTrusted(false);
assert.equal(readGlobalConfig().mcpServers.memory.trusted, false, "untrust is explicit and reversible");

setBootstrap(false);
assert.equal(readBootstrap().enabled, false);
assert.equal(readGlobalConfig().mcpServers.memory !== undefined, true, "turning bootstrap off keeps servers");

fs.rmSync(home, { recursive: true, force: true });
delete process.env.DSH_HOME;
console.log("mcp-bootstrap tests: OK");
