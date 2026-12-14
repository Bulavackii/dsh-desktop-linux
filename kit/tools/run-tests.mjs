#!/usr/bin/env node
/**
 * Cross-platform test runner.
 *
 * `package.json` used to hold one huge `node a && node b` string. On Windows a
 * `npm.ps1` wrapper can refuse to run it because of ExecutionPolicy, and the
 * shell parsing hides which step failed. This runner reads `test:steps`, splits
 * only on `&&`, resolves the `node` executable itself and reports the exact
 * failing command and exit code.
 */
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const source = String(pkg.scripts?.["test:steps"] ?? "");
if (!source.trim()) {
  console.error("run-tests: package.json has no scripts['test:steps']");
  process.exit(2);
}
const steps = source.split(/\s+&&\s+/u).map((command) => command.trim()).filter(Boolean);

// Steps that are safe to run concurrently: each one owns its temp directory and
// does not write the live DSH profile. Integration/smoke/profile/release steps
// stay serial because they touch shared state or depend on order.
const PARALLEL_SAFE = new Set([
  "tools/memory-tests.mjs",
  "plugins/dsh-profile-transfer/test/transfer.test.mjs",
  "plugins/dsh-memory-bridge/test/bridge.test.mjs",
  "tools/skills-sync-tests.mjs",
  "tools/editorial-tests.mjs",
  "tools/repo-map-tests.mjs",
  "tools/checkpoints-tests.mjs",
  "tools/plan-mode-tests.mjs",
  "tools/quality-pipeline-tests.mjs",
  "tools/remote-ops-tests.mjs",
  "tools/i18n-tests.mjs",
  "tools/autopilot-route-tests.mjs",
  "tools/ui-gate-tests.mjs",
  "tools/aurora-shell-tests.mjs",
  "tools/tools-hub-tests.mjs",
  "tools/workspace-attach-tests.mjs",
  "tools/agent-extensions-tests.mjs",
  "tools/research-ledger-tests.mjs",
  "tools/citation-eval.mjs",
  "tools/github-review-tests.mjs",
  "tools/instructions-tests.mjs",
  "tools/worktrees-tests.mjs",
  "tools/transcripts-tests.mjs",
  "tools/permissions-ui-tests.mjs",
  "plugins/dsh-guardrails/tools/guardrails-tests.mjs",
  "tools/kit-diagnostics-tests.mjs",
  "tools/mcp-local-tests.mjs",
  "tools/guardrails-explain-tests.mjs",
  "tools/kit-diagnostics-projects-tests.mjs",
  "tools/kit-update-tests.mjs",
  "tools/checkpoints-nongit-tests.mjs",
  "tools/session-insights-tests.mjs",
  "tools/browser-qa-lossless-tests.mjs",
  "tools/agent-roles-tests.mjs",
]);

function splitArgs(command) {
  const args = [];
  let current = "";
  let quote = "";
  for (let i = 0; i < command.length; i += 1) {
    const char = command[i];
    if (quote) {
      if (char === quote) quote = "";
      else current += char;
      continue;
    }
    if (char === "'" || char === '"') {
      quote = char;
      continue;
    }
    if (/\s/u.test(char)) {
      if (current) { args.push(current); current = ""; }
      continue;
    }
    current += char;
  }
  if (current) args.push(current);
  if (quote) throw new Error(`unclosed quote in test step: ${command}`);
  return args;
}

function commandFor(step) {
  const args = splitArgs(step);
  if (args[0] === "node") args[0] = process.execPath;
  return args;
}

function isParallelSafe(step) {
  return [...PARALLEL_SAFE].some((safe) => step.includes(safe));
}

function runSerial(steps, started) {
  for (const [index, step] of steps.entries()) {
    const args = commandFor(step);
    console.log(`\n[s${index + 1}/${steps.length}] ${step}`);
    const result = spawnSync(args[0], args.slice(1), {
      cwd: root,
      stdio: "inherit",
      timeout: 240_000,
      windowsHide: true,
      env: process.env,
    });
    if (result.error) {
      console.error(`run-tests: ${step}: ${result.error.message}`);
      process.exit(1);
    }
    if (result.status !== 0) {
      console.error(`run-tests: FAILED (exit ${result.status}): ${step}`);
      process.exit(result.status ?? 1);
    }
  }
  return started;
}

function runOne(step) {
  return new Promise((resolve) => {
    const args = commandFor(step);
    const startedAt = Date.now();
    const child = spawn(args[0], args.slice(1), {
      cwd: root,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
      env: process.env,
    });
    let stdout = "";
    let stderr = "";
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        child.kill("SIGKILL");
        stderr += "\nrun-tests: TIMEOUT after 240s";
      }
    }, 240_000);
    child.stdout.on("data", (chunk) => { stdout += chunk.toString(); });
    child.stderr.on("data", (chunk) => { stderr += chunk.toString(); });
    child.on("error", (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ step, status: 1, ms: Date.now() - startedAt, stdout, stderr: `${stderr}\n${error.message}` });
    });
    child.on("close", (status) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ step, status: status ?? 1, ms: Date.now() - startedAt, stdout, stderr });
    });
  });
}

async function runParallel(steps, concurrency, started) {
  let next = 0;
  let failed = false;
  async function worker(workerId) {
    while (!failed) {
      const index = next;
      next += 1;
      if (index >= steps.length) return;
      const step = steps[index];
      console.log(`[p${workerId} ${index + 1}/${steps.length}] ${step}`);
      const result = await runOne(step);
      const seconds = ((result.ms || 0) / 1000).toFixed(1);
      if (result.status !== 0) {
        failed = true;
        console.error(`\n[p${workerId}] FAILED (exit ${result.status}, ${seconds}s): ${result.step}`);
        if (result.stdout) console.error(result.stdout.slice(-8000));
        if (result.stderr) console.error(result.stderr.slice(-8000));
      } else {
        console.log(`[p${workerId}] ok ${seconds}s ${step}`);
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, steps.length) }, (_, i) => worker(i + 1)));
  if (failed) process.exit(1);
  return started;
}

const filter = process.argv.find((arg) => arg.startsWith("--filter="))?.slice("--filter=".length) ?? "";
const profile = process.argv.find((arg) => arg.startsWith("--profile="))?.slice("--profile=".length) ?? "";
const FAST_PROFILE = [
  "tools/integrations-tests.mjs",
  "tools/smoke-tests.mjs",
  "tools/skills-sync-tests.mjs",
  "tools/editorial-tests.mjs",
  "tools/check-release-consistency.mjs",
];
let selected = filter ? steps.filter((step) => step.includes(filter)) : steps;
if (profile === "fast") selected = steps.filter((step) => FAST_PROFILE.some((fast) => step.includes(fast)));
if (selected.length === 0) {
  console.error(`run-tests: no steps matched ${filter || profile || "filter"}`);
  process.exit(2);
}

const parallel = process.argv.includes("--parallel");
const concurrencyArg = Number(process.argv.find((arg) => arg.startsWith("--concurrency="))?.slice("--concurrency=".length) ?? 4);
const concurrency = Number.isFinite(concurrencyArg) ? Math.max(2, Math.min(8, Math.floor(concurrencyArg))) : 4;
const started = Date.now();

if (!parallel) {
  runSerial(selected, started);
} else {
  const parallelSteps = selected.filter(isParallelSafe);
  const serialSteps = selected.filter((step) => !isParallelSafe(step));
  console.log(`run-tests: parallel=${parallelSteps.length} serial=${serialSteps.length} concurrency=${concurrency}`);
  if (serialSteps.length) runSerial(serialSteps, started);
  if (parallelSteps.length) await runParallel(parallelSteps, concurrency, started);
}

console.log(`\nrun-tests: ${selected.length}/${selected.length} steps passed in ${Math.round((Date.now() - started) / 1000)}s${parallel ? ` (parallel)` : ""}`);
