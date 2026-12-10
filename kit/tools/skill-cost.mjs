#!/usr/bin/env node
// Token budget report for the bundled skills.
//
// Every SKILL.md is loaded whole when the model calls `skill`, so the core file
// is a hard context cost. This script prints that cost and fails CI when a core
// crosses the budget, which keeps the library honest as it grows.
//
//   node tools/skill-cost.mjs            table + totals
//   node tools/skill-cost.mjs --json     machine-readable report
//   node tools/skill-cost.mjs --check     exit 1 when a core exceeds --budget
import fs from "node:fs";
import path from "node:path";

const repoRoot = path.resolve(import.meta.dirname, "..");
const skillsRoot = path.join(repoRoot, "skills");
const args = process.argv.slice(2);
const json = args.includes("--json");
const check = args.includes("--check");
const budgetIndex = args.indexOf("--budget");
const budget = budgetIndex >= 0 ? Number(args[budgetIndex + 1]) || 6000 : 6000;

const rows = [];
for (const entry of fs.readdirSync(skillsRoot, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;
  const file = path.join(skillsRoot, entry.name, "SKILL.md");
  if (!fs.existsSync(file)) continue;
  const text = fs.readFileSync(file, "utf8");
  const bytes = Buffer.byteLength(text, "utf8");
  let references = 0;
  let referenceBytes = 0;
  const refDir = path.join(skillsRoot, entry.name, "references");
  if (fs.existsSync(refDir)) {
    for (const reference of fs.readdirSync(refDir, { withFileTypes: true })) {
      if (!reference.isFile()) continue;
      references += 1;
      referenceBytes += fs.statSync(path.join(refDir, reference.name)).size;
    }
  }
  rows.push({
    name: entry.name,
    bytes,
    tokens: Math.round(bytes / 3.2),
    references,
    referenceTokens: Math.round(referenceBytes / 3.2),
  });
}
rows.sort((left, right) => right.tokens - left.tokens);

const totalTokens = rows.reduce((sum, row) => sum + row.tokens, 0);
const totalReferences = rows.reduce((sum, row) => sum + row.referenceTokens, 0);
const over = rows.filter((row) => row.tokens > budget);

if (json) {
  console.log(JSON.stringify({ budget, totalTokens, totalReferences, rows, over }, null, 2));
} else {
  console.log(`Навыков: ${rows.length}. Ядра: ${totalTokens} токенов, references: ${totalReferences} токенов.`);
  console.log(`Бюджет ядра: ${budget} токенов${over.length > 0 ? ` · превышают: ${over.length}` : " · все в бюджете"}`);
  console.log("");
  const header = ["навык", "ядро", "токены", "refs", "ref-токены"].map((label, index) => label.padEnd(index === 0 ? 30 : 10));
  console.log(header.join(""));
  for (const row of rows) {
    const mark = row.tokens > budget ? " !" : "";
    console.log([
      (row.name + mark).padEnd(30),
      String(row.bytes + " Б").padEnd(10),
      String(row.tokens).padEnd(10),
      String(row.references).padEnd(10),
      String(row.referenceTokens).padEnd(10),
    ].join(""));
  }
}

if (check && over.length > 0) {
  console.error(`\nПеребор бюджета: ${over.map((row) => `${row.name} (${row.tokens})`).join(", ")}`);
  process.exit(1);
}
