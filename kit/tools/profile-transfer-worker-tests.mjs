#!/usr/bin/env node
/**
 * End-to-end background worker test: export in a child process, then import
 * into a second home. This is the path the Settings UI now uses.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const worker = path.join(root, "plugins", "dsh-profile-transfer", "worker.js");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-transfer-worker-"));
const homeA = path.join(tmp, "home-a");
const homeB = path.join(tmp, "home-b");
const jobs = path.join(tmp, "jobs");
fs.mkdirSync(jobs, { recursive: true });
for (const home of [homeA, homeB]) {
  fs.mkdirSync(path.join(home, "profiles", "desktop"), { recursive: true });
  fs.writeFileSync(path.join(home, "profiles", "desktop", "package.json"), JSON.stringify({ name: "probe", version: "1.0.0" }), "utf8");
}
fs.mkdirSync(path.join(homeA, "skills", "probe"), { recursive: true });
fs.writeFileSync(path.join(homeA, "skills", "probe", "SKILL.md"), "# Probe\n", "utf8");
fs.mkdirSync(path.join(homeA, "projects-memory", "demo"), { recursive: true });
fs.writeFileSync(path.join(homeA, "projects-memory", "demo", "PROJECT.md"), "# Demo project\n", "utf8");
const archivePath = path.join(tmp, "transfer.tar.gz");

function run(operation, payload, statusFile) {
  const result = spawnSync(process.execPath, [worker, JSON.stringify({ operation, statusFile, ...payload })], {
    cwd: tmp,
    encoding: "utf8",
    timeout: 120_000,
  });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  return JSON.parse(fs.readFileSync(statusFile, "utf8"));
}

try {
  const exportStatus = path.join(jobs, "export.json");
  const exported = run("export", {
    home: homeA,
    profile: "desktop",
    selection: { profile: true, skills: true, projectsMemory: true, memory: true, config: true },
    destinationDirectory: tmp,
  }, exportStatus);
  assert.equal(exported.status, "done", JSON.stringify(exported));
  assert.ok(exported.result.archivePath.endsWith(".tar.gz"));
  assert.ok(fs.existsSync(exported.result.archivePath));

  const inspectStatus = path.join(jobs, "inspect.json");
  const inspected = run("inspect", { archivePath: exported.result.archivePath }, inspectStatus);
  assert.equal(inspected.status, "done", JSON.stringify(inspected));
  assert.equal(inspected.result.manifest.format, "dsh-profile-transfer");
  assert.ok(inspected.result.files.length > 0);

  const importStatus = path.join(jobs, "import.json");
  const imported = run("import", { home: homeB, profile: "desktop", archivePath: exported.result.archivePath, backup: true }, importStatus);
  assert.equal(imported.status, "done", JSON.stringify(imported));
  assert.ok(fs.existsSync(path.join(homeB, "skills", "probe", "SKILL.md")));
  assert.ok(fs.existsSync(path.join(homeB, "projects-memory", "demo", "PROJECT.md")));
  assert.equal(imported.result.restartRequired, true);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log("profile transfer worker tests: OK (background export -> background import)");
