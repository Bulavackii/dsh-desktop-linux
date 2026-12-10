import assert from "node:assert/strict";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { installFromCatalog, loadCatalog } from "../plugins/dsh-integrations/lib/catalog.js";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-remote-"));
const previous = process.env.DSH_HOME;
process.env.DSH_HOME = path.join(root, "home", ".dsh");
const skill = path.join(root, "skill");
fs.mkdirSync(skill);
fs.writeFileSync(path.join(skill, "SKILL.md"), "# Remote\n", "utf8");
const archive = path.join(root, "skill.tgz");
execFileSync("tar", ["-czf", archive, "-C", root, "skill"], { timeout: 30_000 });
const bytes = fs.readFileSync(archive);
const digest = crypto.createHash("sha256").update(bytes).digest("hex");
const server = http.createServer((request, response) => {
  if (request.url === "/skill.tgz") {
    response.writeHead(200, { "content-type": "application/gzip" });
    response.end(bytes);
    return;
  }
  response.writeHead(404);
  response.end();
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const url = `http://127.0.0.1:${server.address().port}/skill.tgz`;
const catalog = path.join(process.env.DSH_HOME, "marketplace", "catalog.json");
fs.mkdirSync(path.dirname(catalog), { recursive: true });
fs.writeFileSync(catalog, JSON.stringify({ entries: [{ id: "remote", version: "1.0.0", url, sha256: digest }] }), "utf8");
assert.equal(loadCatalog("")[0].id, "remote");
const result = await installFromCatalog("", "remote");
assert.ok(fs.existsSync(path.join(result.target, "SKILL.md")));
await new Promise((resolve) => server.close(resolve));
if (previous === undefined) delete process.env.DSH_HOME; else process.env.DSH_HOME = previous;
fs.rmSync(root, { recursive: true, force: true });
console.log("remote marketplace tests: OK");
