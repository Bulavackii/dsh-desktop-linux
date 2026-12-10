/**
 * Mission schema for dsh-quality-pipeline.
 *
 * A mission is the durable state of one quality-critical piece of work:
 * what we build, in which phase we are, which gates are passed and what
 * counts as "done". It lives in `<cwd>/.dsh/quality/mission.json` and is the
 * single source of truth for routing, gating and acceptance.
 */

import { normalizeBrief, normalizeVariants } from "./design.js";
import { normalizePlan, normalizeProduct } from "./prework.js";

export const MISSION_VERSION = 1;

export const PHASES = Object.freeze([
  "research",
  "plan",
  "system",
  "build",
  "verify",
  "fix",
  "handoff",
]);

export const WORK_TYPES = Object.freeze([
  "web-site",
  "web-app",
  "cms",
  "api",
  "library",
  "docs",
  "audit",
  "other",
]);

export const QUALITY_PROFILES = Object.freeze(["fast", "standard", "turnkey"]);

export const UNIT_KINDS = Object.freeze(["page", "form", "admin", "component", "doc", "api"]);

export const UNIT_STATUSES = Object.freeze(["todo", "doing", "done", "blocked"]);

export const PHASE_LABELS = Object.freeze({
  research: "Ресёрч и нормы",
  plan: "План прямой и обратный",
  system: "Дизайн-система и токены",
  build: "Сборка единиц",
  verify: "Проверки и гейты",
  fix: "Фиксы по findings",
  handoff: "Приёмка и сдача",
});

/**
 * Gate registry. `phase` is the phase in which the gate must be passed; a
 * gate with `unitScoped: true` is evaluated per unit, the others once.
 */
export const GATES = Object.freeze([
  { id: "G0", phase: "research", title: "Миссия и критерии приёмки", metric: "mission + acceptance + units", unitScoped: false },
  { id: "G1", phase: "research", title: "Референсы и нормы с датами", metric: "≥2 источника на рекомендацию", unitScoped: false },
  { id: "G2", phase: "plan", title: "Прямой план, обратный план, пре-мортем", metric: "три артефакта", unitScoped: false },
  { id: "G3", phase: "system", title: "Токены, шкала, слои, состояния", metric: "дублей 0, «магических» px 0", unitScoped: false },
  { id: "G4", phase: "build", title: "Аудит единицы", metric: "overflow 0 · console 0 · markup 0 · матрица 4/4", unitScoped: true },
  { id: "G5", phase: "verify", title: "Интеракции", metric: "100 % сценариев", unitScoped: true },
  { id: "G6", phase: "verify", title: "Доступность", metric: "critical/serious 0", unitScoped: true },
  { id: "G7", phase: "verify", title: "Производительность", metric: "LCP ≤ 2,5 с · INP ≤ 200 мс · CLS ≤ 0,1", unitScoped: false },
  { id: "G8", phase: "verify", title: "SEO и мета", metric: "0 ошибок, 0 дублей", unitScoped: false },
  { id: "G9", phase: "verify", title: "Админка и карта владения", metric: "все поля редактируемы", unitScoped: false },
  { id: "G10", phase: "verify", title: "Право и законодательство", metric: "0 открытых пунктов", unitScoped: false },
  { id: "G11", phase: "handoff", title: "Приёмка", metric: "acceptance PASS", unitScoped: false },
  { id: "G12", phase: "handoff", title: "Отчёт «до/после», runbook", metric: "файлы на месте", unitScoped: false },
  { id: "G13", phase: "handoff", title: "Релиз: сборка, подпись, выкатка, отчёт", metric: "все шаги релиза с evidence", unitScoped: false },
]);

/**
 * Which gates a profile requires before `handoff` unlocks. `fast` is for a
 * small edit, `standard` for a normal feature, `turnkey` for a deliverable
 * site or a client handover.
 */
export const PROFILE_GATES = Object.freeze({
  fast: ["G0", "G4", "G11"],
  standard: ["G0", "G1", "G2", "G4", "G5", "G6", "G11"],
  turnkey: GATES.map((gate) => gate.id),
});

const ID_RE = /^[a-z][a-z0-9-]{0,39}$/u;

export function gateById(id) {
  const key = String(id ?? "").trim().toUpperCase();
  return GATES.find((gate) => gate.id === key) ?? null;
}

export function requiredGates(profile) {
  const key = QUALITY_PROFILES.includes(String(profile ?? "")) ? String(profile) : "standard";
  return [...PROFILE_GATES[key]];
}

export function phaseIndex(phase) {
  return PHASES.indexOf(String(phase ?? ""));
}

export function unitId(index) {
  return `u${index + 1}`;
}

function cleanString(value, max = 400) {
  if (typeof value !== "string") return "";
  return value.replace(/\s+/gu, " ").trim().slice(0, max);
}

function cleanList(value, max = 24) {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => cleanString(item, 200))
    .filter((item) => item.length > 0)
    .slice(0, max);
}

export function normalizeUnit(raw = {}, index = 0) {
  const kind = UNIT_KINDS.includes(String(raw.kind ?? "")) ? String(raw.kind) : "page";
  const status = UNIT_STATUSES.includes(String(raw.status ?? "")) ? String(raw.status) : "todo";
  return {
    id: typeof raw.id === "string" && ID_RE.test(raw.id) ? raw.id : unitId(index),
    name: cleanString(raw.name, 120) || `Единица ${index + 1}`,
    kind,
    status,
    dod: cleanList(raw.dod, 12),
    evidence: cleanList(raw.evidence, 20),
  };
}

export function normalizeAcceptanceItem(raw = {}, index = 0) {
  const status = ["unknown", "pass", "fail", "skipped", "error"].includes(String(raw.status ?? ""))
    ? String(raw.status)
    : "unknown";
  return {
    id: typeof raw.id === "string" && ID_RE.test(raw.id) ? raw.id : `a${index + 1}`,
    title: cleanString(raw.title, 160) || `Проверка ${index + 1}`,
    command: typeof raw.command === "string" && raw.command.trim().length > 0 ? raw.command.trim().slice(0, 600) : "",
    threshold: cleanString(raw.threshold, 200),
    status,
    lastRunAt: typeof raw.lastRunAt === "string" ? raw.lastRunAt : "",
    output: typeof raw.output === "string" ? raw.output.slice(0, 2000) : "",
  };
}

export function normalizeGateState(raw = {}) {
  const status = ["pending", "passed", "failed"].includes(String(raw.status ?? "")) ? String(raw.status) : "pending";
  const units = {};
  if (raw.units && typeof raw.units === "object" && !Array.isArray(raw.units)) {
    for (const [id, value] of Object.entries(raw.units)) {
      if (!ID_RE.test(id) && !/^u\d+$/u.test(id)) continue;
      if (!value || typeof value !== "object") continue;
      units[id] = {
        status: ["passed", "failed"].includes(String(value.status ?? "")) ? String(value.status) : "pending",
        at: typeof value.at === "string" ? value.at : "",
        evidence: cleanString(value.evidence, 400),
      };
    }
  }
  return {
    status,
    at: typeof raw.at === "string" ? raw.at : "",
    evidence: cleanString(raw.evidence, 400),
    note: cleanString(raw.note, 400),
    units,
  };
}

export function createMission(input = {}) {
  const now = new Date().toISOString();
  const profile = QUALITY_PROFILES.includes(String(input.profile ?? "")) ? String(input.profile) : "standard";
  const type = WORK_TYPES.includes(String(input.type ?? "")) ? String(input.type) : "web-site";
  const units = Array.isArray(input.units) ? input.units.map(normalizeUnit).slice(0, 40) : [];
  const acceptance = Array.isArray(input.acceptance)
    ? input.acceptance.map(normalizeAcceptanceItem).slice(0, 40)
    : [];
  const gates = {};
  for (const gate of GATES) gates[gate.id] = normalizeGateState({});
  return {
    version: MISSION_VERSION,
    createdAt: now,
    updatedAt: now,
    task: cleanString(input.task, 800) || "Без описания",
    type,
    stack: cleanList(input.stack, 8),
    profile,
    phase: "research",
    gates,
    units,
    acceptance,
    release: { steps: Array.isArray(input.release) ? input.release.map(normalizeAcceptanceItem).slice(0, 30) : [] },
    design: {
      brief: input?.design?.brief ? normalizeBrief(input.design.brief) : null,
      product: input?.design?.product ? normalizeProduct(input.design.product) : null,
      variants: normalizeVariants(input?.design?.variants),
      references: Array.isArray(input?.design?.references) ? input.design.references.slice(0, 10) : [],
    },
    plan: normalizePlan(input?.plan) ?? { steps: [], risks: [], blockers: [] },
    decisions: [],
    invariants: cleanList(input.invariants, 20),
    links: {
      docs: cleanString(input?.links?.docs, 200),
      tokens: cleanString(input?.links?.tokens, 200),
      adminMap: cleanString(input?.links?.adminMap, 200),
    },
    history: [],
  };
}

/** Validate a parsed mission; returns `{ok, errors, mission}` with a normalized copy. */
export function validateMission(raw) {
  const errors = [];
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, errors: ["mission is not an object"], mission: null };
  }
  if (Number(raw.version) !== MISSION_VERSION) errors.push(`version must be ${MISSION_VERSION}`);
  if (!PHASES.includes(String(raw.phase ?? ""))) errors.push(`unknown phase: ${raw.phase}`);
  if (!QUALITY_PROFILES.includes(String(raw.profile ?? ""))) errors.push(`unknown profile: ${raw.profile}`);
  if (!WORK_TYPES.includes(String(raw.type ?? ""))) errors.push(`unknown type: ${raw.type}`);
  if (!Array.isArray(raw.units)) errors.push("units must be an array");
  if (!Array.isArray(raw.acceptance)) errors.push("acceptance must be an array");
  if (!raw.gates || typeof raw.gates !== "object") errors.push("gates must be an object");
  if (errors.length > 0) return { ok: false, errors, mission: null };

  const mission = {
    ...createMission(raw),
    createdAt: typeof raw.createdAt === "string" ? raw.createdAt : new Date().toISOString(),
    phase: String(raw.phase),
    units: raw.units.map(normalizeUnit),
    acceptance: raw.acceptance.map(normalizeAcceptanceItem),
    release: { steps: Array.isArray(raw.release?.steps) ? raw.release.steps.map(normalizeAcceptanceItem) : [] },
    design: {
      brief: raw.design?.brief ? normalizeBrief(raw.design.brief) : null,
      product: raw.design?.product ? normalizeProduct(raw.design.product) : null,
      variants: normalizeVariants(raw.design?.variants),
      references: Array.isArray(raw.design?.references) ? raw.design.references.slice(0, 10) : [],
    },
    plan: normalizePlan(raw.plan) ?? { steps: [], risks: [], blockers: [] },
    decisions: Array.isArray(raw.decisions) ? raw.decisions.slice(-100) : [],
    gates: {},
    history: Array.isArray(raw.history) ? raw.history.slice(-200) : [],
  };
  for (const gate of GATES) mission.gates[gate.id] = normalizeGateState(raw.gates[gate.id]);
  return { ok: true, errors: [], mission };
}

export function touch(mission) {
  mission.updatedAt = new Date().toISOString();
  return mission;
}

export function pushHistory(mission, entry) {
  const line = cleanString(entry, 240);
  if (!line) return mission;
  mission.history = [...(mission.history ?? []), `${new Date().toISOString()} ${line}`].slice(-200);
  return mission;
}
