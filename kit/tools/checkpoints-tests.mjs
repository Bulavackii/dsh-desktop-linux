import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

import { createCheckpoint, deleteCheckpoint, listCheckpoints, restoreCheckpoint } from "../plugins/dsh-checkpoints/lib/checkpoints.js";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-checkpoints-test-"));
const home = path.join(root, "home");
const repo = path.join(root, "repo");
fs.mkdirSync(repo, { recursive: true });
const git = (args) => {
  const result = spawnSync("git", args, { cwd: repo, encoding: "utf8", windowsHide: true });
  if (result.status !== 0) throw new Error(result.stderr || result.stdout);
  return result.stdout;
};
git(["init", "-q"]);
git(["config", "user.email", "test@example.com"]);
git(["config", "user.name", "Test"]);
fs.writeFileSync(path.join(repo, "app.js"), "export const version = 1;\n");
git(["add", "-A"]);
git(["commit", "-q", "-m", "base"]);

const first = createCheckpoint({ cwd: repo, home, label: "before risky edit" });
assert.ok(first.id.startsWith("cp-"));
assert.ok(first.files >= 1);
assert.ok(listCheckpoints({ cwd: repo, home }).some((item) => item.id === first.id));

fs.writeFileSync(path.join(repo, "app.js"), "export const version = 2;\n");
fs.writeFileSync(path.join(repo, "new-file.js"), "export const later = true;\n");
const restored = restoreCheckpoint({ cwd: repo, home, id: first.id });
assert.match(fs.readFileSync(path.join(repo, "app.js"), "utf8"), /version = 1/u, "checkpoint restores old content");
assert.ok(fs.existsSync(path.join(repo, "new-file.js")), "restore does not delete later files");
assert.ok(restored.safety?.id, "safety checkpoint created before restore");

deleteCheckpoint({ cwd: repo, home, id: first.id });
assert.equal(listCheckpoints({ cwd: repo, home }).some((item) => item.id === first.id), false);

fs.rmSync(root, { recursive: true, force: true });
console.log("checkpoints tests: OK");
