/**
 * Hard UI gate for browser_qa.
 *
 * It observes UI file writes and browser_qa results. At `agent/turn-stopping`
 * a dirty session gets a steer message instead of being allowed to close: the
 * model must run `audit matrix=full` until overflow, console errors and markup
 * issues are zero.
 *
 * 2.24: when the project has a quality mission (`.dsh/quality/mission.json`)
 * with a `standard` or `turnkey` profile, the gate is strict — a clean audit is
 * no longer enough. The session must also have a fresh `a11y` run with zero
 * serious issues, and a failing `interact` scenario keeps the turn open. That
 * closes the "green audit, broken menu" hole: geometry is not behaviour.
 *
 * A bounded number of reminders prevents an accidental infinite turn.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { REQUIRED_ORIENTATIONS } from "./qa.js";

const UI_FILE = /\.(?:html?|xhtml|css|scss|sass|less|jsx|tsx|vue|svelte|astro|mdx)$/iu;
const SKIP_PATH = /(?:^|[\\/])(?:node_modules|\.git|\.dsh|dist|build|coverage|qa)(?:[\\/]|$)/iu;
const SHELL_WRITE = /(?:^|[\s"'=])(?:>|>>|Set-Content|Add-Content|Out-File|Copy-Item|Move-Item|cp|mv|sed\s+-i|perl\s+-pi|tee)\b/iu;
const MAX_REMINDERS = 4;
const MAX_PATHS = 12;

/**
 * Optional critical-scenario coverage: `.dsh/quality/ui.json` with
 * `{ "scenarios": ["menu", "checkout"] }`. When present, a single passing
 * interact is no longer enough; distinct interact runs must cover the list.
 */
export function readUiCoverage(cwd) {
  if (!cwd) return [];
  for (const name of ["ui.json", "ui-coverage.json"]) {
    try {
      const raw = JSON.parse(fs.readFileSync(path.join(cwd, ".dsh", "quality", name), "utf8"));
      const scenarios = Array.isArray(raw?.scenarios) ? raw.scenarios : [];
      return scenarios
        .map((item) => (typeof item === "string" ? item : item?.name))
        .filter((item) => typeof item === "string" && item.trim().length > 0)
        .map((item) => item.trim())
        .slice(0, 20);
    } catch {
      /* optional */
    }
  }
  return [];
}

function shellUiPath(command) {
  const match = String(command).match(/(?:[A-Za-z]:[\\/]|\.{0,2}[\\/])?[^\s"'<>|;]+\.(?:html?|xhtml|css|scss|sass|less|jsx|tsx|vue|svelte|astro|mdx)/iu);
  return match?.[0] ?? "";
}

function pathOf(target) {
  const value = target?.displayPath ?? target?.path ?? target?.file ?? "";
  return typeof value === "string" ? value : "";
}

function sessionIdOf(ctx, actor, agent) {
  const direct = actor?.id ?? actor?.session?.id ?? agent?.id;
  if (typeof direct === "string" && direct.length > 0) return direct;
  try {
    const current = ctx.get?.("agents")?.currentInitiator?.();
    return typeof current?.id === "string" ? current.id : "";
  } catch {
    return "";
  }
}

function cwdOf(ctx, actor, agent) {
  const direct = actor?.session?.header?.cwd ?? agent?.session?.header?.cwd;
  if (typeof direct === "string" && direct.length > 0) return direct;
  try {
    const current = ctx.get?.("agents")?.currentInitiator?.();
    return typeof current?.session?.header?.cwd === "string" ? current.session.header.cwd : "";
  } catch {
    return "";
  }
}

/**
 * Kit-wide quality defaults, read straight from `~/.dsh/kit.settings.json`.
 * The gate is strict out of the box (`profile: "standard"`), so a fresh
 * install checks accessibility without any setup step.
 */
export function qualityDefaults() {
  try {
    const home = process.env.DSH_HOME || path.join(os.homedir(), ".dsh");
    const raw = JSON.parse(fs.readFileSync(path.join(home, "kit.settings.json"), "utf8"));
    const quality = raw?.quality ?? {};
    const profile = ["fast", "standard", "turnkey"].includes(String(quality.profile)) ? String(quality.profile) : "standard";
    return { enabled: quality.enabled !== false, profile };
  } catch {
    return { enabled: true, profile: "standard" };
  }
}

/** Mission profile wins when a mission exists; otherwise the kit default. */
export function strictModeFor(cwd) {
  if (!cwd) return false;
  const settings = qualityDefaults();
  if (!settings.enabled) return false;
  try {
    const raw = fs.readFileSync(path.join(cwd, ".dsh", "quality", "mission.json"), "utf8");
    const mission = JSON.parse(raw);
    if (mission?.profile === "standard" || mission?.profile === "turnkey") return true;
    if (mission?.profile === "fast") return false;
  } catch {
    /* no mission: fall through to the kit default */
  }
  return settings.profile !== "fast";
}

function findAudit(value, depth = 0) {
  if (!value || typeof value !== "object" || depth > 4) return null;
  if (value.summary && (Array.isArray(value.reports) || value.summary.widthsChecked !== undefined || value.summary.markupIssues !== undefined)) {
    return value;
  }
  for (const key of ["value", "result", "data", "structuredContent", "output"]) {
    const found = findAudit(value[key], depth + 1);
    if (found) return found;
  }
  return null;
}

function resultText(result) {
  if (typeof result?.text === "string") return result.text;
  const content = result?.content;
  if (!Array.isArray(content)) return "";
  return content
    .filter((block) => block && block.type === "text" && typeof block.text === "string")
    .map((block) => block.text)
    .join("\n");
}

/** The normalized tool result is `{content:[{type:'text',text}]}`, so parse the audit summary. */
function auditFromText(result) {
  if (result?.isError === true) return null;
  const text = resultText(result);
  if (!text.includes("browser_qa audit:")) return null;
  const coverage = text.match(/Покрытие: ([^\n]+)/u);
  const orientations = coverage
    ? [...coverage[1].matchAll(/(phone-portrait|phone-landscape|tablet-portrait|tablet-landscape)\s*(✓|✗)/gu)]
        .filter((match) => match[2] === "✓")
        .map((match) => match[1])
    : [];
  const summary = text.match(/Итог: overflow на (\d+) из (\d+)[^\n]*console errors: (\d+)[^\n]*markup: (\d+)/iu);
  if (summary) {
    return {
      reports: [],
      summary: {
        widthsWithOverflow: Number(summary[1]),
        widthsChecked: Number(summary[2]),
        consoleErrors: Number(summary[3]),
        markupIssues: Number(summary[4]),
        orientations,
        matrixComplete: REQUIRED_ORIENTATIONS.every((label) => orientations.includes(label)),
      },
    };
  }
  const rows = [...text.matchAll(/- (\d+)px: overflow (?:нет|(\d+)px)[^\n]*console errors: (\d+)[^\n]*markup: (\d+)/giu)];
  if (rows.length === 0) return null;
  return {
    reports: rows.map((row) => ({ width: Number(row[1]) })),
    summary: {
      widthsWithOverflow: rows.filter((row) => row[2] !== undefined).length,
      widthsChecked: rows.length,
      consoleErrors: rows.reduce((sum, row) => sum + Number(row[3]), 0),
      markupIssues: rows.reduce((sum, row) => sum + Number(row[4]), 0),
      orientations,
      matrixComplete: REQUIRED_ORIENTATIONS.every((label) => orientations.includes(label)),
    },
  };
}

/** `serious 0 · moderate 2 · minor 1 · фокус: невидим 0, перекрыт 0` */
function a11yFromText(result) {
  const text = resultText(result);
  if (!text.includes("browser_qa a11y:")) return null;
  const counts = text.match(/serious (\d+) · moderate (\d+) · minor (\d+)/u);
  if (!counts) return null;
  return {
    serious: Number(counts[1]),
    moderate: Number(counts[2]),
    minor: Number(counts[3]),
    pass: /Итог: PASS/u.test(text),
    focusObscured: Number((text.match(/перекрыт (\d+)/u) ?? [])[1] ?? 0),
  };
}

function interactFromText(result) {
  const text = resultText(result);
  if (!text.includes("browser_qa interact:")) return null;
  return { pass: /Итог: PASS/u.test(text), text: text.slice(0, 400) };
}

/**
 * A clean audit means zero overflow, console and markup issues *and* coverage
 * of every required orientation. Phones and tablets in both orientations are
 * the contract; a 3-width desktop-centred pass is not clean.
 */
function cleanAudit(summary) {
  const checked = Number(summary?.widthsChecked ?? 1);
  const orientations = Array.isArray(summary?.orientations) ? summary.orientations : [];
  const matrixComplete = REQUIRED_ORIENTATIONS.every((label) => orientations.includes(label));
  return (
    checked > 0 &&
    matrixComplete &&
    Number(summary?.widthsWithOverflow ?? 0) === 0 &&
    Number(summary?.consoleErrors ?? 0) === 0 &&
    Number(summary?.markupIssues ?? 0) === 0
  );
}

function summaryText(summary) {
  if (!summary) return "audit ещё не запускался";
  const orientations = Array.isArray(summary?.orientations) ? summary.orientations : [];
  const coverage = REQUIRED_ORIENTATIONS.filter((label) => orientations.includes(label)).length;
  return `audit: overflow ${summary.widthsWithOverflow ?? "?"} · console ${summary.consoleErrors ?? "?"} · markup ${summary.markupIssues ?? "?"} · matrix ${coverage}/${REQUIRED_ORIENTATIONS.length}`;
}

export function createUiGate(ctx) {
  const states = new Map();
  const logger = ctx.logger;

  function stateFor(sessionId) {
    let state = states.get(sessionId);
    if (!state) {
      state = {
        dirty: false,
        lastEditAt: 0,
        auditAt: 0,
        clean: false,
        summary: null,
        a11yAt: 0,
        a11y: null,
        interactAt: 0,
        interact: null,
        interactRuns: new Set(),
        coverage: [],
        paths: new Set(),
        reminders: 0,
      };
      states.set(sessionId, state);
      if (states.size > 200) states.delete(states.keys().next().value);
    }
    return state;
  }

  function markUi(target, actor) {
    const file = pathOf(target);
    if (!UI_FILE.test(file) || SKIP_PATH.test(file)) return;
    const sessionId = sessionIdOf(ctx, actor);
    if (!sessionId) return;
    const state = stateFor(sessionId);
    state.dirty = true;
    /* Any new UI write invalidates earlier evidence: a stale green audit is
     * exactly how "done" used to be claimed before the change was checked. */
    state.clean = false;
    state.a11y = null;
    state.interact = null;
    state.interactRuns.clear();
    state.coverage = readUiCoverage(cwdOf(ctx, actor));
    state.lastEditAt = Date.now();
    state.reminders = 0;
    state.paths.add(file);
    if (state.paths.size > MAX_PATHS) state.paths.delete(state.paths.values().next().value);
  }

  function onToolResult(exec, result) {
    if (exec?.name !== "browser_qa") return;
    const action = exec?.arguments?.action ?? exec?.args?.action ?? exec?.input?.action;
    if (!["audit", "a11y", "interact"].includes(String(action))) return;
    const sessionId = sessionIdOf(ctx, exec?.agent, exec?.agent);
    if (!sessionId) return;
    const state = stateFor(sessionId);
    if (action === "audit") {
      const payload = findAudit(result) ?? auditFromText(result);
      if (!payload) return;
      state.auditAt = Date.now();
      state.clean = cleanAudit(payload.summary);
      state.summary = payload.summary ?? null;
      logger?.debug?.(`[ui-gate] ${sessionId}: ${summaryText(payload.summary)}`);
      return;
    }
    if (action === "a11y") {
      const parsed = a11yFromText(result);
      if (!parsed) return;
      state.a11yAt = Date.now();
      state.a11y = parsed;
      logger?.debug?.(`[ui-gate] ${sessionId}: a11y serious ${parsed.serious}`);
      return;
    }
    const parsed = interactFromText(result);
    if (!parsed) return;
    state.interactAt = Date.now();
    state.interact = parsed;
    if (parsed.pass === true) {
      const steps = exec?.arguments?.steps ?? exec?.args?.steps ?? exec?.input?.steps ?? [];
      const digest = crypto.createHash("sha1").update(JSON.stringify(steps)).digest("hex").slice(0, 12);
      state.interactRuns.add(digest);
    }
  }

  /** What still blocks the turn, in the order the model should fix it. */
  function unmetChecks(state, strict) {
    const missing = [];
    if (!state.auditAt || !state.clean) missing.push("audit");
    else if (state.summary && !state.summary.matrixComplete) missing.push("matrix");
    if (!strict) return missing;
    if (!state.a11yAt || state.a11yAt < state.lastEditAt) missing.push("a11y-missing");
    else if (Number(state.a11y?.serious ?? 0) > 0) missing.push("a11y-issues");
    if (!state.interactAt || state.interactAt < state.lastEditAt) missing.push("interact-missing");
    else if (state.interact && state.interact.pass !== true) missing.push("interact-fail");
    else if ((state.coverage?.length ?? 0) > 0 && (state.interactRuns?.size ?? 0) < state.coverage.length) missing.push("interact-coverage");
    return missing;
  }

  function steerText(state, strict, missing) {
    const files = [...state.paths].slice(0, 6).join(", ") || "UI-файлы";
    const lines = [
      "<ui-gate>",
      `Изменены UI-файлы: ${files}.`,
      `Последний ${summaryText(state.summary)}.`,
    ];
    if (missing.includes("audit")) {
      lines.push("Ход не закрыт: запусти browser_qa action=audit matrix=full (телефон 390×844 и 844×390, планшет 768×1024 и 1024×768, десктоп 1440×900; лучше с outDir).");
      lines.push("Overflow проверяй отдельно на каждой ширине и ориентации: назови элементы-виновники, почини, прогони audit заново.");
      lines.push("Исправь также console errors и markup (alt, label, duplicate id, heading order). Не заявляй «готово», пока audit не чистый и покрытие не 4/4.");
    }
    if (missing.includes("matrix")) {
      lines.push("Аудит чистый, но покрытие неполное: прогони browser_qa action=audit matrix=full (нужно 4/4: phone/tablet × portrait/landscape).");
    }
    if (missing.includes("a11y-missing")) {
      lines.push("Гейт качества (профиль standard/turnkey) требует доступность: запусти browser_qa action=a11y на том же URL и почини всё serious (контраст, имена, label, тап-таргеты).");
    }
    if (missing.includes("a11y-issues")) {
      lines.push(`browser_qa a11y нашёл serious ${state.a11y?.serious ?? "?"}: почини и прогони a11y заново — порог 0.`);
    }
    if (missing.includes("interact-missing")) {
      lines.push("Гейт качества требует поведение, а не только геометрию: запусти browser_qa action=interact хотя бы по одному ключевому сценарию (меню, форма, модалка) и приложи PASS.");
    }
    if (missing.includes("interact-fail")) {
      lines.push("Сценарий browser_qa action=interact упал: элемент перекрыт, невидим или не прошло ожидание. Почини и прогони сценарий заново.");
    }
    if (missing.includes("interact-coverage")) {
      lines.push(`Нужно покрытие критических сценариев (${(state.coverage ?? []).join(", ")}): сейчас пройдено ${state.interactRuns?.size ?? 0}/${state.coverage?.length ?? 0}. Прогони отдельный interact для каждого сценария из .dsh/quality/ui.json.`);
    }
    lines.push("</ui-gate>");
    return lines.join("\n");
  }

  async function turnStopping(payload) {
    const agent = payload?.agent;
    const sessionId = sessionIdOf(ctx, agent, agent);
    if (!sessionId) return;
    const state = states.get(sessionId);
    if (!state?.dirty) return;
    const strict = strictModeFor(cwdOf(ctx, agent, agent));
    const missing = unmetChecks(state, strict);
    if (missing.length === 0) {
      state.dirty = false;
      state.reminders = 0;
      state.paths.clear();
      return;
    }
    if (state.reminders >= MAX_REMINDERS) {
      logger?.warn?.(`[ui-gate] ${sessionId}: ${MAX_REMINDERS} reminders without clean checks (${missing.join(", ")}); allowing the turn to close`);
      state.dirty = false;
      return;
    }
    state.reminders += 1;
    const text = steerText(state, strict, missing);
    try {
      agent.steer({
        id: crypto.randomUUID(),
        role: "user",
        content: [{ type: "text", text }],
        source: { kind: "user" },
      });
      logger?.info?.(`[ui-gate] ${sessionId}: steered (${missing.join(", ")})`);
    } catch (error) {
      logger?.warn?.(`[ui-gate] ${sessionId}: steer failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  const disposers = [];
  if (typeof ctx.on === "function") {
    for (const event of ["fs/write-intent", "fs/edit-intent"]) {
      try {
        const dispose = ctx.on(event, async (target, actor, next) => {
          const decision = typeof next === "function" ? await next() : undefined;
          markUi(target, actor);
          return decision;
        });
        if (typeof dispose === "function") disposers.push(dispose);
      } catch (error) {
        logger?.warn?.(`[ui-gate] ${event} hook skipped: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    try {
      const dispose = ctx.on("tools/result", (exec, result) => onToolResult(exec, result));
      if (typeof dispose === "function") disposers.push(dispose);
    } catch (error) {
      logger?.warn?.(`[ui-gate] tools/result hook skipped: ${error instanceof Error ? error.message : String(error)}`);
    }
    try {
      const dispose = ctx.on("tools/pre-execute", async (exec, next) => {
        const decision = typeof next === "function" ? await next() : { kind: "allow" };
        const command = exec?.arguments?.command;
        if (
          decision?.kind === "allow" &&
          (exec?.name === "pwsh" || exec?.name === "bash" || exec?.name === "shell") &&
          typeof command === "string" &&
          SHELL_WRITE.test(command)
        ) {
          const file = shellUiPath(command);
          if (file) markUi({ displayPath: file }, exec.agent);
        }
        return decision;
      });
      if (typeof dispose === "function") disposers.push(dispose);
    } catch (error) {
      logger?.warn?.(`[ui-gate] tools/pre-execute hook skipped: ${error instanceof Error ? error.message : String(error)}`);
    }
    try {
      const dispose = ctx.on("agent/turn-stopping", (payload) => turnStopping(payload));
      if (typeof dispose === "function") disposers.push(dispose);
    } catch (error) {
      logger?.warn?.(`[ui-gate] turn-stopping hook skipped: ${error instanceof Error ? error.message : String(error)}`);
    }
    try {
      const dispose = ctx.on("agent/disposed", (payload) => {
        const id = sessionIdOf(ctx, payload?.agent, payload?.agent);
        if (id) states.delete(id);
      });
      if (typeof dispose === "function") disposers.push(dispose);
    } catch {
      /* optional */
    }
  }

  return {
    markUi,
    onToolResult,
    turnStopping,
    dispose() {
      for (const dispose of disposers) {
        try { dispose(); } catch { /* best effort */ }
      }
      states.clear();
    },
  };
}
