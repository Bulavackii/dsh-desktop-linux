/**
 * Real Host hooks for the guardrails plugin.
 *
 * Two extension points are used, both verified against the live DSH Event
 * contracts (see README "Event contracts"):
 *
 *  - `tools/pre-execute` is a waterfall `(exec, next) => PreToolDecision`.
 *    Returning `next()` delegates; a `deny`/`ask` decision short-circuits.
 *    The plugin uses it for shell commands (bash/pwsh, …) and as defence in
 *    depth for file-mutating tool arguments (write/edit/apply_patch).
 *
 *  - `fs/write-intent`, `fs/edit-intent`, `fs/delete-intent` are single-slot
 *    waterfalls `(target, actor, next) => guard | undefined`. Their contract
 *    has no deny decision: `undefined`/`next()` allows and an intent owns the
 *    mutation. A refusal is therefore a thrown `Error` — the same mechanism the
 *    shipped `dsh-fs-observation-policy` uses (`FS_NOT_OBSERVED`). The plugin
 *    only throws for a path matched by the policy and delegates otherwise, so
 *    normal editing keeps working (documented conservative-allow fallback).
 *
 * Node built-ins only. Logs never include command text, target paths or secret
 * values: they carry the rule id and the tool/event name only.
 */
import { evaluateCommand, loadPolicy, matchProtectedPath } from "./policy.js";
import { modeDecision, resolveMode } from "./modes.js";

/** Tool names whose command text is checked by the shell-command rules. */
export const SHELL_TOOL_NAMES = new Set(["bash", "pwsh", "powershell", "shell", "sh", "zsh", "cmd", "terminal"]);

/** File-mutating tool names whose path arguments are checked as defence in depth. */
export const PROTECTED_PATH_TOOLS = new Set(["write", "edit", "apply_patch", "patch"]);

const MAX_PATHS_PER_CALL = 200;

function errorMessage(error) {
  return error instanceof Error ? error.message : String(error);
}

/** Fresh hook registration state, reported by the `status` action. */
export function createHookState() {
  return {
    toolsPreExecute: false,
    fsWriteIntent: false,
    fsEditIntent: false,
    fsDeleteIntent: false,
    errors: [],
  };
}

/**
 * Extract the command text from shell-tool arguments. Both the shipped bash and
 * pwsh tools use the `command` field; `cmd`/`script` are accepted for other
 * shell providers.
 *
 * @param {unknown} args - parsed tool arguments.
 * @returns {string} command text, or an empty string.
 */
export function extractShellCommand(args) {
  if (typeof args === "string") return args;
  if (args === null || typeof args !== "object") return "";
  for (const key of ["command", "cmd", "script"]) {
    const value = args[key];
    if (typeof value === "string" && value.trim().length > 0) return value;
  }
  return "";
}

/**
 * Extract the paths a file-mutating tool plans to touch. For `apply_patch` the
 * Codex-style patch headers are read; the mutation itself is still enforced by
 * the authoritative `fs/*-intent` hooks.
 *
 * @param {string} toolName - tool name from `tools/pre-execute`.
 * @param {unknown} args - parsed tool arguments.
 * @returns {string[]} unique requested paths, bounded per call.
 */
export function requestedWritePaths(toolName, args) {
  const paths = [];
  if (args === null || typeof args !== "object") return paths;
  if (toolName === "write" || toolName === "edit") {
    for (const key of ["file_path", "path"]) {
      const value = args[key];
      if (typeof value === "string" && value.trim().length > 0) paths.push(value.trim());
    }
  } else if (PROTECTED_PATH_TOOLS.has(toolName)) {
    const patchText = typeof args.input === "string" ? args.input : typeof args.patch === "string" ? args.patch : "";
    for (const line of patchText.split(/\r?\n/u)) {
      if (paths.length >= MAX_PATHS_PER_CALL) break;
      const match = /^\*\*\*\s+(?:Add File|Update File|Delete File|Move to):\s*(.+)$/u.exec(line);
      if (match !== null) paths.push(match[1].trim());
    }
  }
  return [...new Set(paths)];
}

function policyHint() {
  return "(bypass: DSH_GUARDRAILS=off, or edit ~/.dsh/guardrails.json)";
}

function denyDecision(reason, ruleId) {
  return {
    kind: "deny",
    reason,
    info: {
      name: "GuardrailsDenied",
      code: "GUARDRAILS_DENIED",
      ...(typeof ruleId === "string" ? { reason: ruleId } : {}),
    },
  };
}

function askDecision(reason, ruleId) {
  return {
    kind: "ask",
    reason,
    displayReason: {
      en: reason,
      ru: `Guardrails: команда требует подтверждения (правило ${ruleId}).`,
    },
  };
}

/**
 * Build the decision functions used by the event hooks. Pure state is read from
 * `env` and from the policy file; the returned object is safe to share between
 * listeners.
 *
 * @param {{env?: object, policyFile?: string, logger?: object}} [options] - environment, optional policy path override and logger.
 * @returns {{load: () => object, preExecute: Function, fsIntent: Function}} guard.
 */
export function createGuard(options = {}) {
  const env = options.env ?? process.env;
  const policyFile = options.policyFile;
  const logger = options.logger;
  const runtime = options.runtime;
  const load = () => loadPolicy({ env, ...(policyFile === undefined ? {} : { filePath: policyFile }) });
  function record(exec, decision, mode, rule) {
    try {
      runtime?.record?.(exec, decision, { mode, rule });
    } catch {
      /* runtime diagnostics must never break a decision */
    }
  }
  async function allowPreTool(next) {
    return typeof next === "function" ? next() : { kind: "allow" };
  }

  async function preExecute(exec, next) {
    let loaded;
    try {
      loaded = load();
    } catch (error) {
      logger?.warn?.(`[guardrails] policy load failed; allowing call: ${errorMessage(error)}`);
      return allowPreTool(next);
    }
    if (!loaded.enabled || loaded.policy.hooks.toolsPreExecute === false) return allowPreTool(next);
    try {
      const toolName = typeof exec?.name === "string" ? exec.name : "";
      if (SHELL_TOOL_NAMES.has(toolName)) {
        const command = extractShellCommand(exec?.arguments);
        if (command.length > 0) {
          const verdict = evaluateCommand(command, { policy: loaded.policy });
          if (verdict.action === "deny" || verdict.action === "ask") {
            const ruleId = verdict.primary?.id ?? "policy";
            logger?.debug?.(`[guardrails] pre-execute ${verdict.action} tool=${toolName} rule=${ruleId}`);
            if (verdict.action === "deny") {
              const decision = denyDecision(
                `guardrails: command denied by rule "${ruleId}" (${verdict.primary?.description ?? "policy"}). ${policyHint()}`,
                ruleId,
              );
              record(exec, decision, "rule", ruleId);
              return decision;
            }
            const decision = askDecision(
              `guardrails: command requires confirmation by rule "${ruleId}" (${verdict.primary?.description ?? "policy"})`,
              ruleId,
            );
            record(exec, decision, "rule", ruleId);
            return decision;
          }
        }
      }
      if (PROTECTED_PATH_TOOLS.has(toolName)) {
        for (const requestedPath of requestedWritePaths(toolName, exec?.arguments)) {
          const hit = matchProtectedPath(requestedPath, { policy: loaded.policy, env });
          if (hit === undefined) continue;
          logger?.debug?.(`[guardrails] pre-execute deny tool=${toolName} rule=${hit.id}`);
          const decision = denyDecision(
            `guardrails: modifying a protected path is not allowed: ${requestedPath} (rule: ${hit.id}). ${policyHint()}`,
            hit.id,
          );
          record(exec, decision, "protected-path", hit.id);
          return decision;
        }
      }
      const mode = typeof options.modeFor === "function" ? options.modeFor(exec?.agent) : undefined;
      const modeHit = modeDecision(mode, exec, exec?.agent?.session?.header?.cwd ?? process.cwd());
      if (modeHit) {
        logger?.debug?.(`[guardrails] pre-execute mode=${mode?.name ?? "?"} action=${modeHit.kind} tool=${toolName}`);
        const decision = modeHit.kind === "ask"
          ? askDecision(modeHit.reason, "permission-mode")
          : denyDecision(modeHit.reason, "permission-mode");
        record(exec, decision, mode, "permission-mode");
        return decision;
      }
      return allowPreTool(next);
    } catch (error) {
      // Conservative allow: a guard failure must never break a normal call.
      logger?.warn?.(`[guardrails] pre-execute check skipped: ${errorMessage(error)}`);
      return allowPreTool(next);
    }
  }

  async function allowIntent(next) {
    return typeof next === "function" ? next() : undefined;
  }

  async function fsIntent(kind, target, next) {
    let loaded;
    try {
      loaded = load();
    } catch (error) {
      logger?.warn?.(`[guardrails] policy load failed; allowing fs/${kind}: ${errorMessage(error)}`);
      return allowIntent(next);
    }
    if (!loaded.enabled || loaded.policy.hooks.fsIntents === false) return allowIntent(next);
    try {
      const displayPath = typeof target?.displayPath === "string" ? target.displayPath : "";
      if (displayPath.length === 0) return allowIntent(next);
      const hit = matchProtectedPath(displayPath, { policy: loaded.policy, env });
      if (hit === undefined) return allowIntent(next);
      logger?.debug?.(`[guardrails] fs/${kind} protected rule=${hit.id}`);
      const error = new Error(
        `guardrails: ${kind} of a protected path is not allowed (rule: ${hit.id}). ${policyHint()}`,
      );
      error.name = "GuardrailsProtectedPathError";
      error.code = "GUARDRAILS_PROTECTED_PATH";
      error.ruleId = hit.id;
      throw error;
    } catch (error) {
      if (error?.code === "GUARDRAILS_PROTECTED_PATH") throw error;
      logger?.warn?.(`[guardrails] fs/${kind} check skipped: ${errorMessage(error)}`);
      return allowIntent(next);
    }
  }

  return { load, preExecute, fsIntent };
}

/**
 * Register all four Host listeners on a Cordis context. Registration failures
 * are recorded in `state.errors` instead of taking the plugin down; the
 * `status` action reports what is actually installed.
 *
 * @param {object} ctx - Cordis context with `on()`.
 * @param {ReturnType<typeof createGuard>} guard - guard from `createGuard`.
 * @param {ReturnType<typeof createHookState>} state - mutable registration state.
 * @returns {ReturnType<typeof createHookState>} the same state.
 */
export function registerHooks(ctx, guard, state) {
  const on = (event, handler) => {
    try {
      ctx.on(event, handler);
      return true;
    } catch (error) {
      state.errors.push({ event, message: errorMessage(error) });
      try {
        ctx.logger?.warn?.(`[guardrails] hook ${event} was not registered: ${errorMessage(error)}`);
      } catch {
        /* logging must never break activation */
      }
      return false;
    }
  };
  state.toolsPreExecute = on("tools/pre-execute", (exec, next) => guard.preExecute(exec, next));
  state.fsWriteIntent = on("fs/write-intent", (target, actor, next) => guard.fsIntent("write", target, next));
  state.fsEditIntent = on("fs/edit-intent", (target, actor, next) => guard.fsIntent("edit", target, next));
  state.fsDeleteIntent = on("fs/delete-intent", (target, actor, next) => guard.fsIntent("delete", target, next));
  return state;
}
