#!/usr/bin/env node
/**
 * Lightweight UI preflight: catches the cheap mistakes before screenshots.
 * Not a replacement for browser_qa audit/a11y; a fast lint for tokens, focus,
 * hardcoded colors and image alt text.
 */
import fs from "node:fs";
import path from "node:path";

const SPACING = /\b(?:padding|margin|gap|row-gap|column-gap)\s*:\s*([^;{}]+)/giu;
const HEX = /#[0-9a-f]{3,8}\b/giu;

function filesUnder(target) {
  const resolved = path.resolve(target);
  if (!fs.existsSync(resolved)) return [];
  const stat = fs.statSync(resolved);
  if (stat.isFile()) return [resolved];
  const out = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (["node_modules", ".git", "dist", "build", ".dsh"].includes(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(?:css|html?|jsx|tsx|vue|svelte)$/iu.test(entry.name)) out.push(full);
    }
  };
  walk(resolved);
  return out;
}

export function lintFile(file) {
  const text = fs.readFileSync(file, "utf8");
  const findings = [];
  const rel = path.relative(process.cwd(), file).replace(/\\/gu, "/");
  const add = (rule, message, line = 1) => findings.push({ file: rel, rule, message, line });
  const lines = text.split(/\r?\n/u);
  lines.forEach((line, index) => {
    if (/outline\s*:\s*(?:none|0)\b/iu.test(line) && !/:focus-visible/iu.test(text)) {
      add("focus", "outline:none без :focus-visible — focus станет невидимым", index + 1);
    }
    if (/!important/iu.test(line)) add("important", "!important — признак борьбы со специфичностью", index + 1);
  });
  for (const match of text.matchAll(SPACING)) {
    for (const raw of match[1].split(/\s+/u)) {
      const value = Number.parseFloat(raw);
      if (!Number.isFinite(value) || value <= 2 || !/^\d+(?:\.\d+)?px$/u.test(raw)) continue;
      if (value % 4 !== 0) add("spacing", `${match[0].split(":")[0]}: ${raw} не кратно 4`, 1);
    }
  }
  const hexes = [...new Set(text.match(HEX) ?? [])];
  if (hexes.length > 8) add("tokens", `${hexes.length} hardcoded hex-цветов; нужны токены`, 1);
  if (/\.html?$/iu.test(file)) {
    if (!/<html[^>]*\blang=/iu.test(text)) add("markup", "у <html> нет lang", 1);
    for (const img of text.matchAll(/<img\b[^>]*>/giu)) {
      if (!/\balt\s*=/iu.test(img[0])) add("markup", "<img> без alt", 1);
    }
  }
  return findings;
}

export function lint(targets) {
  const findings = [];
  for (const target of targets) for (const file of filesUnder(target)) findings.push(...lintFile(file));
  return findings;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename);
if (isMain) {
  const args = process.argv.slice(2);
  const json = args.includes("--json");
  const strict = args.includes("--strict");
  const targets = args.filter((arg) => !arg.startsWith("--"));
  const findings = lint(targets.length ? targets : ["."]);
  if (json) console.log(JSON.stringify({ findings, count: findings.length }, null, 2));
  else {
    for (const finding of findings) console.log(`${finding.file}:${finding.line} [${finding.rule}] ${finding.message}`);
    console.log(`ui-lint: ${findings.length} finding(s)`);
  }
  process.exit(strict && findings.length ? 1 : 0);
}
