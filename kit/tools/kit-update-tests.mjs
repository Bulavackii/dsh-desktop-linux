import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { backupProfile, planKitUpdate, readProfileKit } from "../lib/kit-update.js";

const home = fs.mkdtempSync(path.join(os.tmpdir(), "kit-update-test-"));
const profile = "desktop";
const profileDir = path.join(home, "profiles", profile);
const kitDir = path.join(profileDir, "node_modules", "dsh-desktop-kit");
const sourceKit = path.join(home, "source-kit");
fs.mkdirSync(sourceKit, { recursive: true });
fs.writeFileSync(path.join(sourceKit, "package.json"), JSON.stringify({ name: "dsh-desktop-kit", version: "2.39.6" }), "utf8");
fs.mkdirSync(path.dirname(kitDir), { recursive: true });
fs.symlinkSync(sourceKit, kitDir, process.platform === "win32" ? "junction" : "dir");
fs.writeFileSync(
  path.join(profileDir, "package.json"),
  JSON.stringify({ name: "dsh-profile-desktop", dependencies: { "dsh-desktop-kit": "link:C:/kit" } }, null, 2),
  "utf8",
);
fs.writeFileSync(path.join(profileDir, "pnpm-lock.yaml"), "lockfileVersion: '9.0'\n", "utf8");
fs.writeFileSync(path.join(profileDir, "cordis.patch.yml"), "- id: x\n", "utf8");

const kit = readProfileKit({ home, profile });
assert.equal(kit.linked, true);
assert.equal(kit.dependency, "link:C:/kit");
assert.equal(kit.installedVersion, "2.39.6");

const plan = planKitUpdate({ home, profile, target: "2.40.0", running: false });
assert.equal(plan.linked, true);
assert.ok(plan.warnings.length >= 2);
assert.equal(plan.steps.find((step) => step.id === "detach").status, "todo");
assert.equal(plan.steps.find((step) => step.id === "install").status, "todo");
assert.match(plan.text, /2\.40\.0/u);

const running = planKitUpdate({ home, profile, target: "2.40.0", running: true });
assert.equal(running.steps.find((step) => step.id === "restart").status, "blocked");
assert.match(running.warnings.join("\n"), /DSH запущен/u);

const { backupDir } = backupProfile({ home, profile });
assert.ok(fs.existsSync(path.join(backupDir, "package.json")));
assert.ok(fs.existsSync(path.join(backupDir, "pnpm-lock.yaml")));
assert.ok(fs.existsSync(path.join(backupDir, "cordis.patch.yml")));

fs.rmSync(home, { recursive: true, force: true });
console.log("kit update tests: OK");
