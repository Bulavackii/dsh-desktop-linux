import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { createCheckpoint, deleteCheckpoint, listCheckpoints, restoreCheckpoint } from "../plugins/dsh-checkpoints/lib/checkpoints.js";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-checkpoints-nongit-"));
const home = path.join(root, "home");
const project = path.join(root, "plain-project");
fs.mkdirSync(project, { recursive: true });
fs.writeFileSync(path.join(project, "index.html"), "<h1>v1</h1>\n", "utf8");
fs.mkdirSync(path.join(project, "node_modules", "lib"), { recursive: true });
fs.writeFileSync(path.join(project, "node_modules", "lib", "big.js"), "ignored\n", "utf8");

const created = createCheckpoint({ cwd: project, home, label: "plain before edit" });
assert.ok(created.id.startsWith("cp-"));
assert.equal(created.kind, "files");
assert.ok(created.files >= 1);
assert.ok(fs.existsSync(created.snapshot), "file snapshot is written");

const list = listCheckpoints({ cwd: project, home });
assert.ok(list.some((item) => item.id === created.id));

fs.writeFileSync(path.join(project, "index.html"), "<h1>v2</h1>\n", "utf8");
fs.writeFileSync(path.join(project, "new.html"), "later\n", "utf8");
const restored = restoreCheckpoint({ cwd: project, home, id: created.id });
assert.match(fs.readFileSync(path.join(project, "index.html"), "utf8"), /v1/u, "file checkpoint restores content");
assert.ok(fs.existsSync(path.join(project, "new.html")), "restore does not delete later files");
assert.ok(restored.safety?.id, "safety checkpoint before restore");

deleteCheckpoint({ cwd: project, home, id: created.id });
assert.equal(listCheckpoints({ cwd: project, home }).some((item) => item.id === created.id), false);

fs.rmSync(root, { recursive: true, force: true });
console.log("checkpoints non-git tests: OK");
