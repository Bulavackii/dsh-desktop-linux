#!/usr/bin/env node
/**
 * Official-source planner. No network: reads tools/data/source-packs.json and
 * produces a bounded, de-duplicated query plan with official domains first.
 */
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const dataPath = path.join(root, "tools", "data", "source-packs.json");

export function loadPacks() {
  return JSON.parse(fs.readFileSync(dataPath, "utf8"));
}

export function normalizeTopic(topic) {
  return String(topic ?? "").trim().replace(/\s+/gu, " ");
}

export function planQueries({ topic, pack = "gov", limit = 5 } = {}) {
  const data = loadPacks();
  const selected = data.packs?.[pack];
  if (!selected) throw new Error(`unknown pack: ${pack}`);
  const clean = normalizeTopic(topic);
  if (!clean) throw new Error("topic is required");
  const queries = [];
  const push = (query) => {
    const value = String(query).trim();
    if (value && !queries.includes(value)) queries.push(value);
  };
  for (const domain of selected.domains ?? []) push(`site:${domain} ${clean}`);
  for (const query of selected.queries ?? []) push(`${query} ${clean}`);
  return {
    pack,
    label: selected.label,
    topic: clean,
    freshnessDays: selected.freshnessDays,
    queries: queries.slice(0, Math.max(1, Math.min(6, Number(limit) || 5))),
    officialDomains: selected.domains,
  };
}

function main() {
  const args = process.argv.slice(2);
  const action = args[0] ?? "list";
  if (action === "list") {
    const data = loadPacks();
    for (const [id, pack] of Object.entries(data.packs)) console.log(`${id}\t${pack.label}\t${pack.domains.join(", ")}`);
    return;
  }
  if (action === "plan") {
    const get = (flag) => args[args.indexOf(flag) + 1] ?? "";
    const topic = get("--topic");
    const pack = get("--pack") || "gov";
    const limit = get("--limit") || "5";
    console.log(JSON.stringify(planQueries({ topic, pack, limit }), null, 2));
    return;
  }
  console.error("usage: node tools/source-packs.mjs list | plan --topic <text> [--pack gov|law|med|stats|science] [--limit 5]");
  process.exit(2);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) main();
