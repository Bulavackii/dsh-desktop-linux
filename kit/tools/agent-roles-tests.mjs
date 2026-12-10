import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { inspectProjectRoles, ROLE_SCHEMA_VERSION, syncProjectRoles } from "../plugins/dsh-agent-extensions/lib/scaffold.js";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "kit-roles-test-"));
const home = path.join(root, "home");
const project = path.join(root, "project");
const agents = path.join(project, ".dsh", "agents");
fs.mkdirSync(agents, { recursive: true });

const oldRole = [
  "---",
  "name: reviewer",
  "description: old reviewer",
  "tools: read, grep, custom_tool",
  "permission: read-only",
  "---",
  "",
  "Custom body must stay.",
  "",
].join("\n");
fs.writeFileSync(path.join(agents, "reviewer.md"), oldRole, "utf8");

const before = inspectProjectRoles({ cwd: project });
assert.equal(before.checked, 1);
assert.equal(before.stale.length, 1);
assert.equal(before.stale[0].role, "reviewer");
assert.ok(before.stale[0].missingTools.includes("skill"));
assert.ok(!before.stale[0].missingTools.includes("read"));

const synced = syncProjectRoles({ cwd: project, home });
assert.equal(synced.updated.length, 1);
assert.equal(synced.updated[0].role, "reviewer");
assert.ok(synced.updated[0].addedTools.includes("skill"));
assert.ok(synced.updated[0].addedTools.includes("team_board"));
assert.ok(synced.updated[0].backup && fs.existsSync(synced.updated[0].backup), "role backup is created");

const next = fs.readFileSync(path.join(agents, "reviewer.md"), "utf8");
assert.match(next, new RegExp(`kit_role_version: ${ROLE_SCHEMA_VERSION}`, "u"), "role version is stamped");
assert.ok(next.includes("custom_tool"), "user-added tools are preserved");
assert.ok(next.includes("skill"), "template tools are added");
assert.ok(next.includes("Custom body must stay."), "body is preserved");

const after = inspectProjectRoles({ cwd: project });
assert.equal(after.stale.length, 0);
assert.equal(after.current.length, 1);

/* A second run is a no-op. */
const again = syncProjectRoles({ cwd: project, home });
assert.equal(again.updated.length, 0);

/* Custom roles without tools frontmatter are ignored, not rewritten. */
fs.writeFileSync(path.join(agents, "custom.md"), "---\nname: custom\n---\nNo tools here.\n", "utf8");
syncProjectRoles({ cwd: project, home });
assert.match(fs.readFileSync(path.join(agents, "custom.md"), "utf8"), /No tools here/u);

fs.rmSync(root, { recursive: true, force: true });
console.log("agent roles tests: OK");
