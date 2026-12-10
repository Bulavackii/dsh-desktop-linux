#!/usr/bin/env node
/**
 * Time a command and append one record to .dsh/quality/timings.jsonl.
 * Usage: node tools/timing.mjs --label test -- node tools/run-tests.mjs --profile=fast
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const args = process.argv.slice(2);
const labelIndex = args.indexOf("--label");
const label = labelIndex >= 0 ? String(args[labelIndex + 1] ?? "command") : "command";
const separator = args.indexOf("--");
const command = separator >= 0 ? args.slice(separator + 1) : args.filter((arg, index) => index !== labelIndex && index !== labelIndex + 1);
if (!command.length) {
  console.error("timing: no command; use -- <command ...>");
  process.exit(2);
}
const started = Date.now();
const result = spawnSync(command[0], command.slice(1), { cwd: root, stdio: "inherit", windowsHide: true });
const ms = Date.now() - started;
const record = { at: new Date().toISOString(), label, command, exit: result.status ?? 1, ms };
const dir = path.join(root, ".dsh", "quality");
fs.mkdirSync(dir, { recursive: true });
fs.appendFileSync(path.join(dir, "timings.jsonl"), `${JSON.stringify(record)}\n`, "utf8");
console.log(`timing: ${label} ${(ms / 1000).toFixed(1)}s exit=${record.exit}`);
process.exit(record.exit);
