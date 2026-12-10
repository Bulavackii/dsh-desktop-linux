#!/usr/bin/env node
// Memory-specific tests: detection, bounded local scan, redaction, digest and
// the project_memory tool. Runs without DSH; the plugin gets a fake Cordis ctx.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const root = path.resolve(import.meta.dirname, "..");
const home = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-memory-test-"));
const project = path.join(home, "clinic-app");
fs.mkdirSync(path.join(project, "src"), { recursive: true });
fs.mkdirSync(path.join(project, "tests"), { recursive: true });
fs.mkdirSync(path.join(project, ".git", "refs", "heads"), { recursive: true });
fs.writeFileSync(path.join(project, ".git", "HEAD"), "ref: refs/heads/main\n");
fs.writeFileSync(path.join(project, ".git", "refs", "heads", "main"), "abcdef1234567890abcdef1234567890abcdef12\n");
fs.writeFileSync(path.join(project, ".git", "config"), "[remote \"origin\"]\n\turl = https://github.com/acme/clinic-app.git\n");
fs.writeFileSync(path.join(project, "package.json"), JSON.stringify({
  name: "clinic-app",
  version: "1.2.3",
  description: "Clinic portal",
  scripts: { dev: "vite", build: "vite build", test: "vitest run", lint: "eslint ." },
  dependencies: { react: "^19.0.0", pg: "^8.0.0" },
  devDependencies: { vite: "^7.0.0", typescript: "^5.0.0", vitest: "^3.0.0" },
}, null, 2));
fs.writeFileSync(path.join(project, "README.md"), "# Clinic App\n\nClinic portal for patients. Contact test@example.com or +7 999 123-45-67.\n");
fs.writeFileSync(path.join(project, "AGENTS.md"), "# Rules\n\n- Be careful with production.\n");
fs.writeFileSync(path.join(project, "src", "index.ts"), "export const app = true;\n");
fs.writeFileSync(path.join(project, "tests", "app.test.ts"), "test('ok', () => {});\n");
fs.writeFileSync(path.join(project, ".env"), "DB_PASSWORD=supersecret123\n");
fs.writeFileSync(path.join(project, ".env.example"), "DB_URL=\nAPI_KEY=\n");
fs.writeFileSync(path.join(project, "docker-compose.yml"), "services:\n  postgres:\n    image: postgres\n  redis:\n    image: redis\n");

// A dossier that arrived from another machine (bridge / profile transfer)
// before this machine registered the project: it must be adopted, not cloned.
fs.mkdirSync(path.join(home, "projects-memory", "clinic-app"), { recursive: true });
fs.writeFileSync(
  path.join(home, "projects-memory", "clinic-app", "PROJECT.md"),
  "# Clinic App\n\n- Slug: `clinic-app`\n\n## Паспорт\n- Назначение: synced from another machine\n",
);

process.env.DSH_HOME = home;
const scan = await import(pathToFileURL(path.join(root, "plugins/dsh-project-memory/scan.js")).href);

/* detection */
assert.equal(scan.detectProject(path.join(project, "src"))?.root, project);
assert.equal(scan.detectProject(home), undefined);
assert.deepEqual(scan.detectChildProjects(home), [project]);

/* scan facts */
const facts = scan.scanProject(project);
assert.ok(facts.stack.labels.includes("React"), "React detected");
assert.ok(facts.stack.labels.includes("Vite"), "Vite detected");
assert.ok(facts.stack.labels.includes("TypeScript"), "TypeScript detected");
assert.ok(facts.stack.databases.includes("PostgreSQL"), "PostgreSQL detected");
assert.ok(facts.commands.some((item) => item.command === "npm run test"), "test command detected");
assert.ok(facts.entryPoints.includes("src/index.ts"), "entry point detected");
assert.ok(facts.env.exampleKeys.includes("DB_URL"), "env keys read from template");
assert.equal(facts.env.exampleKeys.includes("DB_PASSWORD"), false, "real .env is never read");
assert.equal(facts.docs.summary.includes("test@example.com"), false, "email redacted");
assert.equal(facts.docs.summary.includes("123-45-67"), false, "phone redacted");
assert.equal(JSON.stringify(facts).includes("supersecret123"), false, "secret value never stored");
assert.ok(facts.warnings.some((warning) => warning.includes(".env")), "missing secret warning present");

/* redaction */
const redacted = scan.redactText("DB_PASSWORD=supersecret123 Bearer abc.def.ghi test@example.com +7 999 123-45-67 postgres://user:pass@db/app");
assert.equal(redacted.includes("supersecret123"), false);
assert.equal(redacted.includes("test@example.com"), false);
assert.equal(redacted.includes("123-45-67"), false);
assert.equal(redacted.includes("user:pass"), false);
assert.match(redacted, /\[REDACTED/);

/* auto block is replaceable, not duplicated */
const block = scan.renderAutoSections(facts).PROJECT;
assert.match(block, /AUTO-SCAN:START/);
const merged = scan.mergeAutoBlock("# Existing\n", block);
assert.equal((merged.match(/AUTO-SCAN:START/gu) ?? []).length, 1);
const mergedTwice = scan.mergeAutoBlock(merged, block);
assert.equal((mergedTwice.match(/AUTO-SCAN:START/gu) ?? []).length, 1);
assert.match(mergedTwice, /Existing/);

/* plugin: auto-registration, digest and tool */
const memory = await import(pathToFileURL(path.join(root, "plugins/dsh-project-memory/index.js")).href);
const session = {
  id: "session-memory-test",
  header: { cwd: project, origin: "user" },
  surface: { nodes: [] },
  seq: 0,
  eventAt() { return undefined; },
  requestContext() { return { contextWindow: 128000 }; },
};
const contexts = [];
const tools = [];
const commands = [];
const ctx = {
  logger: { info() {}, warn() {}, debug() {}, error() {} },
  get(name) {
    if (name === "workingDirectory") return { get: () => project };
    if (name === "sessions") return { get: () => session };
    return undefined;
  },
  effect(fn) { const disposer = fn(); return () => { if (typeof disposer === "function") disposer(); }; },
  systemPrompt: { context(section) { contexts.push(section); return () => {}; } },
  tools: { register(definition) { tools.push(definition); return () => {}; } },
  on() {},
  inject(_names, callback) { callback({ commands: { register(definition) { commands.push(definition); return () => {}; } } }); },
};
await memory.apply(ctx);
assert.equal(contexts.length, 1, "digest context registered");
assert.equal(tools.length, 1, "project_memory tool registered");
assert.equal(commands.length, 2, "remember and memory commands registered");
assert.deepEqual(commands.map((command) => command.name).sort(), ["memory", "remember"]);

const digest = contexts[0].text({ agent: { id: session.id, session } });
assert.match(digest, /<project-memory/);
assert.match(digest, /Автоскан проекта/);
assert.match(digest, /React/);
assert.match(digest, /npm run test/);
assert.equal(digest.includes("supersecret123"), false, "digest has no secret");
assert.ok(digest.length <= 2800, "digest respects the default budget");
assert.ok(fs.existsSync(path.join(home, "projects-memory", "registry.json")), "registry written");
assert.ok(fs.existsSync(path.join(home, "projects-memory", "clinic-app", "scan.json")), "scan cached");
const registry = JSON.parse(fs.readFileSync(path.join(home, "projects-memory", "registry.json"), "utf8"));
assert.equal(registry.projects.length, 1, "synced dossier produces one project");
assert.equal(registry.projects[0].slug, "clinic-app", "synced dossier keeps its slug");
assert.equal(fs.existsSync(path.join(home, "projects-memory", "clinic-app-2")), false, "no duplicate dossier");
const projectFile = fs.readFileSync(path.join(home, "projects-memory", "clinic-app", "PROJECT.md"), "utf8");
assert.match(projectFile, /synced from another machine/, "synced dossier content is preserved");
assert.match(projectFile, /AUTO-SCAN:START/);
assert.match(projectFile, /- Стек: .*React/, "passport stack is filled from the scan");
assert.equal((projectFile.match(/AUTO-SCAN:START/gu) ?? []).length, 1, "auto block appears once");

const tool = tools[0];
const brief = await tool.execute({ action: "brief" }, { agent: { id: session.id, session } });
assert.match(brief.text, /clinic-app/);
assert.match(brief.text, /React/);
assert.ok(brief.text.length <= 2400, "brief is bounded");

const rescanned = await tool.execute({ action: "scan" }, { agent: { id: session.id, session } });
assert.match(rescanned.text, /Автоскан/);
const projectAfterScan = fs.readFileSync(path.join(home, "projects-memory", "clinic-app", "PROJECT.md"), "utf8");
assert.equal((projectAfterScan.match(/AUTO-SCAN:START/gu) ?? []).length, 1, "rescan replaces the auto block");

const status = await tool.execute({ action: "status" }, { agent: { id: session.id, session } });
assert.match(status.text, /Автоскан:/);
assert.match(status.text, /Дайджест: ~/);

const health = await tool.execute({ action: "health" }, { agent: { id: session.id, session } });
assert.match(health.text, /Project health/);
assert.match(health.text, /clinic-app/);
assert.match(health.text, /Findings:/);
assert.equal(health.text.includes("supersecret123"), false, "health report has no secret");

const saved = await tool.execute({
  action: "update_section",
  file: "GOTCHAS",
  mode: "append",
  content: "- Пароль DB_PASSWORD=supersecret123 и почта test@example.com",
}, { agent: { id: session.id, session } });
assert.equal(saved.error, undefined, "update_section succeeds");
const gotchas = fs.readFileSync(path.join(home, "projects-memory", "clinic-app", "GOTCHAS.md"), "utf8");
assert.equal(gotchas.includes("supersecret123"), false, "secret redacted before write");
assert.equal(gotchas.includes("test@example.com"), false, "email redacted before write");

/* A registry copied from another machine points at its old absolute paths.
 * The project must be re-linked to the local checkout, not duplicated. */
const home2 = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-memory-relink-"));
const project2 = path.join(home2, "clinic-app");
fs.mkdirSync(project2, { recursive: true });
fs.writeFileSync(path.join(project2, "package.json"), JSON.stringify({ name: "clinic-app" }));
fs.mkdirSync(path.join(home2, "projects-memory", "clinic-app"), { recursive: true });
fs.writeFileSync(
  path.join(home2, "projects-memory", "clinic-app", "PROJECT.md"),
  "# Clinic App\n\n- Slug: `clinic-app`\n\n## Паспорт\n- Назначение: imported from another machine\n",
);
fs.writeFileSync(
  path.join(home2, "projects-memory", "registry.json"),
  JSON.stringify({
    version: 1,
    settings: { digestBudgetChars: 2800, autoRegister: true, autoScan: true },
    projects: [{
      slug: "clinic-app",
      name: "Clinic App",
      roots: [path.join(home2, "old-machine", "clinic-app")],
      fingerprint: "path:old-machine/clinic-app",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    }],
  }),
);
process.env.DSH_HOME = home2;
const memory2 = await import(`${pathToFileURL(path.join(root, "plugins/dsh-project-memory/index.js")).href}?scenario=relink`);
const session2 = {
  id: "session-relink-test",
  header: { cwd: project2, origin: "user" },
  surface: { nodes: [] },
  seq: 0,
  eventAt() { return undefined; },
  requestContext() { return { contextWindow: 128000 }; },
};
const contexts2 = [];
const ctx2 = {
  logger: { info() {}, warn() {}, debug() {}, error() {} },
  get(name) {
    if (name === "workingDirectory") return { get: () => project2 };
    if (name === "sessions") return { get: () => session2 };
    return undefined;
  },
  effect(fn) { const disposer = fn(); return () => { if (typeof disposer === "function") disposer(); }; },
  systemPrompt: { context(section) { contexts2.push(section); return () => {}; } },
  tools: { register() { return () => {}; } },
  on() {},
  inject(_names, callback) { callback({ commands: { register() { return () => {}; } } }); },
};
await memory2.apply(ctx2);
contexts2[0].text({ agent: { id: session2.id, session: session2 } });
const registry2 = JSON.parse(fs.readFileSync(path.join(home2, "projects-memory", "registry.json"), "utf8"));
assert.equal(registry2.projects.length, 1, "imported registry keeps one project");
assert.equal(registry2.projects[0].slug, "clinic-app", "imported project keeps its slug");
assert.deepEqual(registry2.projects[0].roots, [project2], "imported project is re-linked to the local checkout");
assert.equal(fs.existsSync(path.join(home2, "projects-memory", "clinic-app-2")), false, "re-link does not duplicate the dossier");

console.log("memory tests: OK");
fs.rmSync(home, { recursive: true, force: true });
fs.rmSync(home2, { recursive: true, force: true });
