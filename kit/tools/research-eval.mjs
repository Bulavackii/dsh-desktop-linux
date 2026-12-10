#!/usr/bin/env node
/**
 * Deterministic eval for research planning, evidence coverage and the swarm
 * router. No network: every fixture is local and reproducible.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { addClaim, buildResearchPlan, summarize } from "../plugins/dsh-research-ledger/lib/ledger.js";
import { validateFindings, parseFindings } from "../plugins/dsh-agent-extensions/lib/findings.js";
import { chooseSwarm } from "../plugins/dsh-agent-extensions/lib/swarm.js";

const checks = [];
function check(name, fn) {
  try {
    fn();
    checks.push({ name, ok: true });
    console.log(`ok - ${name}`);
  } catch (error) {
    checks.push({ name, ok: false, error: error instanceof Error ? error.message : String(error) });
    console.error(`not ok - ${name}: ${checks.at(-1).error}`);
  }
}

const root = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-research-eval-"));
fs.mkdirSync(path.join(root, ".dsh"), { recursive: true });

check("planner produces multi-query official/GitHub/domain set", () => {
  const plan = buildResearchPlan("Сравни тарифы и лимиты API за 2026 год", {
    freshness: "month",
    domains: ["api-docs.deepseek.com"],
  });
  assert.equal(plan.freshnessDays, 60);
  assert.ok(plan.queries.length >= 5);
  assert.ok(plan.queries.some((query) => query.includes("official documentation")));
  assert.ok(plan.queries.some((query) => query.startsWith("site:github.com")));
  assert.ok(plan.checklist.length >= 5);
});

check("ledger warns about stale, contested, single-source and missing checks", () => {
  addClaim(root, { claim: "API price is X", url: "https://example.com/a", sourceDate: "2024-01-01", topic: "price", quote: "X" });
  addClaim(root, { claim: "API price is Y", url: "https://example.com/b", sourceDate: "2026-01-01", topic: "price", contested: true, quote: "Y" });
  const summary = summarize({
    claims: [
      { id: "a", url: "https://example.com/a", sourceDate: "2024-01-01", topic: "price", quote: "X", verified: null },
      { id: "b", url: "https://example.com/b", sourceDate: "2026-01-01", topic: "price", quote: "Y", verified: null, contested: true },
      { id: "c", url: "https://example.com/c", sourceDate: "", topic: "other", quote: "", verified: null },
    ],
  }, Date.parse("2026-11-12"));
  assert.equal(summary.stale.length, 1);
  assert.equal(summary.contested.length, 1);
  assert.equal(summary.noDate.length, 1);
  assert.ok(summary.singleSource.length >= 1);
  assert.equal(summary.unverified, 3);
});

check("findings contract accepts a valid JSON block", () => {
  const valid = { verdict: "PASS", summary: "All checks passed", findings: [], tests: [{ command: "npm test", result: "ok" }], unknowns: [] };
  assert.equal(validateFindings(valid).ok, true);
  assert.equal(parseFindings("```json\n" + JSON.stringify(valid) + "\n```").ok, true);
});

check("findings contract rejects missing evidence", () => {
  const result = validateFindings({ verdict: "FAIL", summary: "Broken", findings: [{ severity: "high" }] });
  assert.equal(result.ok, false);
  assert.ok(result.errors.length >= 3);
});

check("auto-swarm never selects a writer", () => {
  const agents = [
    { name: "coordinator", permission: "read-only" },
    { name: "researcher", permission: "read-only" },
    { name: "reviewer", permission: "read-only" },
    { name: "tester", permission: "workspace-write" },
  ];
  const teams = [
    { id: "delivery", lead: "coordinator", members: ["coordinator", "tester"] },
    { id: "audit", lead: "coordinator", members: ["coordinator", "researcher", "reviewer"] },
  ];
  const decision = chooseSwarm("проведи аудит архитектуры и безопасности, сравни практики", teams, agents, { threshold: 1, maxAgents: 4 });
  assert.equal(decision.swarm, true);
  assert.equal(decision.preset, "audit");
  assert.ok(decision.members.every((name) => name !== "tester"));
});

check("auto-swarm skips simple tasks", () => {
  const agents = [{ name: "coordinator", permission: "read-only" }, { name: "researcher", permission: "read-only" }];
  const decision = chooseSwarm("исправь опечатку", [], agents, { threshold: 3, maxAgents: 4 });
  assert.equal(decision.swarm, false);
  assert.ok(decision.score < 3);
});

fs.rmSync(root, { recursive: true, force: true });
const passed = checks.filter((item) => item.ok).length;
console.log(`\nresearch/swarm eval: ${passed}/${checks.length} · ${((passed / checks.length) * 100).toFixed(0)}%`);
if (passed !== checks.length) process.exitCode = 1;
