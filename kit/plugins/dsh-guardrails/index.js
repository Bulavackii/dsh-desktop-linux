/**
 * dsh-guardrails — Host half.
 *
 * Three capabilities, all local and read-only except for the mutations it
 * refuses:
 *
 *  - `guardrails` tool: `status` (effective rules, protected paths, hook
 *    state), `check` (bounded worktree scan for secrets, .env files,
 *    protected paths, oversized files, dangerous script commands and
 *    `git diff --check`) and `policy` (effective JSON policy).
 *  - `tools/pre-execute` hook: deny/ask dangerous shell commands and protect
 *    file-mutating tool arguments before dispatch.
 *  - `fs/write-intent`, `fs/edit-intent`, `fs/delete-intent` hooks: refuse
 *    writes, edits and deletions of protected paths at the filesystem seam.
 *
 * No network, no LLM, Node built-ins only. The documented bypass is the
 * `DSH_GUARDRAILS=off` environment variable or the user policy file
 * `<DSH_HOME>/guardrails.json`.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { createGuard, createHookState, registerHooks } from "./lib/hooks.js";
import { registerPermissionsApi } from "./lib/api.js";
import { resolveMode } from "./lib/modes.js";
import {
  DEFAULT_COMMAND_RULES,
  DEFAULT_PROTECTED_PATHS,
  KILL_SWITCH_ENV,
  credentialsPath,
  evaluateCommand,
  loadPolicy,
  matchProtectedPath,
  policyPath,
} from "./lib/policy.js";
import { scanProject } from "./lib/scan.js";
import { createRuntimeState } from "./lib/runtime.js";

/** Tool and hook plugin depends on the tool registry only. */
export const inject = ["tools"];

const PLUGIN_NAME = "dsh-guardrails";
const PLUGIN_VERSION = "1.0.0";
const ACTIONS = ["status", "check", "policy", "runtime", "explain"];
const DEFAULT_ACTION = "status";
const TEXT_LIMIT = 24_000;

const DEFAULT_RULE_IDS = new Set(DEFAULT_COMMAND_RULES.map((rule) => rule.id));
const DEFAULT_PROTECTED_IDS = new Set(DEFAULT_PROTECTED_PATHS.map((entry) => entry.id));

function messageOf(error) {
  return error instanceof Error ? error.message : String(error);
}

function truncate(text, maximum = TEXT_LIMIT) {
  const value = String(text ?? "");
  return value.length <= maximum ? value : `${value.slice(0, Math.max(0, maximum - 1))}…`;
}

function rootOf(args, exec) {
  const explicit = typeof args?.root === "string" ? args.root.trim() : "";
  const sessionCwd = exec?.agent?.session?.header?.cwd;
  return path.resolve(explicit.length > 0 ? explicit : typeof sessionCwd === "string" && sessionCwd.length > 0 ? sessionCwd : process.cwd());
}

function finiteOverride(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : undefined;
}

/* ------------------------------------------------------------------ */
/* status                                                              */
/* ------------------------------------------------------------------ */

function statusValue(loaded, hookState) {
  const ruleList = loaded.policy.rules.map((rule) => ({
    id: rule.id,
    severity: rule.severity,
    enabled: rule.enabled !== false,
    description: rule.description,
    source: DEFAULT_RULE_IDS.has(rule.id) ? "default" : "policy",
  }));
  const enabledRules = ruleList.filter((rule) => rule.enabled);
  const protectedList = loaded.policy.protectedPaths.map((entry) => ({
    id: entry.id,
    enabled: entry.enabled !== false,
    match: entry.match,
    pattern: entry.pattern,
    description: entry.description,
    source: DEFAULT_PROTECTED_IDS.has(entry.id) ? "default" : "policy",
  }));
  const enabledProtected = protectedList.filter((entry) => entry.enabled);
  const hooks = {
    toolsPreExecute: hookState.toolsPreExecute,
    fsWriteIntent: hookState.fsWriteIntent,
    fsEditIntent: hookState.fsEditIntent,
    fsDeleteIntent: hookState.fsDeleteIntent,
    allRegistered:
      hookState.toolsPreExecute && hookState.fsWriteIntent && hookState.fsEditIntent && hookState.fsDeleteIntent,
    configured: { ...loaded.policy.hooks },
    errors: hookState.errors,
  };
  const value = {
    ok: true,
    enabled: loaded.enabled,
    plugin: { name: PLUGIN_NAME, version: PLUGIN_VERSION },
    killSwitch: {
      active: loaded.killSwitch,
      variable: KILL_SWITCH_ENV,
      acceptedValues: ["off", "0", "false", "disabled"],
    },
    policy: {
      path: loaded.path,
      exists: loaded.exists,
      loadedFromFile: loaded.loadedFromFile,
      version: loaded.policy.version,
      error: loaded.error,
      warnings: loaded.warnings,
      askBehavior: loaded.policy.askBehavior,
    },
    hooks,
    rules: {
      total: ruleList.length,
      enabled: enabledRules.length,
      list: enabledRules,
      disabled: ruleList.filter((rule) => !rule.enabled).map((rule) => rule.id),
    },
    protectedPaths: {
      total: protectedList.length,
      enabled: enabledProtected.length,
      list: enabledProtected,
      disabled: protectedList.filter((entry) => !entry.enabled).map((entry) => entry.id),
    },
    credentialsPath: credentialsPath(process.env),
    limits: loaded.policy.limits,
    bypass: [
      `${KILL_SWITCH_ENV}=off (process environment)`,
      "policy.enabled=false or policy.hooks.{toolsPreExecute,fsIntents}=false",
      "a rule or protected path entry with enabled=false",
    ],
    text: "",
  };
  value.text = renderStatus(value);
  return value;
}

function renderStatus(value) {
  const lines = [];
  const policyState = value.policy.loadedFromFile
    ? `loaded from ${value.policy.path}`
    : value.policy.exists
      ? `${value.policy.path} is invalid, defaults in force`
      : `defaults (no ${value.policy.path})`;
  lines.push(`${PLUGIN_NAME} ${PLUGIN_VERSION} — ${value.enabled ? "ENABLED" : "DISABLED"} (${policyState})`);
  if (value.policy.error) lines.push(`Policy error: ${value.policy.error}`);
  for (const warning of value.policy.warnings.slice(0, 10)) lines.push(`Policy warning: ${truncate(warning, 300)}`);
  lines.push(
    `Kill switch: ${value.killSwitch.variable}=off disables every hook (currently ${value.killSwitch.active ? "ACTIVE" : "inactive"})`,
  );
  lines.push(
    `Hooks: tools/pre-execute=${value.hooks.toolsPreExecute ? "on" : "off"} · fs/write-intent=${value.hooks.fsWriteIntent ? "on" : "off"} · fs/edit-intent=${value.hooks.fsEditIntent ? "on" : "off"} · fs/delete-intent=${value.hooks.fsDeleteIntent ? "on" : "off"}`,
  );
  if (value.hooks.errors.length > 0) {
    for (const error of value.hooks.errors.slice(0, 5)) lines.push(`Hook error: ${error.event}: ${truncate(error.message, 200)}`);
  }
  const denyCount = value.rules.list.filter((rule) => rule.severity === "deny").length;
  const askCount = value.rules.list.filter((rule) => rule.severity === "ask").length;
  lines.push(`Command rules: ${value.rules.enabled}/${value.rules.total} enabled (deny ${denyCount}, ask ${askCount})`);
  for (const rule of value.rules.list) lines.push(`- ${rule.severity.toUpperCase().padEnd(4)} ${rule.id} — ${truncate(rule.description, 160)}`);
  if (value.rules.disabled.length > 0) lines.push(`Disabled rules: ${value.rules.disabled.join(", ")}`);
  lines.push(`Protected paths: ${value.protectedPaths.enabled}/${value.protectedPaths.total} enabled`);
  for (const entry of value.protectedPaths.list) {
    lines.push(`- ${entry.id} (${entry.match} /${truncate(entry.pattern, 120)}/) — ${truncate(entry.description, 120)}`);
  }
  if (value.protectedPaths.disabled.length > 0) {
    lines.push(`Disabled protected paths: ${value.protectedPaths.disabled.join(", ")}`);
  }
  lines.push(`DSH credentials file: ${value.credentialsPath}`);
  lines.push(
    `Limits: maxFiles=${value.limits.maxFiles}, maxFileSizeBytes=${value.limits.maxFileSizeBytes}, maxTotalBytes=${value.limits.maxTotalBytes}, maxFindings=${value.limits.maxFindings}, maxDepth=${value.limits.maxDepth}`,
  );
  lines.push("Bypass: DSH_GUARDRAILS=off · policy.enabled=false · policy hooks off · individual rule disabled");
  return lines.join("\n");
}

/* ------------------------------------------------------------------ */
/* policy                                                              */
/* ------------------------------------------------------------------ */

function policyValue(loaded) {
  const value = {
    ok: true,
    path: loaded.path,
    exists: loaded.exists,
    loadedFromFile: loaded.loadedFromFile,
    error: loaded.error,
    warnings: loaded.warnings,
    killSwitch: loaded.killSwitch,
    enabled: loaded.enabled,
    policy: loaded.policy,
    text: "",
  };
  value.text = truncate(JSON.stringify({
    path: value.path,
    loadedFromFile: value.loadedFromFile,
    error: value.error,
    warnings: value.warnings,
    killSwitch: value.killSwitch,
    enabled: value.enabled,
    policy: value.policy,
  }, null, 2));
  return value;
}

/* ------------------------------------------------------------------ */
/* check                                                               */
/* ------------------------------------------------------------------ */

async function checkValue(loaded, args, exec, logger) {
  const root = rootOf(args, exec);
  if (!loaded.enabled) {
    return {
      ok: true,
      enabled: false,
      root,
      skipped: true,
      reason: loaded.killSwitch
        ? `kill switch ${KILL_SWITCH_ENV} is active`
        : `guardrails policy is disabled (${loaded.path})`,
      findings: [],
      text: "Guardrails are disabled; nothing was scanned. Re-enable by unsetting DSH_GUARDRAILS or setting policy.enabled=true.",
    };
  }
  let rootStat;
  try {
    rootStat = fs.statSync(root);
  } catch {
    return { ok: false, enabled: true, root, error: `root does not exist: ${root}`, findings: [], text: `guardrails check: root does not exist: ${root}` };
  }
  if (!rootStat.isDirectory()) {
    return { ok: false, enabled: true, root, error: `root is not a directory: ${root}`, findings: [], text: `guardrails check: not a directory: ${root}` };
  }
  const overrides = {};
  const maxFiles = finiteOverride(args?.maxFiles);
  if (maxFiles !== undefined) overrides.maxFiles = maxFiles;
  const maxFileSizeBytes = finiteOverride(args?.maxFileSizeBytes);
  if (maxFileSizeBytes !== undefined) overrides.maxFileSizeBytes = maxFileSizeBytes;
  const maxFindings = finiteOverride(args?.maxFindings);
  if (maxFindings !== undefined) overrides.maxFindings = maxFindings;
  const report = await scanProject({ root, policy: loaded.policy, env: process.env, signal: exec?.signal, overrides, logger });
  const value = {
    enabled: true,
    policy: {
      path: loaded.path,
      loadedFromFile: loaded.loadedFromFile,
      error: loaded.error,
      warnings: loaded.warnings,
    },
    ...report,
    text: "",
  };
  value.text = renderScanReport(value);
  return value;
}

function severityCounts(findings) {
  const counts = { critical: 0, high: 0, medium: 0, low: 0 };
  for (const finding of findings) {
    if (Object.hasOwn(counts, finding.severity)) counts[finding.severity] += 1;
  }
  return counts;
}

function renderScanReport(value) {
  if (value.ok === false) return `guardrails check: ${value.error ?? "scan failed"}`;
  const stats = value.stats;
  const lines = [];
  lines.push(`Guardrails scan (read-only, no network): ${value.root}`);
  lines.push(
    `Files: scanned ${stats.filesScanned}, considered ${stats.filesConsidered}, bytes ${stats.bytesRead}, directories ${stats.directoriesVisited}`,
  );
  lines.push(
    `Skipped: binary ${stats.skipped.binary}, oversized ${stats.skipped.oversized}, symlinks ${stats.skipped.symlinks}, depth-limit ${stats.skipped.depthLimit}, unreadable ${stats.skipped.unreadable}`,
  );
  const limitsHit = Object.entries(stats.limitsHit).filter(([, hit]) => hit === true).map(([key]) => key);
  if (limitsHit.length > 0) lines.push(`Limits hit: ${limitsHit.join(", ")} (results are partial)`);
  const findings = value.findings ?? [];
  if (findings.length === 0) {
    lines.push("Findings: none");
  } else {
    const counts = severityCounts(findings);
    lines.push(
      `Findings: ${findings.length}${value.findingsTruncated ? " (truncated)" : ""} — critical ${counts.critical}, high ${counts.high}, medium ${counts.medium}, low ${counts.low}`,
    );
    for (const finding of findings.slice(0, 40)) {
      const location = finding.line !== undefined ? `${finding.path}:${finding.line}` : String(finding.path ?? "?");
      const masked = typeof finding.masked === "string" ? ` [masked: ${finding.masked}]` : "";
      lines.push(`- ${String(finding.severity).toUpperCase()} ${finding.kind}/${finding.rule} — ${location} — ${truncate(finding.message, 200)}${masked}`);
    }
    if (findings.length > 40) lines.push(`… ${findings.length - 40} more finding(s) are in the JSON value`);
  }
  if (value.gitDiffCheck != null) {
    lines.push(
      `git diff --check: ${value.gitDiffCheck.available ? value.gitDiffCheck.message : `unavailable (${value.gitDiffCheck.message})`}`,
    );
  }
  if (value.aborted) lines.push("Scan aborted by cancellation; partial results only.");
  lines.push("Scanned files are never executed; secret values are redacted in this result.");
  return lines.join("\n");
}

/* ------------------------------------------------------------------ */
/* runtime                                                             */
/* ------------------------------------------------------------------ */

function runtimeValue(runtime, mode) {
  const snapshot = runtime.snapshot();
  const lines = [
    "Guardrails runtime (in-memory, no command text):",
    `permission: ${mode ? `${mode.name} (sandbox=${mode.sandbox}, approval=${mode.approval ?? "default"})` : "unknown (no DSH permission preset)"}`,
    `decisions: ${snapshot.count} · ask ${snapshot.asks} · deny ${snapshot.denies}`,
  ];
  if (!snapshot.last) {
    lines.push("Последних ask/deny нет: за этот процесс не было решений.");
  } else {
    for (const item of snapshot.decisions) {
      lines.push(
        `- ${item.at} ${item.kind.toUpperCase()} ${item.tool} · level=${item.level}${item.irreversible ? " · irreversible" : ""}${item.external ? " · external" : ""} · mode=${item.mode || "?"} · rule=${item.rule || "?"} · fp=${item.fingerprint}`,
      );
    }
  }
  lines.push("DSH владеет approval-карточкой; runtime только фиксирует ask/deny для диагностики.");
  return { ok: true, enabled: true, ...snapshot, text: lines.join("\n") };
}

/* ------------------------------------------------------------------ */
/* explain                                                             */
/* ------------------------------------------------------------------ */

export function explainValue(loaded, args = {}) {
  const command = typeof args.command === "string" ? args.command.trim() : "";
  const target = typeof args.path === "string" ? args.path.trim() : "";
  if (!command && !target) {
    return { ok: false, error: "command or path is required", text: "guardrails explain: укажите command и/или path." };
  }
  const lines = ["Guardrails explain:"];
  let verdict;
  if (command) {
    verdict = evaluateCommand(command, { policy: loaded.policy });
    lines.push(`command: ${verdict.action}`);
    for (const hit of verdict.hits) lines.push(`- ${hit.severity} ${hit.id}: ${hit.description}`);
    if (verdict.hits.length === 0) lines.push("- ни одно правило не сработало (allow)");
  }
  let protectedHit;
  if (target) {
    protectedHit = matchProtectedPath(target, { policy: loaded.policy });
    lines.push(`path: ${protectedHit ? protectedHit.id : "not protected"}`);
    if (protectedHit) lines.push(`- ${protectedHit.id}: ${protectedHit.description}`);
  }
  lines.push("Безопасный обход: не отключайте всё (DSH_GUARDRAILS=off), а сузьте правило в ~/.dsh/guardrails.json.");
  return { ok: true, command, path: target, verdict, protectedHit, text: lines.join("\n") };
}

/* ------------------------------------------------------------------ */
/* Plugin entry                                                        */
/* ------------------------------------------------------------------ */

export function apply(ctx) {
  const env = process.env;
  const logger = ctx?.logger;
  const hookState = createHookState();
  const runtimeFile = path.join(env.DSH_HOME || path.join(os.homedir(), ".dsh"), "agent-extensions", "runtime.json");
  const runtime = createRuntimeState({ persistPath: runtimeFile });
  const guard = createGuard({ env, logger, runtime, modeFor: (agent) => resolveMode(ctx, agent) });
  try {
    registerHooks(ctx, guard, hookState);
  } catch (error) {
    hookState.errors.push({ event: "registration", message: messageOf(error) });
    logger?.warn?.(`[guardrails] hook registration failed: ${messageOf(error)}`);
  }

  const tool = {
    name: "guardrails",
    description:
      "Read-only guardrails control and security scan. `status` shows effective command rules, protected paths, hook registration and the DSH_GUARDRAILS kill switch. `check` scans a project or worktree with strict limits (no network) for secrets, .env files, protected paths, oversized files, dangerous commands in shell scripts and `git diff --check`; token values are redacted. `policy` prints the effective JSON policy. `runtime` shows the current permission preset and recent ask/deny decisions (consequence level, fingerprint; command text is never stored). Scanning never executes files and never writes.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        action: {
          type: "string",
          enum: ACTIONS,
          description: "status (rules, protected paths, hooks) | check (bounded read-only scan) | policy (effective JSON policy) | runtime (permission preset + recent ask/deny) | explain (why a command/path is allowed, asked or denied).",
        },
        command: {
          type: "string",
          description: "explain: shell command text to evaluate against the policy.",
        },
        path: {
          type: "string",
          description: "explain: filesystem path to check against protected paths.",
        },
        root: {
          type: "string",
          description: "Absolute project/worktree root for check; defaults to the current Session cwd.",
        },
        maxFiles: {
          type: "integer",
          description: "Override the check file cap (1..5000, default from policy 800).",
        },
        maxFileSizeBytes: {
          type: "integer",
          description: "Override the per-file byte cap for check (256..16777216, default 262144). Larger files are reported, not read.",
        },
        maxFindings: {
          type: "integer",
          description: "Override the findings cap for check (1..2000, default 200).",
        },
      },
      required: ["action"],
    },
    timeoutMs: 30_000,
    output: {
      schema: { type: "object", additionalProperties: true },
      render(_args, value) {
        const text = typeof value?.text === "string" ? value.text : JSON.stringify(value);
        return [{ type: "text", text: truncate(text) }];
      },
    },
    async execute(args, exec) {
      try {
        const action = typeof args?.action === "string" ? args.action : DEFAULT_ACTION;
        const loaded = loadPolicy({ env });
        if (action === "policy") return policyValue(loaded);
        if (action === "status") return statusValue(loaded, hookState);
        if (action === "runtime") return runtimeValue(runtime, resolveMode(ctx, exec?.agent));
        if (action === "check") return await checkValue(loaded, args, exec, logger);
        if (action === "explain") return explainValue(loaded, args);
        return {
          ok: false,
          enabled: loaded.enabled,
          error: `unknown action: ${action}`,
          text: `guardrails: unknown action "${action}". Available actions: ${ACTIONS.join(", ")}.`,
        };
      } catch (error) {
        return {
          ok: false,
          error: messageOf(error),
          text: `guardrails: ${messageOf(error)}`,
        };
      }
    },
  };

  ctx.tools.register(tool);
  try {
    ctx.inject(["connection"], (child) => registerPermissionsApi(child));
  } catch (error) {
    logger?.warn?.(`[guardrails] permissions UI skipped: ${messageOf(error)}`);
  }
  logger?.info?.(`[guardrails] tool ready (policy: ${policyPath(env)})`);
}
