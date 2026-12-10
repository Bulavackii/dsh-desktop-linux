import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { loadProjectInstructions, renderProjectInstructions, validateProjectInstructions } from "../plugins/dsh-agent-extensions/lib/instructions.js";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-instructions-"));
fs.mkdirSync(path.join(root, ".dsh"), { recursive: true });
fs.mkdirSync(path.join(root, "src", "feature"), { recursive: true });
fs.writeFileSync(path.join(root, "AGENTS.md"), "# Project\nUse tests.\n@docs/rules.md\n", "utf8");
fs.mkdirSync(path.join(root, "docs"), { recursive: true });
fs.writeFileSync(path.join(root, "docs", "rules.md"), "Always run npm test.\n", "utf8");
fs.writeFileSync(path.join(root, ".dsh", "AGENTS.md"), "DSH local rules.\n", "utf8");
fs.writeFileSync(path.join(root, "src", "AGENTS.md"), "Source rules.\n", "utf8");
fs.writeFileSync(path.join(root, "src", "feature", "CLAUDE.md"), "Feature rules.\n@../../../outside.md\n", "utf8");
fs.writeFileSync(path.join(root, "secrets.md"), "SHOULD NOT IMPORT\n", "utf8");
const outside = path.join(path.dirname(root), "outside.md");
fs.writeFileSync(outside, "outside\n", "utf8");

const loaded = loadProjectInstructions(path.join(root, "src", "feature"));
assert.deepEqual(loaded.sections.map((section) => section.scope), ["project", "nested", "nested", "dsh"]);
assert.match(loaded.sections[0].text, /Always run npm test/u);
assert.match(loaded.sections[1].text, /Source rules/u);
assert.match(loaded.sections[2].text, /Feature rules/u);
assert.match(loaded.sections[2].text, /import outside project ignored/u);
assert.doesNotMatch(loaded.sections.map((section) => section.text).join("\n"), /SHOULD NOT IMPORT/u);

const rendered = renderProjectInstructions(path.join(root, "src", "feature"));
assert.match(rendered, /<project-instructions>/u);
assert.match(rendered, /source="project:AGENTS.md"/u);
assert.match(rendered, /source="dsh:.dsh\/AGENTS.md"/u);

/* Validator: stale skill and broken import are surfaced, not fatal. */
const staleRoot = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-instructions-stale-"));
const staleHome = path.join(staleRoot, "home");
fs.mkdirSync(path.join(staleHome, "skills", "real-skill"), { recursive: true });
fs.writeFileSync(path.join(staleHome, "skills", "real-skill", "SKILL.md"), "real\n", "utf8");
fs.mkdirSync(path.join(staleRoot, "project", ".dsh"), { recursive: true });
fs.writeFileSync(
  path.join(staleRoot, "project", "AGENTS.md"),
  "Используй навык `missing-skill` и навык `real-skill`.\n@missing.md\n",
  "utf8",
);
const previousHome = process.env.DSH_HOME;
process.env.DSH_HOME = staleHome;
const validation = validateProjectInstructions(path.join(staleRoot, "project"));
const codes = validation.findings.map((item) => item.code);
assert.ok(codes.includes("stale-skill"));
assert.ok(codes.includes("import-missing"));
assert.equal(validation.findings.some((item) => item.code === "stale-skill" && item.message.includes("real-skill")), false);
const warned = renderProjectInstructions(path.join(staleRoot, "project"));
assert.match(warned, /<instructions-warning>/u);
assert.match(warned, /stale-skill/u);
if (previousHome === undefined) delete process.env.DSH_HOME; else process.env.DSH_HOME = previousHome;

fs.rmSync(staleRoot, { recursive: true, force: true });

fs.rmSync(root, { recursive: true, force: true });
console.log("project instructions tests: OK");
