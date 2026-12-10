#!/usr/bin/env node
/**
 * Tests for plugins/dsh-quality-pipeline.
 *
 *   node tools/quality-pipeline-tests.mjs
 *
 * Covers the mission schema, the phase machine, evidence gating, the
 * unit-scoped gates, the acceptance runner (including the no-shell rule) and
 * the tool surface through `execute()`.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { makeToolDefinition } from "../plugins/dsh-quality-pipeline/index.js";
import {
  GATES,
  PROFILE_GATES,
  advancePhase,
  blockingGates,
  canEnterPhase,
  failGate,
  gateState,
  passGate,
  planUnit,
  progress,
  setUnitStatus,
} from "../plugins/dsh-quality-pipeline/lib/machine.js";
import { createMission, validateMission } from "../plugins/dsh-quality-pipeline/lib/schema.js";
import { autoAcceptance, autoStartMission, looksWeb } from "../plugins/dsh-quality-pipeline/lib/autostart.js";
import { normalizeBrief, normalizeVariants } from "../plugins/dsh-quality-pipeline/lib/design.js";
import { normalizePlan, normalizeProduct } from "../plugins/dsh-quality-pipeline/lib/prework.js";
import { appendEvidence, readEvidence, readMission, writeMission } from "../plugins/dsh-quality-pipeline/lib/store.js";
import { formatPromptLine, formatStatus } from "../plugins/dsh-quality-pipeline/lib/text.js";
import { splitCommand } from "../plugins/dsh-quality-pipeline/lib/acceptance.js";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-quality-tests-"));

/** Minimal complete art direction, so gate tests can focus on their own gate. */
function fulfillPrework(mission) {
  mission.design = mission.design ?? { brief: null, variants: [] };
  mission.design.brief = normalizeBrief({
    palette: [{ name: "bg", value: "#ffffff" }, { name: "text", value: "#111111" }, { name: "accent", value: "#8e2b18" }],
    typefaces: ["Inter"],
    scale: "1.25",
    rhythm: "4/8",
    references: [{ url: "https://a.example", date: "2026-11-01", take: "сетка" }, { url: "https://b.example", date: "2026-11-02", take: "тип" }],
  });
  mission.design.variants = normalizeVariants([{ title: "A", chosen: true }, { title: "B" }]);
  mission.design.product = normalizeProduct({
    audience: [{ who: "пациент", job: "записаться на приём" }],
    pages: ["/", "/uslugi"],
    success: [{ metric: "заявки", target: "20/мес" }],
    constraints: ["152-ФЗ"],
  });
  mission.design.references = [
    { url: "https://a.example", take: "сетка 1200 и ритм секций", metrics: { container: 1200, h1: 56 } },
    { url: "https://b.example", take: "типографика и воздух", metrics: { container: 1180, h1: 54 } },
  ];
  mission.plan = normalizePlan({
    steps: [
      { id: "s1", title: "токены", dependsOn: [] },
      { id: "s2", title: "главная", dependsOn: ["s1"] },
      { id: "s3", title: "услуги", dependsOn: ["s1"] },
    ],
    risks: [
      { title: "нет фото", mitigation: "заглушки" },
      { title: "нет текстов", mitigation: "рыба" },
      { title: "юрист", mitigation: "черновик" },
    ],
    blockers: [],
  });
  return mission;
}
const completed = [];

async function group(name, fn) {
  await fn();
  completed.push(name);
  console.log(`ok - ${name}`);
}

function cwdOf(name) {
  const dir = path.join(root, name);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

const gate = (id) => GATES.find((item) => item.id === id);
assert.equal(GATES.length, 14);
assert.equal(gate("G4").unitScoped, true);
assert.equal(gate("G1").unitScoped, false);
assert.deepEqual(PROFILE_GATES.fast, ["G0", "G4", "G11"]);
assert.equal(PROFILE_GATES.turnkey.length, 14);

await group("createMission fills a valid standard mission", () => {
  const mission = createMission({ task: "Редизайн клиники", type: "cms", stack: ["wordpress"], units: ["Главная"], acceptance: [{ title: "audit", command: "node qa.mjs" }] });
  assert.equal(mission.version, 1);
  assert.equal(mission.phase, "research");
  assert.equal(mission.profile, "standard");
  assert.equal(mission.units.length, 1);
  assert.equal(mission.units[0].id, "u1");
  assert.equal(mission.acceptance[0].id, "a1");
  const checked = validateMission(mission);
  assert.equal(checked.ok, true, checked.errors.join(", "));
});

await group("validateMission rejects an unknown phase and profile", () => {
  const bad = { ...createMission({ task: "x" }), phase: "deploy", profile: "ultra" };
  const checked = validateMission(bad);
  assert.equal(checked.ok, false);
  assert.ok(checked.errors.some((error) => error.includes("phase")));
  assert.ok(checked.errors.some((error) => error.includes("profile")));
});

await group("a gate without evidence stays pending", () => {
  const mission = createMission({ task: "x" });
  const result = passGate(mission, "G7", { evidence: "short" });
  assert.equal(result.ok, false);
  assert.match(result.reason, /доказательство/u);
  assert.equal(gateState(mission, "G7").status, "pending");
});

await group("a gate with evidence passes and is recorded in history", () => {
  const mission = createMission({ task: "x" });
  const result = passGate(mission, "G7", { evidence: "LCP 740 мс, CLS 0.003 (docs/perf.md)" });
  assert.equal(result.ok, true);
  assert.equal(gateState(mission, "G7").status, "passed");
  assert.ok(mission.history.some((line) => line.includes("G7 passed")));
});

await group("failGate marks the gate failed", () => {
  const mission = createMission({ task: "x" });
  passGate(mission, "G7", { evidence: "LCP 740 мс, CLS 0.003 (docs/perf.md)" });
  failGate(mission, "G7", { evidence: "LCP 4.2 с" });
  assert.equal(gateState(mission, "G7").status, "failed");
});

await group("phase transition is blocked until required gates are green", () => {
  const mission = createMission({ task: "x", profile: "standard" });
  fulfillPrework(mission);
  const blocked = canEnterPhase(mission, "plan");
  assert.equal(blocked.ok, false);
  assert.ok(blocked.missing.includes("G0"));
  assert.ok(blockingGates(mission, "plan").includes("G1"));
  assert.equal(advancePhase(mission, "plan").ok, false);
  passGate(mission, "G0", { evidence: "mission.json: 3 единицы и 2 проверки с командами" });
  passGate(mission, "G1", { evidence: "docs/01-research.md: 4 референса, 6 практик, 3 нормы" });
  const moved = advancePhase(mission, "plan");
  assert.equal(moved.ok, true, moved.reason);
  assert.equal(mission.phase, "plan");
});

await group("fast profile needs three gates only", () => {
  const mission = createMission({ task: "x", profile: "fast" });
  passGate(mission, "G0", { evidence: "mission.json: 1 единица, 1 проверка" });
  const result = advancePhase(mission, "handoff");
  assert.equal(result.ok, false, "acceptance must still block handoff");
  assert.equal(progress(mission).required.length, 3);
});

await group("unit-scoped gate requires an existing unit", () => {
  const mission = createMission({ task: "x" });
  const missing = passGate(mission, "G4", { evidence: "overflow 0 console 0 markup 0 matrix 4/4", unit: "u9" });
  assert.equal(missing.ok, false);
  assert.match(missing.reason, /единица не найдена/u);
  planUnit(mission, { name: "Главная", dod: ["audit matrix=full", "a11y serious 0"] });
  const noUnit = passGate(mission, "G4", { evidence: "overflow 0 console 0 markup 0 matrix 4/4" });
  assert.equal(noUnit.ok, false);
  assert.match(noUnit.reason, /привязан к единице/u);
  const ok = passGate(mission, "G4", { evidence: "overflow 0 console 0 markup 0 matrix 4/4", unit: "u1" });
  assert.equal(ok.ok, true);
  assert.equal(gateState(mission, "G4").units.u1.status, "passed");
  assert.equal(gateState(mission, "G4").status, "passed");
});

await group("unit cannot be done while its gates are red", () => {
  const mission = createMission({ task: "x", profile: "standard", units: ["Главная"] });
  mission.units[0].dod = ["audit matrix=full"];
  const blocked = setUnitStatus(mission, "u1", "done");
  assert.equal(blocked.ok, false);
  assert.match(blocked.reason, /G4/u);
  passGate(mission, "G4", { evidence: "audit matrix=full: overflow 0 console 0 markup 0 4/4", unit: "u1" });
  passGate(mission, "G5", { evidence: "interact: 4/4 сценария (menu, lang, form, modal)", unit: "u1" });
  passGate(mission, "G6", { evidence: "a11y: critical 0 serious 0 contrast-fail 0 tap<24 0", unit: "u1" });
  const done = setUnitStatus(mission, "u1", "done");
  assert.equal(done.ok, true, done.reason);
  assert.equal(done.unit.status, "done");
});

await group("acceptance runner: PASS closes G11 and unlocks handoff", async () => {
  const cwd = cwdOf("accept-pass");
  const tool = makeToolDefinition();
  const exec = { agent: { session: { header: { cwd } } } };
  const started = await tool.execute({ action: "start", task: "Проверка приёмки", profile: "fast", units: ["Главная"], acceptance: [{ title: "ok", command: 'node -e "process.exit(0)"' }] }, exec);
  assert.equal(started.ok, true, started.text);
  await tool.execute({ action: "plan", name: "Главная" }, exec);
  await tool.execute({ action: "gate", id: "G0", evidence: "mission.json: 1 единица, 1 проверка с командой" }, exec);
  await tool.execute({ action: "gate", id: "G4", unit: "u1", evidence: "audit matrix=full: overflow 0 console 0 markup 0 4/4" }, exec);
  const dry = await tool.execute({ action: "accept" }, exec);
  assert.equal(dry.ok, true);
  assert.match(dry.text, /dry-run/u);
  const run = await tool.execute({ action: "accept", run: true }, exec);
  assert.equal(run.ok, true, run.text);
  assert.match(run.text, /G11 закрыт автоматически/u);
  const mission = readMission(cwd);
  assert.equal(mission.gates.G11.status, "passed");
  const handoff = await tool.execute({ action: "phase", to: "handoff" }, exec);
  assert.equal(handoff.ok, true, handoff.text);
});

await group("acceptance runner: a failing command keeps G11 open", async () => {
  const cwd = cwdOf("accept-fail");
  const tool = makeToolDefinition();
  const exec = { agent: { session: { header: { cwd } } } };
  await tool.execute({ action: "start", task: "x", profile: "fast", acceptance: [{ title: "fails", command: 'node -e "process.exit(3)"' }] }, exec);
  const run = await tool.execute({ action: "accept", run: true }, exec);
  assert.equal(run.ok, false);
  const mission = readMission(cwd);
  assert.notEqual(mission.gates.G11.status, "passed");
  assert.notEqual(mission.gates.G11.status, undefined);
  const handoff = await tool.execute({ action: "phase", to: "handoff" }, exec);
  assert.equal(handoff.ok, false);
  assert.match(handoff.text, /приёмка|гейты/u);
});

await group("command splitter refuses shell metacharacters", () => {
  assert.deepEqual(splitCommand('node qa.mjs audit --url "https://example.com/a b"').argv, ["node", "qa.mjs", "audit", "--url", "https://example.com/a b"]);
  for (const forbidden of ["node x; rm -rf /", "node x | tee log", "node x > out.txt", "node $(whoami)", "node x && node y"]) {
    assert.equal(splitCommand(forbidden).ok, false, forbidden);
  }
  assert.equal(splitCommand("").ok, false);
  assert.equal(splitCommand('node "unclosed').ok, false);
});

await group("store roundtrip keeps the mission and prunes nothing it should keep", () => {
  const cwd = cwdOf("store");
  const mission = createMission({ task: "roundtrip" });
  writeMission(cwd, mission);
  const back = readMission(cwd);
  assert.equal(back.task, "roundtrip");
  appendEvidence(cwd, { kind: "audit", value: "ok", note: "overflow 0" });
  const rows = readEvidence(cwd);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].kind, "audit");
  assert.ok(rows[0].at);
});

await group("status text names the blockers and the next phase", () => {
  const mission = createMission({ task: "Блокеры", profile: "standard", units: ["Главная"] });
  const text = formatStatus(mission);
  assert.match(text, /Фаза: research/u);
  assert.match(text, /Что мешает сдаче/u);
  assert.match(text, /G0/u);
  assert.match(text, /Следующая фаза: plan/u);
});

await group("prompt line is short and states the phase", () => {
  const mission = createMission({ task: "x" });
  const line = formatPromptLine(mission);
  assert.match(line, /<quality-state>/u);
  assert.match(line, /phase=research/u);
  assert.ok(line.length < 420, `prompt line too long: ${line.length}`);
  assert.match(formatPromptLine(null), /Миссии нет/u);
});

await group("tool: start, status, list, evidence, reset", async () => {
  const cwd = cwdOf("tool");
  const tool = makeToolDefinition();
  const exec = { agent: { session: { header: { cwd } } } };
  const missing = await tool.execute({ action: "status" }, exec);
  assert.equal(missing.ok, true);
  assert.match(missing.text, /миссии нет/u);
  const started = await tool.execute({ action: "start", task: "tool test", profile: "turnkey" }, exec);
  assert.equal(started.ok, true, started.text);
  const again = await tool.execute({ action: "start", task: "tool test" }, exec);
  assert.equal(again.ok, false);
  assert.match(again.text, /force=true/u);
  const status = await tool.execute({ action: "status" }, exec);
  assert.match(status.text, /Профиль: turnkey/u);
  const list = await tool.execute({ action: "list" }, exec);
  assert.match(list.text, /G12/u);
  const evidence = await tool.execute({ action: "evidence", kind: "note", value: "1", note: "просто запись" }, exec);
  assert.equal(evidence.ok, true);
  assert.equal(readEvidence(cwd).length >= 1, true);
  const blocked = await tool.execute({ action: "reset" }, exec);
  assert.equal(blocked.ok, false);
  const reset = await tool.execute({ action: "reset", confirm: true }, exec);
  assert.equal(reset.ok, true);
  assert.equal(readMission(cwd), null);
});

await group("tool: unknown action and unknown gate are errors, not crashes", async () => {
  const cwd = cwdOf("errors");
  const tool = makeToolDefinition();
  const exec = { agent: { session: { header: { cwd } } } };
  const bad = await tool.execute({ action: "deploy" }, exec);
  assert.equal(bad.ok, false);
  assert.match(bad.text, /неизвестное действие/u);
  await tool.execute({ action: "start", task: "errors" }, exec);
  const gateBad = await tool.execute({ action: "gate", id: "G99", evidence: "x".repeat(20) }, exec);
  assert.equal(gateBad.ok, false);
  assert.match(gateBad.text, /Гейт не найден/u);
});

await group("zero-config: a web project gets a mission automatically", () => {
  const home = path.join(root, "auto-home");
  fs.mkdirSync(home, { recursive: true });
  const previous = process.env.DSH_HOME;
  process.env.DSH_HOME = home;
  try {
    const web = path.join(root, "auto-web");
    fs.mkdirSync(web, { recursive: true });
    fs.writeFileSync(path.join(web, "wp-config.php"), "<?php", "utf8");
    fs.writeFileSync(path.join(web, "package.json"), JSON.stringify({ name: "site", scripts: { test: "node --test" } }), "utf8");
    fs.mkdirSync(path.join(web, "ops", "design-qa"), { recursive: true });
    fs.writeFileSync(path.join(web, "ops", "design-qa", "qa.mjs"), "export {};\n", "utf8");

    assert.equal(looksWeb(web), true);
    const checks = autoAcceptance(web);
    assert.equal(checks.length, 2, JSON.stringify(checks));
    assert.equal(checks[0].command, "npm test");
    assert.match(checks[1].command, /ops\/design-qa\/qa\.mjs audit --matrix full/u);

    const created = autoStartMission(web);
    assert.equal(created.created, true, JSON.stringify(created));
    const mission = readMission(web);
    assert.equal(mission.profile, "standard");
    assert.equal(mission.autoStarted, true);
    assert.equal(mission.acceptance.length, 2);
    assert.equal(autoStartMission(web).created, false, "auto-start is idempotent");

    const lib = path.join(root, "auto-lib");
    fs.mkdirSync(lib, { recursive: true });
    fs.writeFileSync(path.join(lib, "package.json"), JSON.stringify({ name: "lib", dependencies: { express: "^4" } }), "utf8");
    assert.equal(looksWeb(lib), false);
    assert.equal(autoStartMission(lib).created, false);

    const kitRepo = path.join(root, "auto-kit");
    fs.mkdirSync(kitRepo, { recursive: true });
    fs.writeFileSync(path.join(kitRepo, "package.json"), JSON.stringify({ name: "dsh-desktop-kit" }), "utf8");
    fs.writeFileSync(path.join(kitRepo, "index.html"), "<html></html>", "utf8");
    assert.equal(autoStartMission(kitRepo).created, false, "the kit never scaffolds itself");

    fs.writeFileSync(path.join(home, "kit.settings.json"), JSON.stringify({ quality: { enabled: false } }), "utf8");
    const off = path.join(root, "auto-off");
    fs.mkdirSync(off, { recursive: true });
    fs.writeFileSync(path.join(off, "index.html"), "<html></html>", "utf8");
    assert.equal(autoStartMission(off).created, false, "quality.enabled=false disables auto-start");
  } finally {
    if (previous === undefined) delete process.env.DSH_HOME;
    else process.env.DSH_HOME = previous;
  }
});

await group("turnkey requires a release before handoff", async () => {
  const cwd = cwdOf("release-gate");
  const tool = makeToolDefinition();
  const exec = { agent: { session: { header: { cwd } } } };
  await tool.execute(
    {
      action: "start",
      task: "Релизная миссия",
      profile: "turnkey",
      units: ["Главная"],
      acceptance: [{ title: "ok", command: 'node -e "process.exit(0)"' }],
      release: [
        { title: "build", command: 'node -e "process.exit(0)"' },
        { title: "publish", command: 'node -e "process.exit(0)"' },
      ],
    },
    exec,
  );
  const accepted = await tool.execute({ action: "accept", run: true }, exec);
  assert.equal(accepted.ok, true, accepted.text);
  const dry = await tool.execute({ action: "release" }, exec);
  assert.equal(dry.ok, true);
  assert.match(dry.text, /2 шагов/u);
  const run = await tool.execute({ action: "release", run: true }, exec);
  assert.equal(run.ok, true, run.text);
  const mission = readMission(cwd);
  mission.units[0].dod = ["audit matrix=full"];
  assert.equal(mission.gates.G13.status, "passed");
  /* Everything else green → handoff opens; the release gate was the last blocker. */
  fulfillPrework(mission);
  mission.units[0].dod = ["audit matrix=full"];
  for (const id of ["G0", "G1", "G2", "G3", "G7", "G8", "G9", "G10"]) passGate(mission, id, { evidence: `gate ${id} evidence ok` });
  for (const id of ["G4", "G5", "G6"]) passGate(mission, id, { evidence: `unit ${id} evidence ok`, unit: "u1" });
  assert.equal(advancePhase(mission, "handoff").ok, true, "all gates green unlocks handoff");
});

await group("a red release gate blocks handoff even with everything else green", () => {
  const mission = createMission({
    task: "release pending",
    profile: "turnkey",
    units: ["Главная"],
    acceptance: [{ title: "ok", command: "node -e 1" }],
    release: [{ title: "publish", command: "node -e 1" }],
  });
  fulfillPrework(mission);
  mission.units[0].dod = ["audit matrix=full"];
  for (const id of ["G0", "G1", "G2", "G3", "G7", "G8", "G9", "G10"]) passGate(mission, id, { evidence: `gate ${id} evidence ok` });
  for (const id of ["G4", "G5", "G6"]) passGate(mission, id, { evidence: `unit ${id} evidence ok`, unit: "u1" });
  passGate(mission, "G11", { evidence: "acceptance 1/1 PASS (a1)" });
  mission.acceptance[0].status = "pass";
  failGate(mission, "G13", { evidence: "release 0/1 PASS" });
  const denied = advancePhase(mission, "handoff");
  assert.equal(denied.ok, false);
  assert.match(denied.reason, /релиз/u);
});

await group("a failing release step keeps G13 open and blocks handoff", async () => {
  const cwd = cwdOf("release-fail");
  const tool = makeToolDefinition();
  const exec = { agent: { session: { header: { cwd } } } };
  await tool.execute(
    {
      action: "start",
      task: "Плохой релиз",
      profile: "turnkey",
      acceptance: [{ title: "ok", command: 'node -e "process.exit(0)"' }],
      release: [{ title: "publish", command: 'node -e "process.exit(4)"' }],
    },
    exec,
  );
  await tool.execute({ action: "accept", run: true }, exec);
  const run = await tool.execute({ action: "release", run: true }, exec);
  assert.equal(run.ok, false);
  assert.notEqual(readMission(cwd).gates.G13.status, "passed");
  const handoff = await tool.execute({ action: "phase", to: "handoff" }, exec);
  assert.equal(handoff.ok, false);
});

await group("two failed attempts escalate instead of looping", () => {
  const mission = createMission({ task: "цикл" });
  const first = failGate(mission, "G7", { evidence: "LCP 4.2 с" });
  assert.equal(first.escalate, false);
  const second = failGate(mission, "G7", { evidence: "LCP 4.1 с" });
  assert.equal(second.escalate, true);
  assert.match(second.hint, /смените способ/u);
  passGate(mission, "G7", { evidence: "LCP 740 мс, стабильно" });
  assert.equal(gateState(mission, "G7").attempts, 0);
});

await group("G3 needs an art brief for standard and turnkey", () => {
  const mission = createMission({ task: "редизайн сайта", profile: "standard" });
  const blocked = passGate(mission, "G3", { evidence: "токены в tokens.css, дублей нет" });
  assert.equal(blocked.ok, false, blocked.reason);
  assert.match(blocked.reason, /направления|бриф/iu);
  const fast = createMission({ task: "мелкая правка", profile: "fast" });
  assert.equal(passGate(fast, "G3", { evidence: "токены в tokens.css" }).ok, true);
});

await group("two-variant trigger asks for variants and a choice", () => {
  const mission = createMission({ task: "премиальный редизайн клиники", profile: "standard" });
  mission.design.brief = normalizeBrief({
    palette: [{ name: "bg", value: "#ffffff" }, { name: "text", value: "#111111" }, { name: "accent", value: "#8e2b18" }],
    typefaces: ["Inter", "Lora"],
    scale: "1.25",
    rhythm: "4/8, --section-y 64",
    references: [
      { url: "https://example.com/a", date: "2026-11-01", take: "сетка" },
      { url: "https://example.com/b", date: "2026-11-02", take: "типографика" },
    ],
  });
  const noVariants = passGate(mission, "G3", { evidence: "токены готовы" });
  assert.equal(noVariants.ok, false);
  assert.match(noVariants.reason, /2–3 варианта/u);
  mission.design.variants = normalizeVariants([{ title: "A" }, { title: "B" }]);
  const noChoice = passGate(mission, "G3", { evidence: "токены готовы" });
  assert.equal(noChoice.ok, false);
  assert.match(noChoice.reason, /выбранный вариант/u);
  mission.design.variants[1].chosen = true;
  assert.equal(passGate(mission, "G3", { evidence: "токены готовы" }).ok, true);
});

await group("brief action stores the direction and marks the chosen variant", async () => {
  const cwd = cwdOf("brief");
  const tool = makeToolDefinition();
  const exec = { agent: { session: { header: { cwd } } } };
  await tool.execute({ action: "start", task: "новый сайт клиники", profile: "turnkey" }, exec);
  const empty = await tool.execute({ action: "brief" }, exec);
  assert.equal(empty.ok, true);
  assert.match(empty.text, /бриф не заполнен/u);
  const written = await tool.execute(
    {
      action: "brief",
      brief: {
        palette: [{ name: "bg", value: "#fff" }, { name: "text", value: "#111" }, { name: "accent", value: "#8e2b18" }],
        typefaces: ["Inter"],
        scale: "1.25",
        rhythm: "4/8",
        references: [{ url: "https://a", date: "2026-11-01", take: "сетка" }, { url: "https://b", date: "2026-11-02", take: "тип" }],
      },
      variants: [{ title: "Тихая бумага" }, { title: "Строгий швейцарский" }],
    },
    exec,
  );
  assert.equal(written.ok, true, written.text);
  const chosen = await tool.execute({ action: "brief", choose: "v2" }, exec);
  assert.equal(chosen.ok, true, chosen.text);
  assert.match(chosen.text, /выбран v2/u);
  const mission = readMission(cwd);
  assert.equal(mission.design.variants.filter((variant) => variant.chosen).length, 1);
});

await group("G0 needs the product brief, G2 needs a real plan", () => {
  const mission = createMission({ task: "x", profile: "standard" });
  const g0 = passGate(mission, "G0", { evidence: "mission.json: 2 units, 1 acceptance" });
  assert.equal(g0.ok, false);
  assert.match(g0.reason, /бриф|пользовател|страниц/iu);
  mission.design.product = normalizeProduct({
    audience: [{ who: "пациент", job: "записаться" }],
    pages: ["/"],
    success: [{ metric: "заявки", target: "20" }],
    constraints: ["152-ФЗ"],
  });
  assert.equal(passGate(mission, "G0", { evidence: "mission.json: 2 units, 1 acceptance" }).ok, true);

  const g2 = passGate(mission, "G2", { evidence: "docs/02-plan-forward.md + 03-plan-reverse.md" });
  assert.equal(g2.ok, false, "без шагов и рисков G2 не закрывается");
  mission.plan = normalizePlan({
    steps: [{ title: "токены" }, { title: "главная", dependsOn: ["s1"] }],
    risks: [{ title: "нет фото" }, { title: "нет текстов" }, { title: "юрист" }],
    blockers: [{ title: "нет доступов к серверу", severity: "P0", open: true }],
  });
  const blocked = passGate(mission, "G2", { evidence: "docs/02-plan-forward.md + 03-plan-reverse.md" });
  assert.equal(blocked.ok, false);
  assert.match(blocked.reason, /блокеры P0/u);
  mission.plan.blockers[0].open = false;
  assert.equal(passGate(mission, "G2", { evidence: "docs/02-plan-forward.md + 03-plan-reverse.md" }).ok, true);
});

await group("ia turns the page map into units and decision is logged", async () => {
  const cwd = cwdOf("prework-flow");
  const tool = makeToolDefinition();
  const exec = { agent: { session: { header: { cwd } } } };
  await tool.execute({ action: "start", task: "Сайт клиники", profile: "standard" }, exec);
  const ia = await tool.execute(
    { action: "ia", pages: [{ url: "/", template: "home", content: "ready" }, { url: "/uslugi", template: "list", content: "todo" }] },
    exec,
  );
  assert.equal(ia.ok, true, ia.text);
  const mission = readMission(cwd);
  assert.equal(mission.units.length, 2);
  assert.ok(mission.units.every((unit) => unit.dod.length > 0), "DoD is generated from the inventory");
  assert.ok(fs.existsSync(path.join(cwd, "docs", "ia.md")));
  const decision = await tool.execute({ action: "decision", decision: "Выбрали антикву Lora вместо Inter" }, exec);
  assert.equal(decision.ok, true, decision.text);
  assert.ok(fs.existsSync(path.join(cwd, ".dsh", "design", "decisions.md")));
  assert.match(fs.readFileSync(path.join(cwd, ".dsh", "design", "decisions.md"), "utf8"), /Lora/u);
});

console.log(`\n${completed.length} group(s) passed`);
fs.rmSync(root, { recursive: true, force: true });
