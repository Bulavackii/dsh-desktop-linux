#!/usr/bin/env node
// Validates every bundled skill: frontmatter, name/dir match, reference links,
// and placeholder leftovers. Run before publishing.
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..", "skills");
const problems = [];
let checked = 0;

for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;
  const dir = path.join(root, entry.name);
  const file = path.join(dir, "SKILL.md");
  if (!fs.existsSync(file)) {
    problems.push(`${entry.name}: нет SKILL.md`);
    continue;
  }
  checked += 1;
  const text = fs.readFileSync(file, "utf8");
  const front = text.match(/^---\r?\n([\s\S]*?)\r?\n---/u);
  if (!front) {
    problems.push(`${entry.name}: нет frontmatter`);
    continue;
  }
  const field = (key) => {
    const match = front[1].match(new RegExp(`^${key}:\\s*(.+)$`, "mu"));
    return match ? match[1].trim().replace(/^"|"$/gu, "") : "";
  };
  const name = field("name");
  if (name !== entry.name) problems.push(`${entry.name}: name="${name}" не совпадает с папкой`);
  if (field("description").length < 40) problems.push(`${entry.name}: короткое description`);
  if (field("whenToUse").length < 30) problems.push(`${entry.name}: короткое whenToUse`);
  if (/^\s*TODO[:\s]/mu.test(text) || /\[TODO\]/u.test(text)) problems.push(`${entry.name}: заглушка в тексте`);
  if (/\.\.\.\s*$/mu.test(text)) problems.push(`${entry.name}: текст обрывается на "..."`);

  const links = new Set();
  for (const match of text.matchAll(/(?<![A-Za-z0-9._/-])((?:\.\.\/)*(?:references|assets)\/[A-Za-z0-9._/-]+)/gu)) links.add(match[1]);
  for (const link of links) {
    if (!/\.(md|txt|json|ya?ml|mjs|html|css|woff2?)$/u.test(link)) continue;
    if (!fs.existsSync(path.join(dir, link))) problems.push(`${entry.name}: битая ссылка ${link}`);
  }
}

if (problems.length > 0) {
  console.error(`Проверено ${checked} навыков, проблем: ${problems.length}`);
  for (const problem of problems) console.error(` - ${problem}`);
  process.exit(1);
}
console.log(`OK: ${checked} навыков, frontmatter и ссылки в порядке.`);
