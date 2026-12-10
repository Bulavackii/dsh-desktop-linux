/**
 * Human-readable rendering for the quality_gate tool.
 *
 * Kept separate from index.js so tests can assert the exact strings the model
 * sees without booting a plugin context.
 */
import { PHASE_LABELS, PHASES, phaseIndex } from "./schema.js";
import { acceptanceVerdict, blockingWork, describeGate, gateState, progress, requiredFor } from "./machine.js";
import { chosenVariant, variantsRequired } from "./design.js";

const MARK = { passed: "PASS", failed: "FAIL", pending: "—" };

export function formatStatus(mission) {
  if (!mission) return "миссии нет: quality_gate action=start task=\"…\" создаёт её";
  const current = progress(mission);
  const phaseLabel = PHASE_LABELS[mission.phase] ?? mission.phase;
  const gates = requiredFor(mission)
    .map((id) => describeGate(mission, id))
    .filter(Boolean)
    .map((gate) => `${gate.id} ${MARK[gate.status] ?? "—"}`)
    .join(" · ");
  const unitRows = (mission.units ?? []).map((unit) => {
    const marks = requiredFor(mission)
      .map((id) => describeGate(mission, id))
      .filter((gate) => gate?.unitScoped)
      .map((gate) => `${gate.id}${gateState(mission, gate.id)?.units?.[unit.id]?.status === "passed" ? "+" : "−"}`)
      .join("");
    return `  ${unit.id} ${unit.name} [${unit.status}] ${marks}`;
  });
  const acceptance = acceptanceVerdict(mission);
  const brief = mission.design?.brief ?? null;
  const variants = mission.design?.variants ?? [];
  const chosen = chosenVariant(mission);
  const triggers = variantsRequired(mission);
  const product = mission.design?.product ?? null;
  const references = mission.design?.references ?? [];
  const plan = mission.plan ?? { steps: [], risks: [], blockers: [] };
  const preworkLines = [
    `Продукт: ${product ? `пользователей ${product.audience.length} · страниц ${product.pages.length} · метрик ${product.success.length}` : "не заполнен"} · референсов с измерениями ${references.filter((ref) => ref && ref.metrics).length}`,
    `План: шагов ${(plan.steps ?? []).length} · рисков ${(plan.risks ?? []).length} · блокеров открытых ${(plan.blockers ?? []).filter((blocker) => blocker.open).length} · решений ${(mission.decisions ?? []).length}`,
  ];
  const briefLine = `Направление: ${brief ? `палитра ${brief.palette.length} · шрифты ${brief.typefaces.join(", ") || "—"} · референсов ${brief.references.length}` : "бриф не заполнен"} · вариантов ${variants.length}${chosen ? `, выбран ${chosen.id}` : ""}${triggers.length > 0 ? ` · триггер: ${triggers.join(", ")}` : ""}`;
  const lines = [
    `Миссия: ${mission.task.slice(0, 140)}`,
    `Профиль: ${current.profile} · тип: ${mission.type} · стек: ${(mission.stack ?? []).join(", ") || "не указан"}`,
    `Фаза: ${mission.phase} (${phaseLabel}) · гейтов ${current.passed.length}/${current.required.length} = ${current.percent}%`,
    `Гейты: ${gates}`,
    `Единицы: ${current.unitsDone}/${current.units}`,
    ...unitRows,
    `Приёмка: ${acceptance.passed}/${acceptance.required} PASS${acceptance.required === 0 ? " (проверок с командой нет)" : ""}`,
    ...preworkLines,
    briefLine,
    `Релиз: ${(mission.release?.steps ?? []).length} шагов${(mission.release?.steps ?? []).length > 0 ? ` · PASS ${(mission.release.steps ?? []).filter((step) => step.status === "pass").length}/${(mission.release.steps ?? []).filter((step) => step.command).length}` : ""}`,
  ];
  const blocking = blockingWork(mission);
  if (blocking.length > 0) {
    lines.push("Что мешает сдаче:");
    for (const item of blocking) lines.push(`  - ${item}`);
  } else {
    lines.push("Блокеров нет: миссия готова к handoff.");
  }
  const index = phaseIndex(mission.phase);
  const next = PHASES[index + 1];
  if (next) lines.push(`Следующая фаза: ${next} — quality_gate action=phase (закроет переход только при зелёных гейтах)`);
  return lines.join("\n");
}

export function formatGateList(mission) {
  const required = new Set(requiredFor(mission));
  return [
    "Гейты миссии:",
    ...describeGateRows(mission, required),
    "",
    `Обязательны для профиля «${mission.profile}»: ${[...required].join(", ")}`,
  ].join("\n");
}

function describeGateRows(mission, required) {
  return describeGateIds(mission).map((gate) => {
    const state = gateState(mission, gate.id);
    const mark = MARK[state?.status] ?? "—";
    const star = required.has(gate.id) ? "*" : " ";
    const scope = gate.unitScoped ? ` (по единицам: ${state?.passedUnits ?? 0}/${mission.units?.length ?? 0})` : "";
    const evidence = state?.evidence ? ` · evidence: ${state.evidence.slice(0, 80)}` : "";
    return `${star}${gate.id} ${mark} ${gate.title} — ${gate.metric}${scope}${evidence}`;
  });
}

function describeGateIds(mission) {
  return ["G0", "G1", "G2", "G3", "G4", "G5", "G6", "G7", "G8", "G9", "G10", "G11", "G12"]
    .map((id) => describeGate(mission, id))
    .filter(Boolean);
}

/** One line for the system prompt: cheap, stable, no tables. */
export function formatPromptLine(mission) {
  if (!mission) {
    return "<quality-state>Миссии нет. Для веб-проекта она создаётся автоматически на первом ходе; вручную — /quality start (или tool quality_gate action=start task=\"…\", профиль fast|standard|turnkey).</quality-state>";
  }
  const current = progress(mission);
  const open = current.missing.slice(0, 6).join(" ");
  return [
    "<quality-state>",
    `phase=${mission.phase} profile=${current.profile} gates=${current.passed.length}/${current.required.length} units=${current.unitsDone}/${current.units}`,
    open ? `open_gates=${open}` : "open_gates=none (готово к handoff)",
    "Правило: не заявляй «готово» без evidence в quality_gate; UI-правки закрываются browser_qa (audit+interact+a11y).",
    "</quality-state>",
  ].join("\n");
}
