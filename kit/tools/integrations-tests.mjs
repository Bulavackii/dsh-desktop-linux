import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { inspectCatalog, installFromCatalog, loadCatalog, syncCatalog } from "../plugins/dsh-integrations/lib/catalog.js";
import { IdeBridge } from "../plugins/dsh-integrations/lib/bridge.js";
import { apply } from "../plugins/dsh-integrations/index.js";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-integrations-"));
const previous = process.env.DSH_HOME;
process.env.DSH_HOME = path.join(root, "home", ".dsh");
const source = path.join(root, "skill");
fs.mkdirSync(source, { recursive: true });
fs.writeFileSync(path.join(source, "SKILL.md"), "# Demo\n", "utf8");
const digest = crypto.createHash("sha256").update(fs.readFileSync(path.join(source, "SKILL.md"))).digest("hex");
const catalogDir = path.join(process.env.DSH_HOME, "marketplace");
fs.mkdirSync(catalogDir, { recursive: true });
fs.writeFileSync(path.join(catalogDir, "catalog.json"), JSON.stringify({ entries: [{ id: "demo", name: "Demo", version: "1.0.0", source, sha256: digest }] }), "utf8");

assert.equal(inspectCatalog(root)[0].installed, false);
const installed = installFromCatalog(root, "demo");
assert.ok(fs.existsSync(path.join(installed.target, "SKILL.md")));
assert.equal(inspectCatalog(root)[0].installed, true);
fs.writeFileSync(path.join(source, "SKILL.md"), "# Demo v2\n", "utf8");
const digest2 = crypto.createHash("sha256").update(fs.readFileSync(path.join(source, "SKILL.md"))).digest("hex");
fs.writeFileSync(path.join(catalogDir, "catalog.json"), JSON.stringify({ entries: [{ id: "demo", source, sha256: digest2 }] }), "utf8");
const reinstalled = installFromCatalog(root, "demo");
assert.ok(reinstalled.backup && fs.existsSync(reinstalled.backup));
fs.writeFileSync(path.join(catalogDir, "catalog.json"), JSON.stringify({ entries: [{ id: "demo", source, sha256: "0".repeat(64) }] }), "utf8");
assert.throws(() => installFromCatalog(root, "demo"), /SHA-256/u);

const remoteCatalog = JSON.stringify({ entries: [{ id: "remote-demo", source, sha256: digest2 }] });
const remoteHash = crypto.createHash("sha256").update(remoteCatalog).digest("hex");
const server = http.createServer((_request, response) => {
  response.writeHead(200, { "content-type": "application/json" });
  response.end(remoteCatalog);
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const remoteUrl = `http://127.0.0.1:${server.address().port}/catalog.json`;
const synced = await syncCatalog(remoteUrl, remoteHash);
assert.equal(synced.count, 1);
assert.equal(loadCatalog(root).some((entry) => entry.id === "remote-demo"), true);
await assert.rejects(() => syncCatalog(remoteUrl, "0".repeat(64)), /SHA-256/u);
await new Promise((resolve) => server.close(resolve));

const bridge = new IdeBridge();
const started = await bridge.start(async () => ({ project: root }));
assert.equal(started.running, true);
const health = await fetch(`${started.url}/health?token=${started.token}`).then((response) => response.json());
assert.equal(health.ok, true);
const unauthorized = await fetch(`${started.url}/health`);
assert.equal(unauthorized.status, 401);
const context = await fetch(`${started.url}/context`, { headers: { authorization: `Bearer ${started.token}` } }).then((response) => response.json());
assert.equal(context.project, root);
await bridge.stop();
const routes = [];
const fake = {
  logger: { warn() {}, info() {} },
  get(name) {
    if (name === "connection") return { fetch: { register: (route) => { routes.push(route); return () => {}; } } };
    return undefined;
  },
  tools: { register: () => () => {} },
  effect(fn) { fn(); },
  inject() { throw new Error("should use direct connection"); },
};
apply(fake);
assert.deepEqual(routes.map((route) => route.path).sort(), [
  "/api/dsh-integrations/bridge-start",
  "/api/dsh-integrations/bridge-stop",
  "/api/dsh-integrations/install",
  "/api/dsh-integrations/status",
  "/api/dsh-integrations/sync",
]);
if (previous === undefined) delete process.env.DSH_HOME; else process.env.DSH_HOME = previous;
fs.rmSync(root, { recursive: true, force: true });
console.log("integrations tests: OK");
