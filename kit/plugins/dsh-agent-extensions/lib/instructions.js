/**
 * Claude Code-style project instructions.
 *
 * Order (lowest → highest priority):
 *   <root>/AGENTS.md, <root>/CLAUDE.md,
 *   <root>/.dsh/AGENTS.md,
 *   nested AGENTS.md/CLAUDE.md from root to session cwd.
 *
 * `@path` lines import another file. Imports stay inside the project root,
 * are depth-limited and total-size limited.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { projectFor } from "./project.js";

const MAX_DEPTH = 5;
const MAX_BYTES = 32_000;
const MAX_FILES = 20;
const IMPORT = /^\s*@([^\s#]+)\s*$/u;

function inside(root, file) {
  const relative = path.relative(root, path.resolve(file));
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

function readBounded(file, remaining) {
  const stat = fs.statSync(file);
  if (!stat.isFile()) return "";
  if (stat.size > remaining) throw new Error(`instructions: file too large: ${file}`);
  return fs.readFileSync(file, "utf8");
}

function expand(file, root, state, depth = 0, realRoot = root) {
  if (depth > MAX_DEPTH) return `[import depth limit: ${file}]`;
  if (state.files.size >= MAX_FILES) return `[import file limit reached: ${file}]`;
  const resolved = path.resolve(file);
  if (!inside(root, resolved)) return `[import outside project ignored: ${file}]`;
  let real;
  try {
    real = fs.realpathSync(resolved);
  } catch {
    return `[unreadable import: ${path.relative(root, resolved)}]`;
  }
  if (!inside(realRoot, real)) return `[import symlink outside project ignored: ${file}]`;
  if (state.files.has(real)) return `[already imported: ${path.relative(root, real)}]`;
  state.files.add(real);
  let text;
  try {
    text = readBounded(real, MAX_BYTES - state.bytes);
  } catch (error) {
    return `[unreadable import: ${path.relative(root, real)} — ${error instanceof Error ? error.message : String(error)}]`;
  }
  state.bytes += Buffer.byteLength(text, "utf8");
  return text.split(/\r?\n/u).map((line) => {
    const match = IMPORT.exec(line);
    if (!match) return line;
    const next = path.resolve(path.dirname(real), match[1]);
    if (!inside(root, next)) return `[import outside project ignored: ${match[1]}]`;
    return expand(next, root, state, depth + 1, realRoot);
  }).join("\n");
}

export function loadProjectInstructions(cwd) {
  const project = projectFor(cwd);
  const root = project.root;
  const candidates = [];
  const seen = new Set();
  const add = (file, scope) => {
    const resolved = path.resolve(file);
    if (seen.has(resolved) || !fs.existsSync(resolved)) return;
    seen.add(resolved);
    candidates.push({ file: resolved, scope });
  };
  const dirs = [];
  let current = path.resolve(cwd || root);
  while (inside(root, current)) {
    dirs.unshift(current);
    if (current === path.resolve(root)) break;
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  for (const dir of dirs) {
    for (const name of ["AGENTS.md", "CLAUDE.md"]) add(path.join(dir, name), dir === path.resolve(root) ? "project" : "nested");
  }
  for (const name of ["AGENTS.md", "CLAUDE.md"]) {
    add(path.join(project.dsh ?? path.join(root, ".dsh"), name), "dsh");
  }
  const state = { files: new Set(), bytes: 0 };
  const sections = [];
  const realRoot = (() => { try { return fs.realpathSync(root); } catch { return root; } })();
  for (const item of candidates) {
    const text = expand(item.file, root, state, 0, realRoot);
    if (text.trim().length > 0) sections.push({ ...item, text: text.trim() });
  }
  return { root, sections };
}

export function renderProjectInstructions(cwd) {
  const result = loadProjectInstructions(cwd);
  if (result.sections.length === 0) return "";
  const body = result.sections.map((section) => `<instructions source="${section.scope}:${path.relative(result.root, section.file).split(path.sep).join("/")}">\n${section.text}\n</instructions>`).join("\n");
  const validation = validateProjectInstructions(cwd);
  const warning = validation.findings.length > 0
    ? `\n<instructions-warning>\n${validation.findings.slice(0, 6).map((item) => `- ${item.level.toUpperCase()} ${item.code}: ${item.message}`).join("\n")}\n</instructions-warning>`
    : "";
  return `<project-instructions>\n${body}${warning}\n</project-instructions>`;
}

const SKILL_PATH = /(?:~[\\/]\.dsh[\\/]skills[\\/]|[\\/]\.dsh[\\/]skills[\\/]|\bskills[\\/])([a-z0-9][a-z0-9-]*)/giu;
const BACKTICK = /`([a-z0-9][a-z0-9-]*)`/giu;

function dshSkillsDir() {
  return path.join(process.env.DSH_HOME || path.join(os.homedir(), ".dsh"), "skills");
}

function kitSkillCatalog() {
  try {
    const manifest = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, "../../../skills/manifest.json"), "utf8"));
    const raw = manifest?.skills;
    if (raw && typeof raw === "object" && !Array.isArray(raw)) return new Set(Object.keys(raw).map((name) => name.toLowerCase()));
    if (Array.isArray(raw)) return new Set(raw.map((item) => String(item?.name ?? "").toLowerCase()).filter(Boolean));
    return null;
  } catch {
    return null;
  }
}

const KIT_SKILLS = kitSkillCatalog();

function skillExists(name) {
  try {
    if (fs.existsSync(path.join(dshSkillsDir(), name, "SKILL.md"))) return true;
  } catch {
    /* fall through to the kit catalog */
  }
  return Boolean(KIT_SKILLS?.has(name));
}

/** Extract explicit skill references, not every hyphenated word. */
export function extractSkillReferences(text) {
  const names = new Set();
  for (const match of String(text ?? "").matchAll(SKILL_PATH)) names.add(match[1].toLowerCase());
  const lines = String(text ?? "").split(/\r?\n/u);
  for (const line of lines) {
    if (!/(?:\bskill\b|\bнавык)/iu.test(line)) continue;
    for (const match of line.matchAll(BACKTICK)) names.add(match[1].toLowerCase());
  }
  return [...names];
}

/**
 * Validate project instructions before they reach the model.
 *
 * Findings are advisory: a stale skill reference does not stop the turn, but it
 * is surfaced in the prompt and in `/instructions check`, so drift is visible.
 */
export function validateProjectInstructions(cwd) {
  const result = loadProjectInstructions(cwd);
  const findings = [];
  const seenFiles = new Set();
  let bytes = 0;
  for (const section of result.sections) {
    bytes += Buffer.byteLength(section.text, "utf8");
    const relative = path.relative(result.root, section.file).split(path.sep).join("/");
    seenFiles.add(relative);
    for (const name of extractSkillReferences(section.text)) {
      if (!skillExists(name)) {
        findings.push({
          level: "warning",
          code: "stale-skill",
          file: relative,
          message: `навык «${name}» указан, но ${path.join(dshSkillsDir(), name, "SKILL.md")} не найден`,
        });
      }
    }
    const raw = fs.readFileSync(section.file, "utf8");
    raw.split(/\r?\n/u).forEach((line, index) => {
      const match = /^\s*@([^\s#]+)\s*$/u.exec(line);
      if (!match) return;
      const target = path.resolve(path.dirname(section.file), match[1]);
      const insideRoot = (() => {
        const rel = path.relative(result.root, target);
        return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
      })();
      if (!insideRoot) {
        findings.push({ level: "warning", code: "import-outside", file: relative, line: index + 1, message: `@import вне проекта: ${match[1]}` });
      } else if (!fs.existsSync(target)) {
        findings.push({ level: "warning", code: "import-missing", file: relative, line: index + 1, message: `@import не найден: ${match[1]}` });
      }
    });
  }
  const rootAgents = path.join(result.root, "AGENTS.md");
  const rootClaude = path.join(result.root, "CLAUDE.md");
  if (fs.existsSync(rootAgents) && fs.existsSync(rootClaude)) {
    findings.push({
      level: "warning",
      code: "duplicate-root",
      file: "AGENTS.md",
      message: "в корне одновременно AGENTS.md и CLAUDE.md: проверьте, нет ли противоречий",
    });
  }
  if (bytes > MAX_BYTES) {
    findings.push({ level: "warning", code: "too-large", file: ".", message: `инструкции ${bytes} байт > ${MAX_BYTES}` });
  }
  return {
    ok: findings.every((item) => item.level !== "error"),
    root: result.root,
    files: [...seenFiles],
    bytes,
    findings,
  };
}
