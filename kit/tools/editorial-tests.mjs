#!/usr/bin/env node
/**
 * Contract tests for the editorial-pipeline and visual-studio skills.
 * No network, no LLM: checks structure, references and the local cover tool.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const skills = path.join(root, "skills");
const editorial = path.join(skills, "editorial-pipeline");
const visual = path.join(skills, "visual-studio");

function assertSkill(skill, name, requiredFiles) {
  const file = path.join(skill, "SKILL.md");
  assert.ok(fs.existsSync(file), `${name}/SKILL.md exists`);
  const text = fs.readFileSync(file, "utf8");
  assert.match(text, new RegExp(`^name: ${name}$`, "mu"));
  assert.match(text, /description:/u);
  assert.match(text, /whenToUse:/u);
  assert.match(text, /user-invocable: true/u);
  for (const relative of requiredFiles) {
    assert.ok(fs.existsSync(path.join(skill, relative)), `${name}/${relative} exists`);
  }
  return text;
}

const editorialText = assertSkill(editorial, "editorial-pipeline", [
  "references/brief.md",
  "references/style.md",
  "references/fact-ledger.md",
  "references/revision.md",
  "references/gov-public.md",
  "references/delivery.md",
  "references/sources.md",
]);
assert.match(editorialText, /факт-таблиц/u);
assert.match(editorialText, /Не выдумывать отзывы/u);

const visualText = assertSkill(visual, "visual-studio", [
  "references/routes.md",
  "references/art-direction.md",
  "references/prompting.md",
  "references/provenance.md",
  "references/qa.md",
]);
assert.match(visualText, /HTML\/SVG/u);
assert.match(visualText, /ИИ-картинка подписывается/u);

const manifest = JSON.parse(fs.readFileSync(path.join(skills, "manifest.json"), "utf8"));
assert.ok(manifest.skills?.["editorial-pipeline"], "manifest includes editorial-pipeline");
assert.ok(manifest.skills?.["visual-studio"], "manifest includes visual-studio");

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-editorial-test-"));
try {
  const out = path.join(tmp, "cover");
  const result = spawnSync(process.execPath, [
    path.join(root, "tools", "visual-studio.mjs"),
    "--template", "editorial",
    "--title", "Проверка обложки",
    "--kicker", "TEST",
    "--subtitle", "Локальный дизайн без сети",
    "--width", "800",
    "--height", "450",
    "--out", out,
    "--html-only",
  ], { cwd: root, encoding: "utf8", timeout: 30_000 });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.ok(fs.existsSync(`${out}.html`), "cover HTML exists");
  assert.ok(fs.existsSync(`${out}.visual.json`), "visual metadata exists");
  const html = fs.readFileSync(`${out}.html`, "utf8");
  assert.match(html, /Проверка обложки/u);
  assert.match(html, /<meta name="viewport"/u);
  const meta = JSON.parse(fs.readFileSync(`${out}.visual.json`, "utf8"));
  assert.equal(meta.route, "design");
  assert.equal(meta.aiGenerated, false);
  assert.equal(meta.width, 800);
  assert.equal(meta.height, 450);
  assert.equal(meta.license, "original");
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log("editorial pipeline tests: OK");
