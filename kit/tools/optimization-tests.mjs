#!/usr/bin/env node
/**
 * Contract tests for source packs, search eval, UI lint, timing and release queue.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { planQueries } from "./source-packs.mjs";
import { lint } from "./ui-lint.mjs";

const root = path.resolve(import.meta.dirname, "..");

// Source packs + offline search eval
const evalSet = JSON.parse(fs.readFileSync(path.join(root, "tools", "data", "search-eval.json"), "utf8"));
for (const item of evalSet.cases) {
  const plan = planQueries({ topic: item.topic, pack: item.pack, limit: 5 });
  assert.ok(plan.queries.length >= 3 && plan.queries.length <= 6, `${item.pack}: bounded query plan`);
  assert.ok(plan.officialDomains.includes(item.mustInclude), `${item.pack}: official domain`);
  assert.ok(plan.queries.some((query) => query.includes(item.mustInclude)), `${item.pack}: site query`);
  assert.equal(new Set(plan.queries).size, plan.queries.length, `${item.pack}: no duplicate queries`);
}
assert.throws(() => planQueries({ topic: "", pack: "gov" }), /topic is required/u);

// UI lint catches cheap regressions
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-opt-test-"));
try {
  const bad = path.join(tmp, "bad.html");
  fs.writeFileSync(bad, `<!doctype html><html><head><style>
    .x { margin: 13px; color: #ff00aa; outline: none; }
    .y { padding: 12px !important; }
  </style></head><body><img src="x.png"><a href="">x</a></body></html>`, "utf8");
  const findings = lint([bad]);
  const rules = new Set(findings.map((finding) => finding.rule));
  assert.ok(rules.has("spacing"), "spacing finding");
  assert.ok(rules.has("focus"), "focus finding");
  assert.ok(rules.has("markup"), "markup finding");
  assert.ok(rules.has("important"), "important finding");

  const good = path.join(tmp, "good.html");
  fs.writeFileSync(good, `<html lang="ru"><head><style>.x{margin:16px;color:var(--ink)}</style></head><body><img alt="ok" src="x.png"></body></html>`, "utf8");
  assert.equal(lint([good]).length, 0, "clean fixture has no findings");

  // Timing writes a record
  const timing = spawnSync(process.execPath, [path.join(root, "tools", "timing.mjs"), "--label", "self-test", "--", process.execPath, "-e", "process.exit(0)"], { cwd: tmp, encoding: "utf8" });
  assert.equal(timing.status, 0, timing.stderr);
  const log = fs.readFileSync(path.join(tmp, ".dsh", "quality", "timings.jsonl"), "utf8").trim();
  const record = JSON.parse(log.split("\n").at(-1));
  assert.equal(record.label, "self-test");
  assert.equal(record.exit, 0);
  assert.ok(record.ms >= 0);

  // Release queue check
  const queue = path.join(root, "tools", "release-queue.mjs");
  let result = spawnSync(process.execPath, [queue, "add", "one"], { cwd: tmp, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  result = spawnSync(process.execPath, [queue, "check"], { cwd: tmp, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log("optimization tests: OK (source packs, search eval, ui lint, timing, release queue)");
