import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { approvePlan, planPath, readPlan, updatePlan, writePlan } from "../plugins/dsh-plan-mode/lib/plan.js";

const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-plan-test-"));
assert.equal(readPlan(cwd).exists, false);

const created = writePlan(cwd, "# Plan\n1. Inspect\n2. Implement\n");
assert.ok(fs.existsSync(planPath(cwd)));
assert.equal(created.status, "draft");
assert.equal(readPlan(cwd).body.includes("Implement"), true);

const updated = updatePlan(cwd, "# Plan\n1. Inspect\n2. Implement\n3. Test\n");
assert.equal(updated.status, "draft");
assert.throws(() => approvePlan(cwd, { confirm: false }), /confirm/);
const approved = approvePlan(cwd, { confirm: true });
assert.equal(approved.status, "approved");
assert.ok(readPlan(cwd).approvedAt);

fs.rmSync(cwd, { recursive: true, force: true });
console.log("plan-mode tests: OK");
