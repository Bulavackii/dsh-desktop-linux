#!/usr/bin/env node
/**
 * Harness eval: deterministic quality gate for the kit.
 *
 * It does not score the model. It measures whether the agent harness itself is
 * healthy: skills, tools, plugin tests, repo map, checkpoints, plan gate,
 * smoke tests. Use it before/after harness changes to catch regressions.
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const full = process.argv.includes("--full");
const jsonOnly = process.argv.includes("--json");
const evalDir = path.join(root, "eval");
const latestPath = path.join(evalDir, "latest.json");
const baselinePath = path.join(evalDir, "baseline.json");

const cases = [
  { name: "skills", command: ["node", "tools/validate-skills.mjs"] },
  { name: "repo-map", command: ["node", "tools/repo-map-tests.mjs"] },
  { name: "checkpoints", command: ["node", "tools/checkpoints-tests.mjs"] },
  { name: "plan-mode", command: ["node", "tools/plan-mode-tests.mjs"] },
  { name: "research-eval", command: ["node", "tools/research-eval.mjs"] },
  { name: "citation-eval", command: ["node", "tools/citation-eval.mjs"] },
  { name: "mcp-catalog", command: ["node", "tools/mcp-catalog-tests.mjs"] },
  { name: "mcp-bootstrap", command: ["node", "tools/mcp-bootstrap-tests.mjs"] },
  { name: "guardrails", command: ["node", "plugins/dsh-guardrails/tools/guardrails-tests.mjs"] },
  { name: "smoke", command: ["node", "tools/smoke-tests.mjs"] },
  { name: "profile-transfer", command: ["node", "plugins/dsh-profile-transfer/test/transfer.test.mjs"] },
];
if (full) {
  cases.push({ name: "browser-qa", command: ["node", "tools/browser-qa-tests.mjs"] });
  cases.push({ name: "github-review", command: ["node", "tools/github-review-tests.mjs"] });
  cases.push({
    name: "bridge",
    command: ["node", "--test", "plugins/dsh-memory-bridge/test/bridge.test.mjs", "plugins/dsh-memory-bridge/test/github.test.mjs", "plugins/dsh-memory-bridge/test/merge.test.mjs", "plugins/dsh-memory-bridge/test/user-specific.test.mjs"],
  });
}

function meta() {
  const kit = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
  const skillsDir = path.join(root, "skills");
  const skills = fs.readdirSync(skillsDir, { withFileTypes: true }).filter((entry) => entry.isDirectory()).length;
  let bundleBytes = 0;
  try { bundleBytes = fs.statSync(path.join(root, "client.js")).size; } catch { /* optional */ }
  return { kitVersion: kit.version, skills, bundleBytes };
}

const started = Date.now();
const results = [];
for (const item of cases) {
  const begin = Date.now();
  const result = spawnSync(item.command[0], item.command.slice(1), {
    cwd: root,
    encoding: "utf8",
    timeout: 180_000,
    windowsHide: true,
  });
  results.push({
    name: item.name,
    ok: result.status === 0,
    ms: Date.now() - begin,
    tail: `${result.stdout ?? ""}\n${result.stderr ?? ""}`.trim().split(/\r?\n/u).slice(-2).join(" | "),
  });
}
const report = {
  schema: 1,
  createdAt: new Date().toISOString(),
  durationMs: Date.now() - started,
  meta: meta(),
  cases: results,
  passed: results.filter((item) => item.ok).length,
  total: results.length,
  ok: results.every((item) => item.ok),
};
fs.mkdirSync(evalDir, { recursive: true });
fs.writeFileSync(latestPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");

let baseline = null;
try { baseline = JSON.parse(fs.readFileSync(baselinePath, "utf8")); } catch { /* no baseline yet */ }
if (jsonOnly) {
  console.log(JSON.stringify(report, null, 2));
} else {
  console.log(`Harness eval: ${report.passed}/${report.total} · ${(report.durationMs / 1000).toFixed(1)}s · kit ${report.meta.kitVersion}`);
  for (const item of report.cases) console.log(`  ${item.ok ? "ok  " : "FAIL"} ${item.name.padEnd(18)} ${String(item.ms).padStart(6)}ms  ${item.tail}`);
  if (baseline) {
    console.log(`Baseline: skills ${report.meta.skills - baseline.meta.skills >= 0 ? "+" : ""}${report.meta.skills - baseline.meta.skills}, bundle ${report.meta.bundleBytes - baseline.meta.bundleBytes >= 0 ? "+" : ""}${report.meta.bundleBytes - baseline.meta.bundleBytes} B`);
  } else {
    console.log("Baseline отсутствует: скопируйте eval/latest.json в eval/baseline.json после проверки.");
  }
  console.log(`Report: ${latestPath}`);
}
if (!report.ok) process.exit(1);





