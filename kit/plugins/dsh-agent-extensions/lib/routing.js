/**
 * Model/effort routing for project agents.
 *
 * Explicit frontmatter wins; otherwise the role has a safe default and the task
 * complexity can only promote effort, never silently downgrade quality-critical
 * roles. `max` is reserved for an explicit override or a critical task.
 */

const PRO = "deepseek-v4-pro";
const FLASH = "deepseek-flash";
const EFFORTS = new Set(["off", "low", "high", "max"]);

/*
 * Default is intentionally flash: it exists on every DSH account. Quality is
 * raised with effort, not with an implicit paid model. A manual `model:` in
 * agent frontmatter or `model=deepseek-v4-pro` in project_agent opts into pro.
 * If a manually selected pro is rejected, runProjectAgent retries flash.
 */
const ROLE_DEFAULTS = {
  coordinator: { model: FLASH, effort: "high" },
  synthesizer: { model: FLASH, effort: "high" },
  verifier: { model: FLASH, effort: "high" },
  reviewer: { model: FLASH, effort: "high" },
  researcher: { model: FLASH, effort: "high" },
  security: { model: FLASH, effort: "high" },
  performance: { model: FLASH, effort: "high" },
  "ui-critic": { model: FLASH, effort: "high" },
  a11y: { model: FLASH, effort: "high" },
  "cms-ops": { model: FLASH, effort: "high" },
  builder: { model: FLASH, effort: "high" },
  tester: { model: FLASH, effort: "low" },
};

const CRITICAL = /(?:critical|critically|security|vulnerab|exploit|migration|migrate|architecture|refactor|audit|data loss|критич|безопас|уязвим|миграц|архитект|рефактор|аудит|потер[яи] данных)/iu;
const SIMPLE = /(?:typo|rename|format|lint|status|grep|list|опечат|переимен|формат|статус|список)/iu;
const MAX_QUALITY = /(?:max quality|maximum quality|best possible|quality:max|максимальн\w* качеств)/iu;

export function normalizeEffort(value) {
  const effort = String(value ?? "").toLowerCase();
  return EFFORTS.has(effort) ? effort : "";
}

export function chooseAgentRoute(definition = {}, task = "", override = {}) {
  const role = String(definition?.name ?? "").toLowerCase();
  const defaults = ROLE_DEFAULTS[role] ?? { model: PRO, effort: "high" };
  const explicitModel = String(definition?.model ?? "").trim();
  const explicitEffort = normalizeEffort(definition?.effort);
  const text = String(task ?? "");
  let model = explicitModel || defaults.model;
  let effort = explicitEffort || defaults.effort;
  const reasons = [];

  if (explicitModel) reasons.push("agent model");
  if (explicitEffort) reasons.push("agent effort");

  if (CRITICAL.test(text)) {
    if (!explicitEffort && effort !== "high" && effort !== "max") { effort = "high"; reasons.push("critical -> high"); }
  }
  if (MAX_QUALITY.test(text)) {
    effort = "max";
    reasons.push("explicit max quality");
  }
  if (!explicitEffort && SIMPLE.test(text) && effort === "high" && !CRITICAL.test(text)) {
    effort = "low";
    reasons.push("simple task -> low");
  }

  const overrideModel = String(override?.model ?? "").trim();
  const overrideEffort = normalizeEffort(override?.effort);
  if (overrideModel) { model = overrideModel; reasons.push("tool model override"); }
  if (overrideEffort) { effort = overrideEffort; reasons.push("tool effort override"); }

  return { model, reasoningEffort: effort, reasons, role };
}

export function agentOptionsFor(route) {
  const options = {};
  if (route?.model) options.model = route.model;
  if (route?.reasoningEffort) options.reasoningEffort = route.reasoningEffort;
  return options;
}
