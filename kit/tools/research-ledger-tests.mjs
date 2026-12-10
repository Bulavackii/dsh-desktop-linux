import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { addClaim, buildResearchPlan, isPublicHttpUrl, ledgerPath, readLedger, summarize } from "../plugins/dsh-research-ledger/lib/ledger.js";
import { readResearchPlan, updatePlanProgress, writeResearchPlan } from "../plugins/dsh-research-ledger/lib/ledger.js";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-research-ledger-"));
fs.mkdirSync(path.join(root, ".dsh"), { recursive: true });

assert.equal(isPublicHttpUrl("https://example.com/docs"), true);
assert.equal(isPublicHttpUrl("http://127.0.0.1:3000"), false);
assert.equal(isPublicHttpUrl("http://192.168.1.5/x"), false);
assert.equal(isPublicHttpUrl("file:///etc/passwd"), false);
assert.equal(isPublicHttpUrl("https://user:pass@example.com"), false);

const first = addClaim(root, {
  claim: "Node.js 24 is the current runtime in this workspace",
  url: "https://nodejs.org/en/about/previous-releases",
  sourceDate: "2026-01-01",
  topic: "runtime",
  quote: "Node.js releases",
  confidence: "high",
});
assert.equal(first.duplicate, false);
assert.ok(first.claim.id.startsWith("cl-"));
assert.equal(addClaim(root, { claim: first.claim.claim, url: first.claim.url }).duplicate, true);

const second = addClaim(root, {
  claim: "Node 24 is supported",
  url: "https://nodejs.org/en/blog",
  sourceDate: "2024-01-01",
  topic: "runtime",
  contested: true,
});
assert.equal(second.duplicate, false);
const ledger = readLedger(root);
assert.equal(ledger.claims.length, 2);
assert.ok(fs.existsSync(ledgerPath(root)));

const summary = summarize(ledger, Date.parse("2026-11-12"));
assert.equal(summary.total, 2);
assert.equal(summary.unverified, 2);
assert.ok(summary.stale.includes(second.claim.id));
assert.ok(summary.contested.includes(second.claim.id));
assert.equal(summary.singleSource.includes(first.claim.id), false);
assert.ok(summary.warnings.length > 0);

assert.throws(() => addClaim(root, { claim: "local claim", url: "http://localhost/x" }), /url/);

const plan = buildResearchPlan("Как менялись тарифы DeepSeek API в 2026 году и что говорят официальные docs?", {
  freshness: "week",
  domains: ["api-docs.deepseek.com", "github.com"],
});
assert.equal(plan.freshness, "week");
assert.equal(plan.freshnessDays, 14);
assert.ok(plan.queries.length >= 4);
assert.ok(plan.queries.some((query) => query.startsWith("site:api-docs.deepseek.com")));
assert.ok(plan.checklist.some((item) => item.includes("2+ independent sources")));
assert.ok(plan.dag.nodes.length >= 3);
assert.ok(plan.dag.edges.length >= 2);
writeResearchPlan(root, plan);
assert.equal(readResearchPlan(root).dag.nodes.length, plan.dag.nodes.length);
const progress = updatePlanProgress(root, "q1", { status: "done", evidence: "2 sources checked" });
assert.equal(progress.node.status, "done");
assert.ok(progress.remaining >= 2);
assert.throws(() => buildResearchPlan("x"), /question/);

fs.rmSync(root, { recursive: true, force: true });
console.log("research-ledger tests: OK");
