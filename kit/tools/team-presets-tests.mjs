import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { findTeam, loadTeams } from "../plugins/dsh-agent-extensions/lib/teams.js";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-teams-"));
const dsh = path.join(root, ".dsh");
fs.mkdirSync(path.join(dsh, "teams"), { recursive: true });
fs.writeFileSync(path.join(dsh, "teams", "review.json"), JSON.stringify({ name: "review", members: ["reviewer", "researcher", "reviewer"], lead: "coordinator" }), "utf8");
fs.writeFileSync(path.join(dsh, "teams", "bad.json"), JSON.stringify({ members: ["one"] }), "utf8");
fs.writeFileSync(path.join(dsh, "teams", "broken.json"), "{ nope", "utf8");
const teams = loadTeams(root, dsh);
assert.equal(teams.length, 1);
assert.deepEqual(teams[0].members, ["reviewer", "researcher"]);
assert.equal(findTeam(root, dsh, "review").lead, "coordinator");
assert.equal(findTeam(root, dsh, "missing"), null);
fs.rmSync(root, { recursive: true, force: true });
console.log("team presets tests: OK");
