import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { createSyncService } from "../lib/sync.js";
import * as st from "../lib/state.js";
import { runGit } from "../lib/github.js";
import { cleanup, makeHome, readDossier, sampleEntry, sampleJournal, templateFiles, tempRoot } from "../support/helpers.mjs";

const FINGERPRINT = "git:https://example.org/demo.git";

function projectFolder() {
  return `demo--${st.projectKeyFor(FINGERPRINT).slice(0, 8)}`;
}

function filledFiles(scanMarker = "A-SCAN") {
  const auto = scanMarker
    ? `<!-- AUTO-SCAN:START v1 -->\n## Автоскан\n- ${scanMarker}\n<!-- AUTO-SCAN:END -->\n\n`
    : "";
  return {
    "PROJECT.md": "# Demo\n\n- Назначение: тестовый проект\n- Стек: Node.js\n",
    "ARCHITECTURE.md": "# Архитектура — Demo\n\n## Обзор\nОдин модуль.\n",
    "CODE-MAP.md": "# Карта кода — Demo\n\n## Точки входа\n- src/index.js\n",
    "INVARIANTS.md": "# Инварианты и запреты — Demo\n\n- Не трогать прод без бэкапа\n",
    "GOTCHAS.md": `# Грабли и решения — Demo\n\n${auto}- исходный факт\n`,
    "RUNBOOK.md": "# Runbook — Demo\n\n## Локальный запуск\nЗапуск выполняется командой npm start.\n",
    "JOURNAL/2026-11.md": sampleJournal([sampleEntry("2026-11-01", "старт", "- общая запись")]),
  };
}

async function createRemote(root) {
  const remote = path.join(root, "exchange.git");
  const init = await runGit(["init", "--bare", remote]);
  assert.equal(init.ok, true, init.stderr);
  return remote;
}

async function configure(home, remote) {
  await st.saveConfig(home, {
    ...(await st.loadConfig(home)),
    repo: remote,
    branch: "main",
    enabled: true,
    autoSync: true,
  });
}

async function inspectRemote(root, remote) {
  const dir = path.join(root, `inspect-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`);
  const result = await runGit(["clone", "--branch", "main", remote, dir]);
  assert.equal(result.ok, true, result.stderr);
  return dir;
}

async function appendFile(file, text) {
  const current = await fs.readFile(file, "utf8").catch(() => "");
  await fs.writeFile(file, `${current}${text}`, "utf8");
}

async function setupPair(t) {
  const root = await tempRoot();
  t.after(() => cleanup(root));
  const remote = await createRemote(root);
  const a = await makeHome(root, "machineA", { files: filledFiles("A-SCAN") });
  const b = await makeHome(root, "machineB", { files: templateFiles() });
  await configure(a.home, remote);
  await configure(b.home, remote);
  const serviceA = createSyncService({ home: a.home });
  const serviceB = createSyncService({ home: b.home });
  await serviceA.init();
  await serviceB.init();
  await serviceA.syncNow();
  await serviceB.syncNow();
  return { root, remote, a, b, serviceA, serviceB };
}

test("first machine seeds the exchange repo, second machine bootstraps from templates", async (t) => {
  const root = await tempRoot();
  t.after(() => cleanup(root));
  const remote = await createRemote(root);
  const a = await makeHome(root, "machineA", { files: filledFiles("A-SCAN") });
  const b = await makeHome(root, "machineB", { files: templateFiles() });
  await configure(a.home, remote);
  await configure(b.home, remote);
  const serviceA = createSyncService({ home: a.home });
  const serviceB = createSyncService({ home: b.home });
  await serviceA.init();
  await serviceB.init();

  await serviceA.syncNow();
  const statusA = await serviceA.status();
  assert.equal(statusA.configured, true);
  assert.ok(statusA.lastSyncAt, "first sync must set lastSyncAt");

  const inspected = await inspectRemote(root, remote);
  const remoteProject = path.join(inspected, "projects", projectFolder());
  const remoteGotchas = await fs.readFile(path.join(remoteProject, "GOTCHAS.md"), "utf8");
  assert.match(remoteGotchas, /исходный факт/u);
  const meta = JSON.parse(await fs.readFile(path.join(remoteProject, "project.json"), "utf8"));
  assert.equal(meta.fingerprint, FINGERPRINT);

  await serviceB.syncNow();
  const filesB = await readDossier(b.dossier);
  assert.match(filesB["PROJECT.md"], /тестовый проект/u);
  assert.match(filesB["GOTCHAS.md"], /исходный факт/u);
  assert.equal(filesB["PROJECT.md"].includes("(не заполнено)"), false);
  assert.equal((await serviceB.status()).projects.find((project) => project.slug === "demo").status, "synced");
});

test("asynchronous additions from two machines are combined, not overwritten", async (t) => {
  const { root, remote, a, b, serviceA, serviceB } = await setupPair(t);

  await appendFile(path.join(a.dossier, "GOTCHAS.md"), "- факт с машины A\n");
  await appendFile(path.join(a.dossier, "JOURNAL/2026-11.md"), `${sampleEntry("2026-11-02", "правка A", "- запись A")}\n\n`);
  await serviceA.syncNow();

  await appendFile(path.join(b.dossier, "GOTCHAS.md"), "- факт с машины B\n");
  await appendFile(path.join(b.dossier, "JOURNAL/2026-11.md"), `${sampleEntry("2026-11-02", "правка B", "- запись B")}\n\n`);
  await serviceB.syncNow();
  assert.equal((await serviceB.status()).conflicts.length, 0, "additive bullets must merge without conflicts");

  const inspected = await inspectRemote(root, remote);
  const remoteProject = path.join(inspected, "projects", projectFolder());
  const gotchas = await fs.readFile(path.join(remoteProject, "GOTCHAS.md"), "utf8");
  assert.match(gotchas, /факт с машины A/u);
  assert.match(gotchas, /факт с машины B/u);
  const journal = await fs.readFile(path.join(remoteProject, "JOURNAL/2026-11.md"), "utf8");
  assert.match(journal, /запись A/u);
  assert.match(journal, /запись B/u);

  await serviceA.syncNow();
  const filesA = await readDossier(a.dossier);
  assert.match(filesA["GOTCHAS.md"], /факт с машины B/u);
});

test("same-line edits produce a conflict card and can be resolved with the GitHub side", async (t) => {
  const { a, b, serviceA, serviceB } = await setupPair(t);

  const runbookA = path.join(a.dossier, "RUNBOOK.md");
  const runbookB = path.join(b.dossier, "RUNBOOK.md");
  await fs.writeFile(runbookA, (await fs.readFile(runbookA, "utf8")).replace("Запуск выполняется командой npm start.", "Запуск выполняется в режиме watch."), "utf8");
  await fs.writeFile(runbookB, (await fs.readFile(runbookB, "utf8")).replace("Запуск выполняется командой npm start.", "Запуск выполняется в режиме production."), "utf8");

  await serviceA.syncNow();
  await serviceB.syncNow();
  const status = await serviceB.status();
  assert.ok(status.conflicts.length >= 1, "same-line edits must be reported as a conflict");
  const conflict = status.conflicts[0];
  assert.match(conflict.path, /RUNBOOK|PROJECT/u);
  const localBefore = await readDossier(b.dossier);
  assert.match(localBefore[conflict.path], /режиме production/u, "local version stays untouched");

  await serviceB.resolveConflict(conflict.id, "remote");
  const after = await serviceB.status();
  assert.equal(after.conflicts.length, 0);
  const localAfter = await readDossier(b.dossier);
  assert.match(localAfter[conflict.path], /режиме watch/u);
});

test("conflict resolution with both sides keeps facts from both machines", async (t) => {
  const { a, b, serviceA, serviceB } = await setupPair(t);
  const runbookA = path.join(a.dossier, "RUNBOOK.md");
  const runbookB = path.join(b.dossier, "RUNBOOK.md");
  await fs.writeFile(runbookA, (await fs.readFile(runbookA, "utf8")).replace("Запуск выполняется командой npm start.", "Запуск: вариант A."), "utf8");
  await fs.writeFile(runbookB, (await fs.readFile(runbookB, "utf8")).replace("Запуск выполняется командой npm start.", "Запуск: вариант B."), "utf8");
  await serviceA.syncNow();
  await serviceB.syncNow();
  const status = await serviceB.status();
  assert.ok(status.conflicts.length >= 1);
  await serviceB.resolveConflict(status.conflicts[0].id, "both");
  const files = await readDossier(b.dossier);
  assert.match(files["RUNBOOK.md"], /вариант A/u);
  assert.match(files["RUNBOOK.md"], /вариант B/u);
});

test("secrets are redacted and home paths travel as a token", async (t) => {
  const root = await tempRoot();
  t.after(() => cleanup(root));
  const remote = await createRemote(root);
  const home = os.homedir();
  const files = filledFiles("A-SCAN");
  files["PROJECT.md"] = `# Demo\n\n- Назначение: тестовый проект\n- Корни: \`${home}\\work\\demo\`\n`;
  files["GOTCHAS.md"] = `${files["GOTCHAS.md"]}- password: supersecret\n`;
  const a = await makeHome(root, "machineA", { files });
  await configure(a.home, remote);
  const service = createSyncService({ home: a.home });
  await service.init();
  await service.syncNow();

  const inspected = await inspectRemote(root, remote);
  const remoteProject = path.join(inspected, "projects", projectFolder());
  const project = await fs.readFile(path.join(remoteProject, "PROJECT.md"), "utf8");
  const gotchas = await fs.readFile(path.join(remoteProject, "GOTCHAS.md"), "utf8");
  assert.match(project, /%DSH_HOME%/u);
  assert.equal(project.includes(home), false, "raw home path must not travel");
  assert.equal(gotchas.includes("supersecret"), false);
  assert.match(gotchas, /REDACTED/u);
});

test("history lists project commits and restores a previous version", async (t) => {
  const { root, remote, a, b, serviceA, serviceB } = await setupPair(t);

  await appendFile(path.join(a.dossier, "GOTCHAS.md"), "- факт для истории\n");
  await serviceA.syncNow();
  const history = await serviceA.history("demo");
  assert.ok(Array.isArray(history.commits) && history.commits.length >= 2, "history must contain sync commits");
  assert.equal(history.project.slug, "demo");
  const first = history.commits[0];
  assert.match(first.sha, /^[0-9a-f]{7,40}$/u);

  const filesA = await readDossier(a.dossier);
  assert.match(filesA["GOTCHAS.md"], /факт для истории/u);

  // restore the commit before the fact was added (the oldest listed commit has no fact)
  const oldest = history.commits[history.commits.length - 1];
  const restored = await serviceA.restoreVersion("demo", oldest.sha);
  assert.ok(restored.restored > 0);
  const after = await readDossier(a.dossier);
  assert.equal(after["GOTCHAS.md"].includes("факт для истории"), false, "restore must bring the old content back");

  await serviceB.syncNow();
  const filesB = await readDossier(b.dossier);
  assert.equal(filesB["GOTCHAS.md"].includes("факт для истории"), false, "restored state must propagate");

  await assert.rejects(() => serviceA.restoreVersion("demo", "deadbeef"), /не найдена|некоррект/u);
  await assert.rejects(() => serviceA.history("missing-project"), /не найден/u);
});

test("portable folder exports, scans and restores project dossiers", async (t) => {
  const { root, a, b, serviceA, serviceB } = await setupPair(t);
  const usb = path.join(root, "usb");
  await fs.mkdir(usb, { recursive: true });
  const exported = await serviceA.portableExport(usb);
  assert.equal(exported.projects.length, 1);
  const portableRoot = exported.root;
  const manifest = JSON.parse(await fs.readFile(path.join(portableRoot, "manifest.json"), "utf8"));
  assert.equal(manifest.format, "dsh-memory-portable");
  assert.equal(manifest.projects[0].slug, "demo");
  assert.ok(manifest.checksum);
  assert.ok((await serviceA.portableScan(usb)).projects.some((project) => project.slug === "demo" && project.status === "same"));
  assert.ok((await serviceB.portableScan(usb)).projects.some((project) => project.slug === "demo"));

  const c = await makeHome(root, "machineC", { files: templateFiles() });
  const serviceC = createSyncService({ home: c.home });
  await serviceC.init();
  const imported = await serviceC.portableImport(usb);
  assert.equal(imported.imported, 1);
  const restored = await readDossier(c.dossier);
  assert.match(restored["GOTCHAS.md"], /исходный факт/u);
  assert.doesNotMatch(restored["GOTCHAS.md"], /\(не заполнено\)/u);

  // Tampering with a payload file must be refused by the scan.
  const firstRelative = manifest.projects[0].files.find((file) => file.path === "GOTCHAS.md").path;
  const tampered = path.join(portableRoot, "projects", manifest.projects[0].folder, ...firstRelative.split("/"));
  await appendFile(tampered, "\nвзлом\n");
  await assert.rejects(() => serviceA.portableScan(usb), /контрольная сумма|tampered/u);
});

test("inaccessible repository is reported and does not corrupt local dossiers", async (t) => {
  const root = await tempRoot();
  t.after(() => cleanup(root));
  const a = await makeHome(root, "machineA", { files: filledFiles("A-SCAN") });
  const service = createSyncService({ home: a.home });
  await service.init();
  await assert.rejects(() => service.configure("C:\\definitely-missing-dsh-repo"), /доступ|репозитор/u);
  const files = await readDossier(a.dossier);
  assert.match(files["GOTCHAS.md"], /исходный факт/u);
});

test("non-git projects are reported as skipped", async (t) => {
  const root = await tempRoot();
  t.after(() => cleanup(root));
  const home = await makeHome(root, "machineA", { files: templateFiles(), fingerprint: "path:C:/work/demo" });
  const service = createSyncService({ home: home.home });
  await service.init();
  const status = await service.status();
  assert.equal(status.projects.length, 0);
  assert.ok(status.skipped.some((item) => item.reason.includes("link")));
});
