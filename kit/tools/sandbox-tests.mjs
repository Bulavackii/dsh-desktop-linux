import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { runJobSandbox } from "../plugins/dsh-integrations/lib/job-sandbox.js";

if (process.platform !== "win32") {
  console.log("job sandbox tests: SKIP (Windows only)");
  process.exit(0);
}
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-job-"));
const child = path.join(dir, "child.mjs");
fs.writeFileSync(child, "console.log('job-ok')\n", "utf8");
const ok = runJobSandbox({ command: process.execPath, args: [child], cwd: dir, timeoutMs: 10_000, memoryMb: 256, processLimit: 8 });
assert.equal(ok.supported, true);
assert.equal(ok.exitCode, 0);
assert.match(ok.stdout, /job-ok/u);
assert.equal(ok.limits.memoryMb, 256);

const timeoutFile = path.join(dir, "timeout.mjs");
fs.writeFileSync(timeoutFile, "setInterval(() => {}, 1000)\n", "utf8");
const timed = runJobSandbox({ command: process.execPath, args: [timeoutFile], cwd: dir, timeoutMs: 1000, memoryMb: 128, processLimit: 4 });
assert.equal(timed.timedOut, true);
assert.equal(timed.exitCode, 124);

fs.rmSync(dir, { recursive: true, force: true });
console.log("job sandbox tests: OK");
