/**
 * dsh-desktop-kit — Host half.
 *
 * The kit installs as one package in the Plugins UI, so it owns a single
 * Cordis entry. Each bundled plugin mounts as a child plugin through
 * `ctx.plugin`, which keeps its own `inject` list: a plugin that waits for a
 * service the running DSH does not provide stays pending instead of taking
 * the whole kit down.
 *
 * The kit also ships the skills tree. On first run it copies every skill that
 * is missing from the DSH home, never overwriting a skill the user already
 * edited.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  readManifest,
  readBaseline,
  syncSkills,
  loadSkillState,
  STATE_FILE,
} from "./lib/skills-sync.js";
import {
  applyTune,
  collectTuneMetrics,
  detectEnvironment,
  formatDoctor,
  formatPlan,
  formatTune,
  planActions,
  writeTuneReport,
} from "./lib/kit-diagnostics.js";

import * as gkbRuUi from "./plugins/dsh-gkb-ru-ui/lib/index.js";
import * as peakGuard from "./plugins/dsh-peak-guard/index.js";
import * as sessionMove from "./plugins/dsh-session-move/index.js";
import * as profileTransfer from "./plugins/dsh-profile-transfer/index.js";
import * as projectMemory from "./plugins/dsh-project-memory/index.js";
import * as memoryBridge from "./plugins/dsh-memory-bridge/index.js";
import * as tokenLab from "./plugins/dsh-token-lab/lib/index.js";
import * as skillAutopilot from "./plugins/dsh-skill-autopilot/index.js";
import * as repoMap from "./plugins/dsh-repo-map/index.js";
import * as checkpoints from "./plugins/dsh-checkpoints/index.js";
import * as planMode from "./plugins/dsh-plan-mode/index.js";
import * as qualityPipeline from "./plugins/dsh-quality-pipeline/index.js";
import * as remoteOps from "./plugins/dsh-remote-ops/index.js";
import * as i18n from "./plugins/dsh-i18n/index.js";
import * as browserQa from "./plugins/dsh-browser-qa/index.js";
import * as githubReview from "./plugins/dsh-github-review/index.js";
import * as guardrails from "./plugins/dsh-guardrails/index.js";
import * as researchLedger from "./plugins/dsh-research-ledger/index.js";
import * as agentExtensions from "./plugins/dsh-agent-extensions/index.js";
import * as mcpManager from "./plugins/dsh-mcp-manager/index.js";
import * as integrations from "./plugins/dsh-integrations/index.js";
import * as toolsHub from "./plugins/dsh-tools-hub/index.js";
import * as workspaceAttach from "./plugins/dsh-workspace-attach/index.js";
import * as sessionInsights from "./plugins/dsh-session-insights/index.js";
import * as auroraShell from "./plugins/dsh-aurora-shell/index.js";
import { inspectProjectRoles, syncProjectRoles } from "./plugins/dsh-agent-extensions/lib/scaffold.js";
import { planKitUpdate } from "./lib/kit-update.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const KIT_VERSION = (() => {
  try {
    return JSON.parse(fs.readFileSync(path.join(here, "package.json"), "utf8")).version ?? "unknown";
  } catch {
    return "unknown";
  }
})();

const parts = [
  ["dsh-gkb-ru-ui", gkbRuUi],
  ["dsh-token-lab", tokenLab],
  ["dsh-skill-autopilot", skillAutopilot],
  ["dsh-peak-guard", peakGuard],
  ["dsh-session-move", sessionMove],
  ["dsh-profile-transfer", profileTransfer],
  ["dsh-project-memory", projectMemory],
  ["dsh-memory-bridge", memoryBridge],
  ["dsh-repo-map", repoMap],
  ["dsh-checkpoints", checkpoints],
  ["dsh-plan-mode", planMode],
  ["dsh-quality-pipeline", qualityPipeline],
  ["dsh-remote-ops", remoteOps],
  ["dsh-i18n", i18n],
  ["dsh-browser-qa", browserQa],
  ["dsh-github-review", githubReview],
  ["dsh-guardrails", guardrails],
  ["dsh-research-ledger", researchLedger],
  ["dsh-agent-extensions", agentExtensions],
  ["dsh-mcp-manager", mcpManager],
  ["dsh-integrations", integrations],
  ["dsh-tools-hub", toolsHub],
  ["dsh-workspace-attach", workspaceAttach],
  ["dsh-session-insights", sessionInsights],
  ["dsh-aurora-shell", auroraShell],
];

/** The kit itself needs no service; each child declares its own. */
export const inject = [];

const runtimeState = {
  kitVersion: KIT_VERSION,
  startedAt: new Date().toISOString(),
  skills: null,
  mountErrors: [],
  mounted: [],
};

function skillsHome() {
  return process.env.DSH_HOME || path.join(os.homedir(), ".dsh");
}

/**
 * Synchronise bundled skills without ever overwriting a user edit.
 * Unchanged skills update; modified skills stay and are reported.
 */
export function installSkills(logger, options = {}) {
  const home = skillsHome();
  const source = path.join(here, "skills");
  const target = path.join(home, "skills");
  if (!fs.existsSync(source)) return null;
  const manifest = readManifest(here);
  const baseline = readBaseline(here);
  const result = syncSkills({
    source,
    target,
    kitVersion: KIT_VERSION,
    manifest,
    baseline,
    force: options.force === true,
    logger,
  });
  runtimeState.skills = result;
  if (result.conflicts.length > 0) {
    logger?.warn?.(`[dsh-desktop-kit] local edits kept for: ${result.conflicts.join(", ")} (see /kit conflicts)`);
  }
  return result;
}

function kitStatusText() {
  const home = skillsHome();
  const state = loadSkillState(path.join(home, "skills"));
  const skills = runtimeState.skills;
  const tracked = Object.keys(state.skills).length;
  const conflicts = Object.keys(state.conflicts).length;
  const lines = [
    `DSH Desktop Kit ${KIT_VERSION}`,
    `Плагины: ${runtimeState.mounted.length}/${parts.length} смонтированы${runtimeState.mountErrors.length > 0 ? `, ошибок: ${runtimeState.mountErrors.length}` : ""}`,
    `Навыки: пакетных ${tracked} · конфликтов ${conflicts} · состояние ${state.updatedAt || "ещё не записано"}`,
  ];
  if (skills) {
    lines.push(`Последняя синхронизация: +${skills.added.length} ~${skills.updated.length} · конфликтов: ${skills.conflicts.length}`);
    if (skills.conflicts.length > 0) lines.push(`Конфликты (сохранены ваши правки): ${skills.conflicts.join(", ")}`);
  }
  if (runtimeState.mountErrors.length > 0) {
    for (const error of runtimeState.mountErrors.slice(0, 5)) lines.push(`Ошибка ${error.name}: ${error.message}`);
  }
  lines.push(`Состояние: ${path.join(home, "skills", STATE_FILE)}`);
  lines.push("Команды: /kit status | doctor | plan | tune | sync | conflicts | force");
  return lines.join("\n");
}

/** Split `/kit <command> [--flag value] [--json]` without a dependency. */
function parseKitArgs(rest) {
  const flags = new Set();
  const options = {};
  for (let index = 0; index < rest.length; index += 1) {
    const item = rest[index];
    if (!item.startsWith("--")) continue;
    const [key, inline] = item.slice(2).split("=", 2);
    if (inline !== undefined) {
      options[key] = inline;
    } else if (rest[index + 1] && !rest[index + 1].startsWith("--")) {
      options[key] = rest[index + 1];
      index += 1;
    } else {
      flags.add(key);
    }
  }
  return { flags, options };
}

export function apply(ctx) {
  try {
    installSkills(ctx.logger);
  } catch (error) {
    ctx.logger?.warn?.(`[dsh-desktop-kit] skill sync skipped: ${String(error)}`);
  }

  for (const [name, namespace] of parts) {
    const plugin = namespace.default ?? namespace;
    try {
      if (typeof ctx.plugin === "function") {
        ctx.plugin(plugin);
      } else if (typeof plugin.apply === "function") {
        plugin.apply(ctx);
      }
      runtimeState.mounted.push(name);
      ctx.logger?.debug?.(`[dsh-desktop-kit] mounted ${name}`);
    } catch (error) {
      runtimeState.mountErrors.push({ name, message: error instanceof Error ? error.message : String(error) });
      ctx.logger?.warn?.(`[dsh-desktop-kit] ${name} failed to mount: ${String(error)}`);
      console.error(`[dsh-desktop-kit] ${name} failed to mount`, error);
    }
  }

  /* Optional diagnostics command: useful after a DSH/package update. */
  try {
    ctx.inject(["commands"], (commandCtx) => {
      try {
        const dispose = commandCtx.commands.register({
          name: "kit",
          description: "DSH Desktop Kit: диагностика, план установки, замеры, синхронизация навыков",
          input: { hint: "status | doctor | plan | tune | roles | update | sync | conflicts | force (--json, --profile <имя>, --apply, --fix, --target <версия>)" },
          recordInput: false,
          handler: async ({ rawInput, agent }) => {
            const args = String(rawInput ?? "").trim().split(/\s+/u).filter(Boolean);
            const command = (args[0] ?? "status").toLowerCase();
            const { flags, options } = parseKitArgs(args.slice(1));
            const profile = options.profile || process.env.DSH_PROFILE || "desktop";
            const home = skillsHome();
            try {
              if (command === "doctor") {
                const env = detectEnvironment({ home, profile, repoPath: here });
                return { kind: env.ok ? "success" : "error", text: formatDoctor(env) };
              }
              if (command === "plan") {
                const env = detectEnvironment({ home, profile, repoPath: here });
                const plan = planActions(env);
                if (flags.has("json")) {
                  return {
                    kind: "success",
                    text: JSON.stringify(
                      {
                        plan,
                        environment: {
                          profile: env.profile,
                          kit: env.kit,
                          dsh: env.dsh,
                          node: env.node,
                          problems: env.problems,
                        },
                      },
                      null,
                      2,
                    ),
                  };
                }
                return { kind: plan.blocked ? "error" : "success", text: formatPlan(plan, env) };
              }
              if (command === "tune") {
                const report = collectTuneMetrics({ home, repoPath: here, profile });
                const reportFile = writeTuneReport(home, report);
                const applied = flags.has("apply") ? applyTune(home, report) : null;
                if (flags.has("json")) {
                  return { kind: "success", text: JSON.stringify({ report, reportFile, applied }, null, 2) };
                }
                return { kind: "success", text: `${formatTune(report, applied)}\nОтчёт: ${reportFile}` };
              }
              if (command === "roles") {
                const cwd = agent?.session?.header?.cwd ?? process.cwd();
                if (flags.has("fix")) {
                  const synced = syncProjectRoles({ cwd });
                  if (synced.updated.length === 0) return { kind: "success", text: `Роли уже актуальны (${synced.checked}).` };
                  return {
                    kind: "success",
                    text: `Обновлено ролей: ${synced.updated.length}\n${synced.updated.map((item) => `- ${item.role}: +${item.addedTools.join(", ") || "версия"} (бэкап ${item.backup})`).join("\n")}`,
                  };
                }
                const report = inspectProjectRoles({ cwd });
                if (report.checked === 0) return { kind: "success", text: `Роли проекта не найдены: ${path.join(cwd, ".dsh", "agents")}` };
                if (report.stale.length === 0) return { kind: "success", text: `Роли актуальны: ${report.checked}.` };
                return {
                  kind: "success",
                  text: `Устарело ролей: ${report.stale.length} из ${report.checked}\n${report.stale.map((item) => `- ${item.role}: v${item.version}, не хватает ${item.missingTools.join(", ")}`).join("\n")}\nИсправить: /kit roles --fix`,
                };
              }
              if (command === "update") {
                const updatePlan = planKitUpdate({ home, profile, repoPath: here, target: options.target || "latest" });
                if (flags.has("json")) return { kind: "success", text: JSON.stringify(updatePlan, null, 2) };
                return { kind: updatePlan.running ? "error" : "success", text: updatePlan.text };
              }
              if (command === "sync" || command === "force") {
                const force = command === "force";
                const result = installSkills(ctx.logger, { force });
                return {
                  kind: "success",
                  text: result
                    ? `${force ? "Принудительная синхронизация" : "Синхронизация"}: добавлено ${result.added.length}, обновлено ${result.updated.length}, конфликтов ${result.conflicts.length}.\n${kitStatusText()}`
                    : "Каталог навыков пакета не найден.",
                };
              }
              if (command === "conflicts") {
                const skills = runtimeState.skills;
                if (!skills || skills.conflicts.length === 0) return { kind: "success", text: "Конфликтов нет: все навыки принадлежат пакету." };
                const lines = skills.conflicts.map((name) => {
                  const conflict = skills.state?.conflicts?.[name];
                  return `- ${name}: ${conflict?.reason ?? "изменён пользователем"} — ваша версия сохранена`;
                });
                return { kind: "success", text: `Конфликты (${lines.length}):\n${lines.join("\n")}\nОбновить принудительно: /kit force (ваши версии уйдут в бэкап)"` };
              }
              return { kind: "success", text: kitStatusText() };
            } catch (error) {
              return { kind: "error", text: `DSH Desktop Kit: ${error instanceof Error ? error.message : String(error)}` };
            }
          },
        });
        ctx.effect(() => dispose, "dsh-desktop-kit: /kit command");
      } catch (error) {
        ctx.logger?.warn?.(`[dsh-desktop-kit] /kit command skipped: ${String(error)}`);
      }
    });
  } catch (error) {
    ctx.logger?.debug?.(`[dsh-desktop-kit] commands service unavailable: ${String(error)}`);
  }
}
