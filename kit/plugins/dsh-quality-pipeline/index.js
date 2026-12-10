/**
 * dsh-quality-pipeline — the mission state machine of the kit.
 *
 * One tool (`quality_gate`) owns the durable state of a piece of work:
 * phases, gates, units and acceptance. Every gate needs evidence; every phase
 * transition is checked. The plugin also injects a two-line `<quality-state>`
 * block into the system prompt, so the model always knows where it is without
 * re-reading the plan.
 */
import fs from "node:fs";
import path from "node:path";

import { applyAcceptanceRows, formatAcceptance, runAcceptance } from "./lib/acceptance.js";
import { autoStartMission } from "./lib/autostart.js";
import { releaseAction } from "./lib/release.js";
import { formatBrief, normalizeBrief, normalizeVariants } from "./lib/design.js";
import { appendDecision, iaMarkdown, normalizeInventory, normalizePlan, normalizeProduct, planMissing, productMissing, scanBlockers } from "./lib/prework.js";
import {
  GATES,
  PHASES,
  advancePhase,
  blockingWork,
  canEnterPhase,
  describeGate,
  failGate,
  passGate,
  planUnit,
  progress,
  setUnitStatus,
} from "./lib/machine.js";
import { QUALITY_PROFILES, WORK_TYPES, createMission, touch, validateMission } from "./lib/schema.js";
import { appendEvidence, deleteMission, readEvidence, readMission, writeMission } from "./lib/store.js";
import { formatGateList, formatPromptLine, formatStatus } from "./lib/text.js";

export const inject = ["tools"];

const TOOL_NAME = "quality_gate";
const MAX_RENDER_CHARS = 12_000;

const ACTIONS = ["start", "status", "list", "phase", "plan", "unit", "gate", "accept", "release", "brief", "product", "ia", "decision", "blockers", "evidence", "reset"];

function sessionCwd(exec) {
  const cwd = exec?.agent?.session?.header?.cwd;
  return typeof cwd === "string" && cwd.length > 0 ? cwd : process.cwd();
}

function failure(text) {
  return { ok: false, text };
}

function parseList(value) {
  if (Array.isArray(value)) return value.map((item) => String(item)).filter(Boolean);
  if (typeof value === "string" && value.trim().length > 0) return value.split(",").map((item) => item.trim()).filter(Boolean);
  return [];
}

function normalizeUnits(raw) {
  if (Array.isArray(raw)) {
    return raw
      .map((unit) => (typeof unit === "string" ? { name: unit } : unit))
      .filter((unit) => unit && typeof unit.name === "string" && unit.name.trim().length > 0);
  }
  return parseList(raw).map((name) => ({ name }));
}

function normalizeAcceptance(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item, index) => {
      if (typeof item === "string") return { id: `a${index + 1}`, title: item, command: "" };
      if (!item || typeof item !== "object") return null;
      return {
        id: typeof item.id === "string" ? item.id : `a${index + 1}`,
        title: String(item.title ?? item.name ?? `Проверка ${index + 1}`),
        command: String(item.command ?? ""),
        threshold: String(item.threshold ?? ""),
      };
    })
    .filter(Boolean);
}

function startMission(cwd, args) {
  const existing = readMission(cwd);
  if (existing && args?.force !== true) {
    return {
      ok: false,
      text: `Миссия уже есть: phase=${existing.phase}, профиль ${existing.profile}. Перезаписать — action=start force=true (старая уйдёт в evidence).`,
    };
  }
  const mission = createMission({
    task: args?.task,
    type: args?.type,
    profile: args?.profile,
    stack: parseList(args?.stack),
    units: normalizeUnits(args?.units),
    acceptance: normalizeAcceptance(args?.acceptance),
    release: normalizeAcceptance(args?.release),
    design: { brief: args?.brief, variants: args?.variants },
    invariants: parseList(args?.invariants),
  });
  writeMission(cwd, mission);
  appendEvidence(cwd, { kind: "mission", note: `created profile=${mission.profile} type=${mission.type}`, value: mission.task.slice(0, 200) });
  return {
    ok: true,
    mission,
    text: [
      `Миссия создана: ${mission.task.slice(0, 160)}`,
      `Профиль ${mission.profile} · тип ${mission.type} · фаза ${mission.phase} (${mission.phases?.length ?? PHASES.length} фаз)`,
      `Единиц: ${mission.units.length} · проверок: ${mission.acceptance.length}`,
      "",
      "Дальше по порядку:",
      "  1) quality_gate action=plan name=\"Главная\" — добавьте единицы работы",
      "  2) quality_gate action=accept — пропишите проверки с командами (без них handoff не откроется)",
      "  3) quality_gate action=gate id=G0 evidence=\"…\" — закройте гейты первой фазы",
      "  4) quality_gate action=phase — переход только при зелёных гейтах",
      "Состояние: .dsh/quality/mission.json · доказательства: .dsh/quality/evidence.jsonl",
    ].join("\n"),
  };
}

function phaseAction(cwd, args) {
  const mission = readMission(cwd);
  if (!mission) return failure("Миссии нет: quality_gate action=start task=\"…\"");
  const target = typeof args?.to === "string" && args.to.trim().length > 0 ? args.to.trim().toLowerCase() : undefined;
  const check = canEnterPhase(mission, target ?? PHASES[PHASES.indexOf(mission.phase) + 1] ?? mission.phase);
  if (target && !check.ok) return { ok: false, mission, text: `Переход в ${target} закрыт: ${check.reason}` };
  const moved = advancePhase(mission, target);
  if (!moved.ok) return { ok: false, mission, text: `Переход закрыт: ${moved.reason}` };
  writeMission(cwd, moved.mission);
  appendEvidence(cwd, { kind: "phase", note: `${mission.phase}`, value: moved.mission.phase });
  return {
    ok: true,
    mission: moved.mission,
    text: `Фаза: ${moved.mission.phase} (${moved.mission.phase}).\nГейты фазы: ${GATES.filter((gate) => gate.phase === moved.mission.phase).map((gate) => gate.id).join(", ") || "нет"}\n\n${formatStatus(moved.mission)}`,
  };
}

function gateAction(cwd, args) {
  const mission = readMission(cwd);
  if (!mission) return failure("Миссии нет: quality_gate action=start task=\"…\"");
  const id = String(args?.id ?? "").trim().toUpperCase();
  const gate = describeGate(mission, id);
  if (!gate) return failure(`Гейт не найден: ${id || "(пусто)"}. Доступно: ${GATES.map((item) => item.id).join(", ")}`);
  const pass = args?.pass !== false;
  const result = pass
    ? passGate(mission, id, { evidence: args?.evidence, unit: args?.unit, note: args?.note })
    : failGate(mission, id, { evidence: args?.evidence, unit: args?.unit });
  if (!result.ok) return { ok: false, mission, text: result.reason };
  writeMission(cwd, mission);
  appendEvidence(cwd, {
    kind: "gate",
    gate: id,
    unit: typeof args?.unit === "string" ? args.unit : "",
    value: pass ? "passed" : "failed",
    note: String(args?.evidence ?? "").slice(0, 400),
  });
  return {
    ok: true,
    mission,
    text: `Гейт ${id} ${pass ? "PASS" : "FAIL"}: ${gate.title}${args?.unit ? ` · единица ${args.unit}` : ""}.\n\n${formatStatus(mission)}`,
  };
}

async function acceptAction(cwd, args) {
  const mission = readMission(cwd);
  if (!mission) return failure("Миссии нет: quality_gate action=start task=\"…\"");
  if (args?.run !== true) {
    if (mission.acceptance.length === 0) {
      return {
        ok: false,
        mission,
        text: "Проверок нет. Добавьте их при старте: acceptance=[{title:'audit matrix full',command:'node qa.mjs audit --matrix full',threshold:'overflow 0'}]. Затем action=accept run=true.",
      };
    }
    return {
      ok: true,
      mission,
      text: [
        `Приёмка: ${mission.acceptance.length} проверок (dry-run, ничего не запускалось)`,
        ...mission.acceptance.map((item) => `- ${item.id} ${item.title}${item.command ? ` :: ${item.command}` : " (нет команды)"} [${item.status}]`),
        "Запуск: action=accept run=true",
      ].join("\n"),
    };
  }
  const rows = await runAcceptance({ cwd, mission, only: parseList(args?.only) });
  applyAcceptanceRows(mission, rows);
  writeMission(cwd, mission);
  for (const row of rows) {
    appendEvidence(cwd, { kind: "acceptance", gate: "G11", value: row.status, note: `${row.id} ${row.title}`.slice(0, 300) });
  }
  const passed = rows.filter((row) => row.status === "pass").length;
  const allPass = rows.length > 0 && passed === rows.length;
  if (allPass) {
    passGate(mission, "G11", { evidence: `acceptance ${passed}/${rows.length} PASS (${rows.map((row) => row.id).join(",")})` });
    writeMission(cwd, mission);
  }
  return {
    ok: allPass,
    mission,
    acceptance: rows,
    text: `${formatAcceptance(rows)}${allPass ? "\nГейт G11 закрыт автоматически." : "\nG11 остаётся открытым."}`,
  };
}

function briefAction(cwd, args) {
  const mission = readMission(cwd);
  if (!mission) return failure("Миссии нет: quality_gate action=start task=\"…\"");
  mission.design = mission.design ?? { brief: null, variants: [] };
  const wantsWrite = args?.brief !== undefined || Array.isArray(args?.variants) || typeof args?.choose === "string";
  if (!wantsWrite) return { ok: true, mission, text: formatBrief(mission) };
  if (args?.brief !== undefined) mission.design.brief = normalizeBrief(args.brief);
  if (Array.isArray(args?.variants)) mission.design.variants = normalizeVariants(args.variants);
  if (typeof args?.choose === "string" && args.choose.trim().length > 0) {
    const id = args.choose.trim();
    const variants = mission.design.variants ?? [];
    if (variants.length === 0) return { ok: false, mission, text: "Сначала добавьте варианты: action=brief variants=[{title,summary},…]" };
    const target = variants.find((variant) => variant.id === id || variant.title === id);
    if (!target) return { ok: false, mission, text: `Вариант не найден: ${id} (есть ${variants.map((variant) => variant.id).join(", ")})` };
    for (const variant of variants) variant.chosen = variant === target;
  }
  touch(mission);
  writeMission(cwd, mission);
  appendEvidence(cwd, {
    kind: "design:brief",
    gate: "G3",
    value: args?.choose ? `chosen ${args.choose}` : "updated",
    note: mission.design.brief ? `palette ${mission.design.brief.palette.length}, refs ${mission.design.brief.references.length}` : "no brief",
  });
  return { ok: true, mission, text: `${formatBrief(mission)}\n\n${formatStatus(mission)}` };
}

function preworkAction(cwd, args) {
  const mission = readMission(cwd);
  if (!mission) return failure("Миссии нет: quality_gate action=start task=\"…\"");
  const action = String(args?.action ?? "");
  if (action === "product") {
    if (!args?.product) {
      const product = mission.design?.product;
      const missing = productMissing(product);
      return {
        ok: true,
        mission,
        text: product
          ? `Продуктовый бриф: пользователей ${product.audience.length} · страниц ${product.pages.length} · метрик ${product.success.length} · ограничений ${product.constraints.length}${missing.length ? `\nНе хватает: ${missing.join("; ")}` : ""}`
          : `Продуктовый бриф не заполнен. Заполните: quality_gate action=product product={audience:[{who,job}], pages:[…], success:[{metric,target}], constraints:[…], nonGoals:[…]}`,
      };
    }
    mission.design = mission.design ?? {};
    mission.design.product = normalizeProduct(args.product);
    touch(mission);
    writeMission(cwd, mission);
    appendEvidence(cwd, { kind: "prework:product", gate: "G0", value: "written", note: `${mission.design.product.pages.length} страниц` });
    const missing = productMissing(mission.design.product);
    return {
      ok: missing.length === 0,
      mission,
      text: `Продуктовый бриф записан.${missing.length ? `\nНе хватает: ${missing.join("; ")}` : "\nG0-продукт: PASS"}\n\n${formatStatus(mission)}`,
    };
  }
  if (action === "plan") {
    if (!args?.plan) {
      const plan = mission.plan ?? { steps: [], risks: [], blockers: [] };
      const missing = planMissing(plan, mission.units ?? []);
      const openBlockers = (plan.blockers ?? []).filter((blocker) => blocker.open);
      return {
        ok: missing.length === 0,
        mission,
        text: [
          `План: шагов ${plan.steps.length} · рисков ${plan.risks.length} · блокеров открытых ${openBlockers.length}`,
          ...plan.steps.slice(0, 10).map((step) => `  ${step.id} ${step.title}${step.dependsOn.length ? ` ← ${step.dependsOn.join(",")}` : ""} [${step.size}]`),
          ...openBlockers.slice(0, 8).map((blocker) => `  blocker ${blocker.severity} ${blocker.title}${blocker.owner ? ` (${blocker.owner})` : ""}`),
          ...missing.map((item) => `  не хватает: ${item}`),
        ].join("\n"),
      };
    }
    mission.plan = normalizePlan({ ...(mission.plan ?? {}), ...args.plan });
    touch(mission);
    writeMission(cwd, mission);
    appendEvidence(cwd, { kind: "prework:plan", gate: "G2", value: `${mission.plan.steps.length} шагов`, note: `${mission.plan.risks.length} рисков` });
    const missing = planMissing(mission.plan, mission.units ?? []);
    return {
      ok: missing.length === 0,
      mission,
      text: `План записан: шагов ${mission.plan.steps.length}, рисков ${mission.plan.risks.length}, блокеров ${mission.plan.blockers.length}.${missing.length ? `\nНе хватает: ${missing.join("; ")}` : "\nG2: PASS"}\n\n${formatStatus(mission)}`,
    };
  }
  if (action === "ia") {
    const pages = normalizeInventory({ pages: args?.pages });
    if (pages.length === 0) {
      return failure("Нужен pages=[{url, template, sections:[…], content:'ready|todo|move|photo'}]");
    }
    let created = 0;
    for (const page of pages) {
      const planned = planUnit(mission, {
        name: page.url,
        kind: "page",
        dod: [`контент: ${page.content}`, `шаблон: ${page.template || "—"}`],
      });
      if (planned.ok && !planned.duplicate) created += 1;
    }
    touch(mission);
    writeMission(cwd, mission);
    const file = path.join(cwd, "docs", "ia.md");
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, iaMarkdown(pages), "utf8");
    appendEvidence(cwd, { kind: "prework:ia", gate: "G0", value: `${pages.length} страниц`, note: `новых единиц ${created}` });
    return {
      ok: true,
      mission,
      text: `Карта сайта: ${pages.length} страниц, новых единиц ${created}. Файл: ${file}\n${pages.filter((page) => page.content !== "ready").length} страниц без готового контента.\n\n${formatStatus(mission)}`,
    };
  }
  if (action === "blockers") {
    const plan = mission.plan ?? { steps: [], risks: [], blockers: [] };
    if (typeof args?.close === "string" && args.close.trim().length > 0) {
      const id = args.close.trim();
      const blocker = (plan.blockers ?? []).find((item) => item.id === id);
      if (!blocker) return failure(`Блокер не найден: ${id} (есть ${(plan.blockers ?? []).map((item) => item.id).join(", ")})`);
      blocker.open = false;
      mission.plan = plan;
      touch(mission);
      writeMission(cwd, mission);
      return { ok: true, mission, text: `Блокер закрыт: ${id} ${blocker.title}` };
    }
    const scanned = args?.scan === false ? [] : scanBlockers(cwd);
    const merged = [...(plan.blockers ?? []).filter((item) => !scanned.some((blocker) => blocker.title === item.title))];
    let index2 = merged.length;
    for (const blocker of scanned) {
      index2 += 1;
      merged.push({ ...blocker, id: `b${index2}` });
    }
    mission.plan = { ...plan, blockers: merged };
    touch(mission);
    writeMission(cwd, mission);
    const open = merged.filter((item) => item.open);
    return {
      ok: open.filter((item) => item.severity === "P0").length === 0,
      mission,
      text: [
        `Блокеров: ${merged.length}, открытых ${open.length}`,
        ...open.map((item) => `  ${item.id} ${item.severity} ${item.title}${item.hint ? ` → ${item.hint}` : ""}`),
        "Закрыть: action=blockers close=b1",
      ].join("\n"),
    };
  }
  if (action === "decision") {
    const result = appendDecision(cwd, args?.decision);
    if (!result.ok) return failure(result.error);
    mission.decisions = [...(mission.decisions ?? []), { at: new Date().toISOString(), text: String(args.decision).slice(0, 400) }].slice(-100);
    touch(mission);
    writeMission(cwd, mission);
    return { ok: true, mission, text: result.text };
  }
  return failure(`product/plan/ia/decision: неизвестное действие ${action}`);
}

function unitAction(cwd, args) {
  const mission = readMission(cwd);
  if (!mission) return failure("Миссии нет: quality_gate action=start task=\"…\"");
  const status = String(args?.status ?? "").trim().toLowerCase();
  if (!status) return failure("Нужен status: todo | doing | done | blocked");
  const result = setUnitStatus(mission, args?.name ?? args?.unit ?? args?.id, status, { evidence: args?.evidence });
  if (!result.ok) return { ok: false, mission, text: result.reason };
  writeMission(cwd, mission);
  appendEvidence(cwd, { kind: "unit", unit: result.unit.id, value: status, note: String(args?.evidence ?? "").slice(0, 300) });
  return { ok: true, mission, text: `Единица ${result.unit.id} «${result.unit.name}» → ${status}.\n\n${formatStatus(mission)}` };
}

function planAction(cwd, args) {
  const mission = readMission(cwd);
  if (!mission) return failure("Миссии нет: quality_gate action=start task=\"…\"");
  const units = Array.isArray(args?.units) && args.units.length > 0 ? normalizeUnits(args.units) : [{ name: args?.name, kind: args?.kind }];
  const added = [];
  for (const unit of units) {
    const result = planUnit(mission, unit);
    if (!result.ok) return { ok: false, mission, text: result.reason };
    if (!result.duplicate) added.push(result.unit);
  }
  writeMission(cwd, mission);
  return {
    ok: true,
    mission,
    text: added.length > 0
      ? `Добавлено единиц: ${added.length} (${added.map((unit) => `${unit.id} ${unit.name}`).join(", ")}).\n\n${formatStatus(mission)}`
      : "Такие единицы уже есть.",
  };
}

function evidenceAction(cwd, args) {
  const mission = readMission(cwd);
  if (!mission) return failure("Миссии нет: quality_gate action=start task=\"…\"");
  const entry = appendEvidence(cwd, {
    kind: String(args?.kind ?? "note").slice(0, 40),
    gate: String(args?.id ?? args?.gate ?? "").toUpperCase().slice(0, 4),
    unit: String(args?.unit ?? "").slice(0, 8),
    value: String(args?.value ?? "").slice(0, 300),
    note: String(args?.note ?? args?.evidence ?? "").slice(0, 600),
  });
  return { ok: true, mission, evidence: entry, text: `Evidence записан: ${entry.kind}${entry.gate ? ` · ${entry.gate}` : ""}${entry.value ? ` · ${entry.value}` : ""}` };
}

function makeToolDefinition() {
  return {
    name: TOOL_NAME,
    description:
      "Mission state machine for quality-critical work: phases (research→plan→system→build→verify→fix→handoff), gates G0..G12, units of work and acceptance checks, persisted in .dsh/quality/. start: create the mission (task, type, profile fast|standard|turnkey, stack, units, acceptance). status: phase, gates, units, blockers. list: gate registry with metrics. plan: add units of work. unit: set unit status todo|doing|done|blocked. gate: pass or fail one gate — a pass needs evidence of at least 12 characters (command, metric or report path). phase: move to the next phase; blocked until the required gates of earlier phases are green, and handoff additionally needs acceptance PASS. accept: run acceptance commands (shell is NOT used) and auto-close G11 when every check passes. evidence: append a record to .dsh/quality/evidence.jsonl. reset: delete the mission (confirm=true).",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        action: { type: "string", enum: ACTIONS, description: "start | status | list | phase | plan | unit | gate | accept | evidence | reset" },
        task: { type: "string", description: "start: what we build, one or two sentences." },
        type: { type: "string", enum: WORK_TYPES, description: "start: work type (default web-site)." },
        profile: { type: "string", enum: QUALITY_PROFILES, description: "start: gate profile — fast (3 gates), standard (7), turnkey (all 13)." },
        stack: { type: "string", description: "start: comma-separated stack, e.g. 'wordpress, php'." },
        units: {
          type: "array",
          maxItems: 40,
          description: "start/plan: units of work — strings or {name, kind, dod[]}.",
          items: { type: "object", additionalProperties: true, properties: { name: { type: "string" }, kind: { type: "string" }, dod: { type: "array", items: { type: "string" } } } },
        },
        product: {
          type: "object",
          additionalProperties: true,
          description: "product: product brief — {audience:[{who,job}], pages:[], success:[{metric,target}], nonGoals:[], constraints:[]}. G0 needs it.",
        },
        plan: {
          type: "object",
          additionalProperties: true,
          description: "plan: {steps:[{title,unit,dependsOn,size}], risks:[{title,likelihood,impact,mitigation}], blockers:[{title,severity,owner,open}]}. G2 needs it.",
        },
        pages: {
          type: "array",
          maxItems: 60,
          description: "ia: [{url, template, sections:[], content: ready|todo|move|photo}] — writes docs/ia.md and plans units.",
          items: { type: "object", additionalProperties: true, properties: { url: { type: "string" }, template: { type: "string" }, content: { type: "string" }, sections: { type: "array", items: { type: "string" } } } },
        },
        decision: { type: "string", description: "decision: dated ADR entry, appended to .dsh/design/decisions.md." },
        close: { type: "string", description: "blockers: id of the blocker to close (b1, b2, …)." },
        scan: { type: "boolean", description: "blockers: scan the project for mechanical blockers (default true)." },
        brief: {
          type: "object",
          additionalProperties: true,
          description: "brief: art direction — {palette:[{name,value}], typefaces:[], scale, rhythm, radii, motion, tone, references:[{url,date,take}]}.",
        },
        variants: {
          type: "array",
          maxItems: 5,
          description: "brief: 2–3 directions {title, summary, chosen} — required by the two-variant trigger.",
          items: { type: "object", additionalProperties: true, properties: { title: { type: "string" }, summary: { type: "string" }, chosen: { type: "boolean" } } },
        },
        choose: { type: "string", description: "brief: id or title of the chosen variant." },
        release: {
          type: "array",
          maxItems: 30,
          description: "start: release steps {title, command}; run them with action=release run=true, which closes G13.",
          items: { type: "object", additionalProperties: true, required: ["title"], properties: { id: { type: "string" }, title: { type: "string" }, command: { type: "string" }, threshold: { type: "string" } } },
        },
        acceptance: {
          type: "array",
          maxItems: 40,
          description: "start: acceptance checks {title, command, threshold}.",
          items: { type: "object", additionalProperties: true, required: ["title"], properties: { id: { type: "string" }, title: { type: "string" }, command: { type: "string" }, threshold: { type: "string" } } },
        },
        invariants: { type: "string", description: "start: comma-separated project invariants." },
        to: { type: "string", enum: PHASES, description: "phase: explicit target phase (default: next)." },
        name: { type: "string", description: "unit/plan: unit name or id." },
        status: { type: "string", enum: ["todo", "doing", "done", "blocked"], description: "unit: new status." },
        id: { type: "string", description: "gate: G0..G12. evidence: optional gate id." },
        unit: { type: "string", description: "gate: unit id for unit-scoped gates (G4, G5, G6)." },
        pass: { type: "boolean", description: "gate: true (default) marks passed, false marks failed." },
        evidence: { type: "string", description: "gate/unit: proof — command, metric or report path (≥12 chars for a gate)." },
        note: { type: "string", description: "gate/evidence: free-form note." },
        value: { type: "string", description: "evidence: metric value." },
        kind: { type: "string", description: "evidence: record kind (audit, interact, a11y, perf, note…)." },
        run: { type: "boolean", description: "accept: true actually runs the commands (default dry-run)." },
        only: { type: "string", description: "accept: comma-separated check ids to run." },
        force: { type: "boolean", description: "start: overwrite an existing mission." },
        confirm: { type: "boolean", description: "reset: required to delete the mission." },
      },
      required: ["action"],
    },
    timeoutMs: 180_000,
    output: {
      schema: { type: "object", additionalProperties: true },
      render(_args, value) {
        const text = value && typeof value === "object" && typeof value.text === "string" ? value.text : JSON.stringify(value);
        return [{ type: "text", text: text.length <= MAX_RENDER_CHARS ? text : `${text.slice(0, MAX_RENDER_CHARS)}\n…` }];
      },
    },
    async execute(args, exec) {
      const cwd = sessionCwd(exec);
      const action = String(args?.action ?? "").trim().toLowerCase();
      try {
        if (!ACTIONS.includes(action)) return failure(`quality_gate: неизвестное действие «${action}». Доступно: ${ACTIONS.join(", ")}`);
        if (action === "start") return startMission(cwd, args);
        if (action === "status") return { ok: true, mission: readMission(cwd), text: formatStatus(readMission(cwd)) };
        if (action === "list") {
          const mission = readMission(cwd);
          if (!mission) return failure("Миссии нет: quality_gate action=start task=\"…\"");
          return { ok: true, mission, text: formatGateList(mission) };
        }
        if (action === "phase") return phaseAction(cwd, args);
        if (action === "gate") return gateAction(cwd, args);
        if (action === "accept") return await acceptAction(cwd, args);
        if (action === "release") {
          return await releaseAction({
            cwd,
            args,
            deps: { readMission, writeMission, appendEvidence, passGate, failGate, runAcceptance, applyAcceptanceRows, formatAcceptance, parseList },
          });
        }
        if (action === "brief") return briefAction(cwd, args);
        if (["product", "ia", "decision", "blockers"].includes(action)) return preworkAction(cwd, args);
        if (action === "plan") {
          if (args?.name !== undefined || Array.isArray(args?.units)) return planAction(cwd, args);
          return preworkAction(cwd, { ...args, action: "plan" });
        }
        if (action === "unit") return unitAction(cwd, args);
        if (action === "evidence") return evidenceAction(cwd, args);
        if (action === "reset") {
          if (args?.confirm !== true) return failure("reset требует confirm=true: миссия и её гейты будут удалены");
          const removed = deleteMission(cwd);
          return { ok: true, text: removed ? "Миссия удалена (evidence.jsonl сохранён)." : "Миссии не было." };
        }
        return failure(`quality_gate: действие ${action} не реализовано`);
      } catch (error) {
        return failure(`quality_gate: ${error instanceof Error ? error.message : String(error)}`);
      }
    },
  };
}

function missionOf(assemblyContext) {
  try {
    const cwd = assemblyContext?.agent?.session?.header?.cwd;
    if (!cwd) return null;
    const raw = readMission(cwd);
    if (!raw) return null;
    const checked = validateMission(raw);
    return checked.ok ? checked.mission : null;
  } catch {
    return null;
  }
}

export function apply(ctx) {
  try {
    const tool = makeToolDefinition();
    const register = () => ctx.tools.register(tool);
    if (typeof ctx.effect === "function") ctx.effect(register, "quality-pipeline: tool");
    else register();
  } catch (error) {
    ctx.logger?.warn?.(`[quality-pipeline] tool registration failed: ${error instanceof Error ? error.message : String(error)}`);
  }

  /* Zero-config: a web project gets its mission on the first session, so the
   * phase router and the strict UI gate work without a single setup step. */
  for (const event of ["agent/created", "session/created"]) {
    try {
      ctx.effect(
        () =>
          ctx.on(event, (payload) => {
            const cwd = payload?.agent?.session?.header?.cwd ?? payload?.session?.header?.cwd;
            if (typeof cwd === "string" && cwd.length > 0) autoStartMission(cwd, ctx.logger);
          }),
        `quality-pipeline: auto-start (${event})`,
      );
    } catch (error) {
      ctx.logger?.debug?.(`[quality-pipeline] ${event} hook unavailable: ${String(error)}`);
    }
  }

  try {
    ctx.systemPrompt.context({
      name: "dsh-quality-pipeline: mission state",
      order: 131,
      interpolate: false,
      required: false,
      text: (assemblyContext) => formatPromptLine(missionOf(assemblyContext)),
    });
  } catch (error) {
    ctx.logger?.warn?.(`[quality-pipeline] prompt context skipped: ${error instanceof Error ? error.message : String(error)}`);
  }

  /* Every browser_qa result becomes an evidence record: the trail is automatic. */
  try {
    ctx.effect(
      () =>
        ctx.on("tools/result", (exec, result) => {
          if (exec?.name !== "browser_qa") return;
          try {
            const cwd = exec?.agent?.session?.header?.cwd;
            if (!cwd) return;
            const action = exec?.arguments?.action ?? exec?.args?.action ?? "";
            const summary = typeof result?.text === "string" ? result.text.split("\n").find((line) => line.startsWith("Итог:")) ?? "" : "";
            appendEvidence(cwd, { kind: `browser_qa:${action}`, value: String(result?.ok === false ? "error" : "ok"), note: summary.slice(0, 300) || String(exec?.arguments?.url ?? "").slice(0, 200) });
          } catch {
            /* evidence must never break a tool result */
          }
        }),
      "quality-pipeline: evidence trail",
    );
  } catch (error) {
    ctx.logger?.warn?.(`[quality-pipeline] evidence hook skipped: ${error instanceof Error ? error.message : String(error)}`);
  }

  try {
    ctx.inject(["commands"], (child) => {
      const dispose = child.commands.register({
        name: "quality",
        description: "Миссия качества: статус, фазы, приёмка",
        input: { hint: "start | status | accept | next" },
        recordInput: false,
        handler: async ({ rawInput, agent }) => {
          const cwd = agent?.session?.header?.cwd ?? process.cwd();
          let mission = readMission(cwd);
          const command = String(rawInput ?? "").trim().toLowerCase();
          const raw = String(rawInput ?? "").trim();
          try {
            if (!mission) {
              if (command === "start" || command.startsWith("start ")) {
                const task = raw.replace(/^start\s*/iu, "").trim() || `Качество проекта ${path.basename(cwd)}`;
                mission = createMission({ task, type: "web-site", profile: "standard" });
                mission.autoStarted = false;
                writeMission(cwd, mission);
                return { kind: "success", text: formatStatus(mission) };
              }
              return { kind: "error", text: "Миссии нет. Начните с /quality start [задача] — или tool quality_gate action=start task=\"…\"." };
            }
            if (command === "start") return { kind: "success", text: `Миссия уже существует (${mission.profile}). ${formatStatus(mission)}` };
            if (command === "accept") {
              const rows = await runAcceptance({ cwd, mission });
              applyAcceptanceRows(mission, rows);
              writeMission(cwd, mission);
              return { kind: rows.every((row) => row.status === "pass") ? "success" : "error", text: formatAcceptance(rows) };
            }
            if (command === "next") {
              const blocking = blockingWork(mission);
              return { kind: "success", text: blocking.length > 0 ? blocking.join("\n") : "Блокеров нет: mission готова к handoff." };
            }
            return { kind: "success", text: formatStatus(mission) };
          } catch (error) {
            return { kind: "error", text: `/quality: ${error instanceof Error ? error.message : String(error)}` };
          }
        },
      });
      ctx.effect(() => dispose, "quality-pipeline: /quality command");
    });
  } catch (error) {
    ctx.logger?.debug?.(`[quality-pipeline] commands unavailable: ${String(error)}`);
  }

  ctx.logger?.info?.(`[quality-pipeline] ready: ${GATES.length} gates, ${PHASES.length} phases`);
}

/** Exported for tests. */
export { makeToolDefinition, runAcceptance, readMission, writeMission, readEvidence };
