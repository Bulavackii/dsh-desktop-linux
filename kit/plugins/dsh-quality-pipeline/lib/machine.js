/**
 * Phase machine and gate evaluation for a quality mission.
 *
 * The rules are deliberately boring and deterministic: a phase can be entered
 * only when every required gate of the previous phases is passed, and a gate
 * can be passed only with a non-empty evidence string. No LLM decides whether
 * a gate is green — the tool does.
 */
import { briefGateCheck } from "./design.js";
import { preworkGateCheck } from "./prework.js";
import {
  GATES,
  PHASES,
  PROFILE_GATES,
  QUALITY_PROFILES,
  gateById,
  phaseIndex,
  pushHistory,
  requiredGates,
  touch,
} from "./schema.js";

export const EVIDENCE_MIN_CHARS = 12;
export const MAX_REMINDERS = 3;

export function profileOf(mission) {
  const profile = String(mission?.profile ?? "");
  return QUALITY_PROFILES.includes(profile) ? profile : "standard";
}

export function requiredFor(mission) {
  return requiredGates(profileOf(mission));
}

export function gateState(mission, gateId) {
  const gate = gateById(gateId);
  if (!gate) return null;
  const state = mission?.gates?.[gate.id] ?? { status: "pending" };
  if (!gate.unitScoped) return state;
  const units = state.units && typeof state.units === "object" ? Object.values(state.units) : [];
  const passedUnits = units.filter((unit) => unit?.status === "passed").length;
  const status = units.length > 0 && passedUnits === units.length ? "passed" : state.status === "failed" ? "failed" : "pending";
  return { ...state, status, passedUnits, totalUnits: units.length };
}

export function gateIsPassed(mission, gateId) {
  return gateState(mission, gateId)?.status === "passed";
}

export function phaseRequiredGates(phase) {
  return GATES.filter((gate) => gate.phase === phase).map((gate) => gate.id);
}

/** Gates that must be green before `target` can be entered. */
export function blockingGates(mission, target) {
  const targetIndex = phaseIndex(target);
  if (targetIndex < 0) return [];
  const required = new Set(requiredFor(mission));
  return GATES.filter((gate) => required.has(gate.id) && phaseIndex(gate.phase) < targetIndex).map((gate) => gate.id);
}

export function canEnterPhase(mission, target) {
  const targetIndex = phaseIndex(target);
  if (targetIndex < 0) return { ok: false, reason: `неизвестная фаза: ${target}` };
  if (target === "fix") return { ok: true, reason: "" };
  const missing = blockingGates(mission, target).filter((id) => !gateIsPassed(mission, id));
  if (missing.length === 0) return { ok: true, reason: "" };
  const titles = missing.map((id) => `${id} ${gateById(id)?.title ?? ""}`.trim());
  return { ok: false, reason: `сначала закройте гейты: ${titles.join("; ")}`, missing };
}

/** Move to the next phase; `handoff` additionally requires the acceptance PASS. */
export function advancePhase(mission, target) {
  const wanted = target ?? PHASES[phaseIndex(mission.phase) + 1];
  if (!wanted) return { ok: false, reason: "миссия уже в последней фазе" };
  if (!PHASES.includes(wanted)) return { ok: false, reason: `неизвестная фаза: ${wanted}` };
  const check = canEnterPhase(mission, wanted);
  if (!check.ok) return { ok: false, reason: check.reason, missing: check.missing };
  if (wanted === "handoff") {
    const acceptance = acceptanceVerdict(mission);
    if (acceptance.required > 0 && !acceptance.pass) {
      return { ok: false, reason: `приёмка не пройдена: ${acceptance.failed} из ${acceptance.required} проверок не PASS (quality_gate action=accept run=true)`, missing: ["G11"] };
    }
    const needsRelease = requiredFor(mission).includes("G13");
    if (needsRelease) {
      const release = releaseVerdict(mission);
      if (release.total === 0) {
        return { ok: false, reason: "профиль turnkey требует релиза: добавьте шаги в release (quality_gate action=release run=true)", missing: ["G13"] };
      }
      if (!release.pass) {
        return { ok: false, reason: `релиз не пройден: ${release.failed} из ${release.required} шагов не PASS (quality_gate action=release run=true)`, missing: ["G13"] };
      }
    }
  }
  const from = mission.phase;
  mission.phase = wanted;
  pushHistory(mission, `phase ${from} -> ${wanted}`);
  return { ok: true, reason: "", mission: touch(mission) };
}

export function acceptanceVerdict(mission) {
  const items = Array.isArray(mission?.acceptance) ? mission.acceptance : [];
  const withCommand = items.filter((item) => typeof item.command === "string" && item.command.length > 0);
  const passed = withCommand.filter((item) => item.status === "pass").length;
  const failed = withCommand.filter((item) => item.status !== "pass").length;
  return { required: withCommand.length, passed, failed, pass: withCommand.length > 0 && failed === 0 };
}

export function releaseVerdict(mission) {
  const steps = Array.isArray(mission?.release?.steps) ? mission.release.steps : [];
  const withCommand = steps.filter((step) => typeof step.command === "string" && step.command.length > 0);
  const passed = withCommand.filter((step) => step.status === "pass").length;
  return { total: steps.length, required: withCommand.length, passed, failed: withCommand.length - passed, pass: withCommand.length > 0 && passed === withCommand.length };
}

export function passGate(mission, gateId, options = {}) {
  const gate = gateById(gateId);
  if (!gate) return { ok: false, reason: `неизвестный гейт: ${gateId}` };
  if (["G0", "G1", "G2"].includes(gate.id)) {
    const check = preworkGateCheck(mission, gate.id);
    if (!check.ok) {
      return { ok: false, reason: `${gate.id} не закрывается: ${check.missing.join("; ")}` };
    }
  }
  if (gate.id === "G4" && String(mission.profile) !== "fast") {
    const unit = (mission.units ?? []).find((item) => item.id === String(options.unit ?? ""));
    if (!unit && !options.unit) return { ok: false, reason: "G4 привязан к единице: передайте unit=u1" };
    if (!unit) return { ok: false, reason: `единица не найдена: ${options.unit}` };
    if ((unit.dod ?? []).length === 0) return { ok: false, reason: `G4 требует DoD единицы ${unit.id}: добавьте dod=[…] действие plan/unit` };
  }
  if (gate.id === "G3") {
    const check = briefGateCheck(mission);
    if (!check.ok) {
      return { ok: false, reason: `G3 не закрывается без направления: ${check.missing.join("; ")}. Заполните: quality_gate action=brief …` };
    }
  }
  const evidence = String(options.evidence ?? "").trim();
  if (evidence.length < EVIDENCE_MIN_CHARS) {
    return {
      ok: false,
      reason: `гейт ${gate.id} требует доказательство ≥${EVIDENCE_MIN_CHARS} символов: команда, метрика или путь к отчёту`,
    };
  }
  const state = mission.gates[gate.id] ?? { status: "pending", units: {} };
  const at = new Date().toISOString();
  if (gate.unitScoped) {
    const unitId = String(options.unit ?? "").trim();
    if (!unitId) return { ok: false, reason: `гейт ${gate.id} привязан к единице: передайте unit=u1` };
    const unit = (mission.units ?? []).find((item) => item.id === unitId);
    if (!unit) return { ok: false, reason: `единица не найдена: ${unitId}` };
    state.units = { ...(state.units ?? {}), [unitId]: { status: "passed", at, evidence } };
    const units = Object.values(state.units);
    state.status = units.length > 0 && units.every((item) => item.status === "passed") ? "passed" : "pending";
    if (!unit.evidence.includes(evidence)) unit.evidence = [...unit.evidence, evidence].slice(-20);
  } else {
    state.status = "passed";
  }
  state.at = at;
  state.attempts = 0;
  state.evidence = evidence;
  state.note = String(options.note ?? "").slice(0, 400);
  mission.gates[gate.id] = state;
  pushHistory(mission, `gate ${gate.id} passed${options.unit ? ` (${options.unit})` : ""}`);
  touch(mission);
  return { ok: true, reason: "", gate: state };
}

export function failGate(mission, gateId, options = {}) {
  const gate = gateById(gateId);
  if (!gate) return { ok: false, reason: `неизвестный гейт: ${gateId}` };
  const state = mission.gates[gate.id] ?? { status: "pending", units: {} };
  const at = new Date().toISOString();
  state.attempts = (Number(state.attempts) || 0) + 1;
  if (gate.unitScoped && options.unit) {
    state.units = { ...(state.units ?? {}), [String(options.unit)]: { status: "failed", at, evidence: String(options.evidence ?? "").slice(0, 400) } };
    state.status = "failed";
  } else {
    state.status = "failed";
  }
  state.at = at;
  state.evidence = String(options.evidence ?? "").slice(0, 400);
  mission.gates[gate.id] = state;
  pushHistory(mission, `gate ${gate.id} failed (attempt ${state.attempts})`);
  touch(mission);
  const escalate = state.attempts >= 2;
  return {
    ok: true,
    reason: "",
    gate: state,
    escalate,
    hint: escalate ? `${gate.id} упал ${state.attempts} раз(а): тот же подход не работает — смените способ, разделите задачу или спросите владельца` : "",
  };
}

export function unitById(mission, idOrName) {
  const key = String(idOrName ?? "").trim().toLowerCase();
  if (!key) return null;
  return (
    (mission.units ?? []).find((unit) => unit.id.toLowerCase() === key) ??
    (mission.units ?? []).find((unit) => unit.name.toLowerCase() === key) ??
    null
  );
}

export function setUnitStatus(mission, idOrName, status, options = {}) {
  const unit = unitById(mission, idOrName);
  if (!unit) return { ok: false, reason: `единица не найдена: ${idOrName}` };
  if (!["todo", "doing", "done", "blocked"].includes(status)) {
    return { ok: false, reason: `неизвестный статус: ${status}` };
  }
  if (status === "done") {
    const missing = requiredFor(mission)
      .map((id) => gateById(id))
      .filter((gate) => gate?.unitScoped)
      .filter((gate) => gateState(mission, gate.id)?.units?.[unit.id]?.status !== "passed");
    if (missing.length > 0) {
      return {
        ok: false,
        reason: `единица ${unit.id} не может быть done: не пройдены ${missing.map((gate) => gate.id).join(", ")} — закройте их с evidence`,
      };
    }
  }
  unit.status = status;
  if (typeof options.evidence === "string" && options.evidence.trim().length > 0) {
    unit.evidence = [...unit.evidence, options.evidence.trim()].slice(-20);
  }
  pushHistory(mission, `unit ${unit.id} -> ${status}`);
  touch(mission);
  return { ok: true, reason: "", unit };
}

export function planUnit(mission, raw) {
  const name = String(raw?.name ?? "").trim();
  if (!name) return { ok: false, reason: "нужно имя единицы (name)" };
  const existing = (mission.units ?? []).find((unit) => unit.name.toLowerCase() === name.toLowerCase());
  if (existing) return { ok: true, reason: "уже есть", unit: existing, duplicate: true };
  if ((mission.units ?? []).length >= 40) return { ok: false, reason: "лимит 40 единиц" };
  const index = (mission.units ?? []).length;
  const unit = {
    id: `u${index + 1}`,
    name: name.slice(0, 120),
    kind: ["page", "form", "admin", "component", "doc", "api"].includes(String(raw?.kind ?? "")) ? String(raw.kind) : "page",
    status: "todo",
    dod: Array.isArray(raw?.dod) ? raw.dod.map((item) => String(item).slice(0, 200)).slice(0, 12) : [],
    evidence: [],
  };
  mission.units = [...(mission.units ?? []), unit];
  pushHistory(mission, `unit ${unit.id} planned`);
  touch(mission);
  return { ok: true, reason: "", unit };
}

/** Compact progress used by the status text and the prompt line. */
export function progress(mission) {
  const required = requiredFor(mission);
  const passed = required.filter((id) => gateIsPassed(mission, id));
  const units = mission.units ?? [];
  return {
    profile: profileOf(mission),
    phase: mission.phase,
    required,
    passed,
    missing: required.filter((id) => !gateIsPassed(mission, id)),
    units: units.length,
    unitsDone: units.filter((unit) => unit.status === "done").length,
    percent: required.length === 0 ? 0 : Math.round((passed.length / required.length) * 100),
  };
}

/** Everything that blocks a handoff, in priority order. */
export function blockingWork(mission) {
  const result = [];
  const current = progress(mission);
  for (const id of current.missing) {
    const gate = gateById(id);
    if (!gate) continue;
    const state = gateState(mission, id);
    if (gate.unitScoped && state?.units) {
      const pending = (mission.units ?? []).filter((unit) => state.units?.[unit.id]?.status !== "passed");
      if (pending.length > 0) {
        result.push(`${id} ${gate.title}: осталось единиц ${pending.length} (${pending.slice(0, 4).map((unit) => unit.id).join(", ")})`);
        continue;
      }
    }
    result.push(`${id} ${gate.title}: ${gate.metric}`);
  }
  const verdict = acceptanceVerdict(mission);
  if (verdict.required === 0) result.push("G11 приёмка: в миссии нет ни одной проверки с командой — добавьте acceptance");
  if (requiredFor(mission).includes("G13")) {
    const release = releaseVerdict(mission);
    if (release.total === 0) result.push("G13 релиз: шаги не заданы (quality_gate action=start release=[…])");
    else if (!release.pass) result.push(`G13 релиз: ${release.failed} из ${release.required} шагов не PASS`);
  }
  return result.slice(0, 10);
}

export function describeGate(mission, id) {
  const gate = gateById(id);
  if (!gate) return null;
  const state = gateState(mission, id);
  return {
    id: gate.id,
    title: gate.title,
    phase: gate.phase,
    metric: gate.metric,
    status: state?.status ?? "pending",
    evidence: state?.evidence ?? "",
    unitScoped: gate.unitScoped === true,
  };
}

export { GATES, PHASES, PROFILE_GATES };
