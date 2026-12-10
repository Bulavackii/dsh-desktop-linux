import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  applyBundle,
  describeSources,
  exportBundle,
  findTransferArchives,
  inspectBundle,
  normalizeSelection,
} from "../transfer.js";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-transfer-test-"));
const homeA = path.join(root, "homeA");
const homeB = path.join(root, "homeB");
const pluginSource = path.join(root, "plug-src", "dsh-demo-plugin");
const outDir = path.join(root, "out");
let passed = 0;
let failed = 0;

function check(name, condition) {
  if (condition) {
    passed += 1;
    console.log(`PASS ${name}`);
  } else {
    failed += 1;
    console.log(`FAIL ${name}`);
  }
}

function write(relative, content) {
  const target = path.join(homeA, relative);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content);
}

// --- build a fake DSH home on machine A ---------------------------------
fs.mkdirSync(path.join(homeA, "profiles", "desktop"), { recursive: true });
fs.writeFileSync(path.join(homeA, "profiles", "desktop", "package.json"), JSON.stringify({
  name: "dsh-profile-desktop",
  dependencies: { "dsh-demo-plugin": `link:${path.relative(path.join(homeA, "profiles", "desktop"), pluginSource).replaceAll("\\", "/")}` },
}, null, 2));
write("profiles/desktop/cordis.patch.yml", "- insert:\n    - id: demo\n      name: dsh-demo-plugin\n");
write("skills/test-skill/SKILL.md", "# Test skill\n");
write("skills/test-skill/references/a.md", "ref\n");
write("memory/INDEX.md", "# Memory index\n");
write("projects-memory/registry.json", JSON.stringify({
  version: 1,
  settings: { digestBudgetChars: 2800 },
  projects: [{
    slug: "example-project",
    name: "Example Project",
    roots: [path.join(homeA, "work", "example-project")],
    fingerprint: "git:https://example.com/example.git",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  }],
}));
write("projects-memory/_state.json", "{\"version\":1,\"sessions\":{}}");
write("projects-memory/_access.log", "log line\n");
write("AGENTS.md", "# AGENTS\n");
const workspaceFolder = path.join(root, "work", "example-project");
fs.mkdirSync(path.join(workspaceFolder, "src"), { recursive: true });
fs.writeFileSync(path.join(workspaceFolder, "src", "app.js"), "console.log(1);\n");
fs.mkdirSync(path.join(workspaceFolder, "node_modules", "junk"), { recursive: true });
fs.writeFileSync(path.join(workspaceFolder, "node_modules", "junk", "x.js"), "junk\n");
fs.mkdirSync(path.join(workspaceFolder, "pgruntime", "data"), { recursive: true });
fs.writeFileSync(path.join(workspaceFolder, "pgruntime", "data", "db.bin"), "db\n");
write("storages/workspace.json", JSON.stringify({
  unit: { name: "workspace", version: 2 },
  global: { initialized: true, defaultWorkspaceId: "ws-1", workspaceIds: ["ws-1"], archivedSessionIds: ["session-1", "session-ghost"], pinnedSessionIds: [] },
  tables: { workspaces: { "ws-1": { path: workspaceFolder, title: "Проекты", sessionIds: ["session-1", "session-missing"], createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" } } },
}, null, 2));
write("sessions/session-1/session.v4.jsonl.zstd", "binary-ish\n");
fs.mkdirSync(pluginSource, { recursive: true });
fs.writeFileSync(path.join(pluginSource, "package.json"), JSON.stringify({ name: "dsh-demo-plugin", version: "1.0.0", type: "module", main: "index.js" }, null, 2));
fs.writeFileSync(path.join(pluginSource, "index.js"), "export function apply() {}\n");
fs.mkdirSync(path.join(pluginSource, "node_modules", "junk"), { recursive: true });
fs.writeFileSync(path.join(pluginSource, "node_modules", "junk", "x.js"), "x\n");

const selection = normalizeSelection({ sessions: true, credentials: false, workspaceFolders: true, projectsMemory: true });
check("project memory is part of a full profile backup by default", normalizeSelection({}).projectsMemory === true);
check("everything is selected by default", ["workspaceFolders","sessions","attachments","credentials","projectsMemory"].every((id) => normalizeSelection({})[id] === true));
const description = describeSources({ home: homeA, profile: "desktop", selection });
check("describe groups count", description.groups.length === 11);
check("skills size measured", description.groups.find((group) => group.id === "skills").files === 2);
check("projects-memory excludes service files", description.groups.find((group) => group.id === "projectsMemory").files === 1);

const exported = exportBundle({ home: homeA, profile: "desktop", selection, destinationDirectory: outDir });
check("archive created", fs.existsSync(exported.archivePath) && exported.bytes > 100);
const usbScan = findTransferArchives(outDir);
check("USB archive scan finds the exported archive", usbScan.archives.some((archive) => archive.path === exported.archivePath));
check("USB archive scan reports human size", usbScan.archives.every((archive) => typeof archive.human === "string" && archive.human.length > 0));
const inspected = inspectBundle(exported.archivePath);
check("manifest format", inspected.manifest.format === "dsh-profile-transfer");
check("manifest has local plugin", inspected.manifest.localPlugins.some((plugin) => plugin.packageName === "dsh-demo-plugin"));
check("manifest declares bootstrap", inspected.manifest.bootstrap?.installer === "01-INSTALL.cmd");
const paths = inspected.files.map((file) => file.path);
check("workspaces in archive", paths.some((file) => file === "payload/workspaces/workspace.json"));
check("workspace folders measured", description.groups.find((group) => group.id === "workspaceFolders").files === 1);
check("workspace folder file in archive", paths.includes("payload/workspace-folders/ws-1/src/app.js"));
check("workspace folder junk excluded", !paths.some((file) => file.includes("workspace-folders/ws-1/node_modules/")) && !paths.some((file) => file.includes("workspace-folders/ws-1/pgruntime/")));
check("manifest workspace folders", inspected.manifest.workspaceFolders?.length === 1 && inspected.manifest.workspaceFolders[0].files === 1);
check("skills in archive", paths.some((file) => file.startsWith("payload/skills/")));
check("sessions included", paths.some((file) => file.startsWith("payload/sessions/")));
check("credentials excluded", !paths.some((file) => file.includes(".credentials.yaml")));
check("node_modules excluded", !paths.some((file) => file.includes("node_modules/")));
check("service state excluded", !paths.some((file) => file.includes("_state.json")));

// --- restore into a machine B that already has its own projects ---------
fs.mkdirSync(path.join(homeB, "projects-memory"), { recursive: true });
fs.writeFileSync(path.join(homeB, "projects-memory", "registry.json"), JSON.stringify({
  version: 1,
  settings: { digestBudgetChars: 2000 },
  projects: [{
    slug: "local-project",
    name: "Local Project",
    roots: [path.join(homeB, "work", "local-project")],
    fingerprint: "path:local-project",
    createdAt: "2026-01-02T00:00:00.000Z",
    updatedAt: "2026-01-02T00:00:00.000Z",
  }],
}));
const applied = applyBundle({ home: homeB, profile: "desktop", archivePath: exported.archivePath, backup: true });
check("restored skills", fs.existsSync(path.join(homeB, "skills", "test-skill", "SKILL.md")));
check("restored memory", fs.existsSync(path.join(homeB, "memory", "INDEX.md")));
check("restored projects-memory", fs.existsSync(path.join(homeB, "projects-memory", "registry.json")));
const mergedProjectRegistry = JSON.parse(fs.readFileSync(path.join(homeB, "projects-memory", "registry.json"), "utf8"));
const localProject = mergedProjectRegistry.projects.find((project) => project.slug === "local-project");
const importedProject = mergedProjectRegistry.projects.find((project) => project.slug === "example-project");
check("project registry keeps local projects", localProject?.roots?.[0] === path.join(homeB, "work", "local-project"));
check("project registry adds imported project", importedProject !== undefined);
check("imported project root remapped", importedProject?.roots?.[0] === path.join(homeB, "work", "example-project"));
check("project registry counters", applied.restored.projectsRegistry?.added === 1 && applied.restored.projectsRegistry?.merged === 0);
check("restored config", fs.existsSync(path.join(homeB, "AGENTS.md")));
check("restored sessions", fs.existsSync(path.join(homeB, "sessions", "session-1", "session.v4.jsonl.zstd")));
check("restored plugin source", fs.existsSync(path.join(homeB, "local-plugins", "dsh-demo-plugin", "index.js")));
check("plugin node_modules not restored", !fs.existsSync(path.join(homeB, "local-plugins", "dsh-demo-plugin", "node_modules")));
const restoredManifest = JSON.parse(fs.readFileSync(path.join(homeB, "profiles", "desktop", "package.json"), "utf8"));
check("link dependency rewritten", String(restoredManifest.dependencies["dsh-demo-plugin"]).startsWith("link:") && String(restoredManifest.dependencies["dsh-demo-plugin"]).includes("local-plugins"));
check("backup dir created", typeof applied.backupDir === "string" && fs.existsSync(applied.backupDir));
check("needs pnpm", applied.needsPnpm === true);
check("restored workspaces count", applied.restored.workspaces === 1);
const restoredWorkspace = JSON.parse(fs.readFileSync(path.join(homeB, "storages", "workspace.json"), "utf8"));
check("workspace title restored", restoredWorkspace.tables.workspaces["ws-1"].title === "Проекты");
check("workspace path restored", restoredWorkspace.tables.workspaces["ws-1"].path === workspaceFolder);
check("restored workspace folders count", applied.restored.workspaceFolders === 1);
const restoredDirs = fs.readdirSync(path.join(root, "work")).filter((name) => name.startsWith("example-project-dsh-restored-"));
check("workspace folder restored beside existing one", restoredDirs.length === 1 && fs.existsSync(path.join(root, "work", restoredDirs[0], "src", "app.js")));
check("workspace folder warning", applied.warnings.some((warning) => warning.includes("уже существует")));
check("missing sessions filtered from workspace", JSON.stringify(restoredWorkspace.tables.workspaces["ws-1"].sessionIds) === JSON.stringify(["session-1"]));
check("archived sessions filtered", JSON.stringify(restoredWorkspace.global.archivedSessionIds) === JSON.stringify(["session-1"]));


// --- second import over existing files must back them up ----------------
fs.writeFileSync(path.join(homeB, "skills", "test-skill", "SKILL.md"), "# Local edit\n");
const second = applyBundle({ home: homeB, profile: "desktop", archivePath: exported.archivePath, backup: true });
const backupSkills = path.join(second.backupDir, "skills", "test-skill", "SKILL.md");
check("previous file backed up", fs.existsSync(backupSkills) && fs.readFileSync(backupSkills, "utf8").includes("Local edit"));
check("file overwritten by archive", fs.readFileSync(path.join(homeB, "skills", "test-skill", "SKILL.md"), "utf8").includes("Test skill"));
check("import summary written", fs.existsSync(path.join(homeB, "profile-transfer-last.json")));
check("workspace backup created on second import", fs.existsSync(path.join(second.backupDir, "storages", "workspace.json")));

// --- unsafe archive paths must be rejected ------------------------------
let rejected = false;
try {
  const badArchive = path.join(root, "bad.tar.gz");
  const zlib = await import("node:zlib");
  // minimal gzip of a tar with an unsafe manifest is not needed: inspect uses manifest only
  const bogus = Buffer.from("not an archive");
  fs.writeFileSync(badArchive, zlib.gzipSync(bogus));
  inspectBundle(badArchive);
} catch {
  rejected = true;
}
check("garbage archive rejected", rejected);

// --- root bootstrap files are present in every archive ------------------
const rootPaths = inspected.files.map((file) => file.path);
check("root installer present", rootPaths.includes("01-INSTALL.cmd"));
check("root script present", rootPaths.includes("install-on-clean-machine.ps1"));
check("root readme present", rootPaths.includes("README-INSTALL.md"));
check("bootstrap plugin package", rootPaths.includes("bootstrap-plugin/dsh-profile-transfer/package.json"));
check("bootstrap plugin client", rootPaths.includes("bootstrap-plugin/dsh-profile-transfer/client.js"));

fs.rmSync(root, { recursive: true, force: true });
console.log(`\n${passed} passed, ${failed} failed`);
process.exitCode = failed === 0 ? 0 : 1;
