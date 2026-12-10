#!/usr/bin/env node
/**
 * Citation accuracy eval.
 *
 * Default: deterministic checks on URL safety, claim metadata and freshness.
 * --live: additionally probes three stable public endpoints (network required).
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { addClaim, buildResearchPlan, isPublicHttpUrl, summarize, verifyClaims } from "../plugins/dsh-research-ledger/lib/ledger.js";

const live = process.argv.includes("--live");
const root = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-citation-eval-"));
fs.mkdirSync(path.join(root, ".dsh"), { recursive: true });
const checks = [];
const check = (name, fn) => {
  try { fn(); checks.push({ name, ok: true }); console.log(`ok - ${name}`); }
  catch (error) { checks.push({ name, ok: false }); console.error(`not ok - ${name}: ${error instanceof Error ? error.message : String(error)}`); }
};

check("rejects unsafe citation URLs", () => {
  for (const url of ["http://localhost:3000", "http://10.0.0.1/a", "http://100.64.0.1/a", "http://[::1]/a", "http://[fc00::1]/a", "http://[fe80::1]/a", "file:///etc/passwd", "https://user:pass@example.com"]) assert.equal(isPublicHttpUrl(url), false);
  assert.equal(isPublicHttpUrl("https://nodejs.org/en"), true);
});

check("requires source date and quote for coverage", () => {
  const result = addClaim(root, { claim: "Node.js 24 exists", url: "https://nodejs.org/en", sourceDate: "2026-01-01", topic: "runtime", quote: "Node.js releases" });
  const summary = summarize({ claims: [result.claim] }, Date.parse("2026-11-12"));
  assert.equal(summary.total, 1);
  assert.equal(summary.noDate.length, 0);
  assert.equal(summary.missingQuote.length, 0);
});

check("plan includes official source and freshness", () => {
  const plan = buildResearchPlan("Проверь актуальную версию Node.js и её поддержку", { freshness: "month" });
  assert.ok(plan.queries.some((query) => query.includes("official documentation")));
  assert.equal(plan.freshnessDays, 60);
});

if (live) {
  const urls = [
    "https://nodejs.org/en",
    "https://github.com/modelcontextprotocol/servers",
    "https://registry.npmjs.org/dsh-desktop-kit",
  ];
  for (const url of urls) addClaim(root, { claim: `Official endpoint ${url} is reachable`, url, sourceDate: new Date().toISOString().slice(0, 10), topic: "reachability", quote: "HTTP check" });
  const verified = await verifyClaims(root, "", { force: true });
  const reachable = verified.ledger.claims.filter((claim) => claim.verified?.ok).length;
  console.log(`live citations: ${reachable}/${urls.length} reachable`);
  assert.ok(reachable >= Math.ceil(urls.length * 0.6), "too many citation endpoints are unreachable");
}

fs.rmSync(root, { recursive: true, force: true });
const passed = checks.filter((item) => item.ok).length;
console.log(`citation eval: ${passed}/${checks.length}${live ? " + live reachability" : ""}`);
if (passed !== checks.length) process.exitCode = 1;
