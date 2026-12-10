/**
 * Consequence classification and the in-memory approval runtime.
 *
 * DSH owns the approval card. This module does not create a second one: it
 * labels a decision (read/write/external/destructive/credential), records the
 * ask/deny that DSH actually received, and exposes a bounded snapshot for
 * `/guardrails action=runtime`. Command text is never stored; only a hash.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const DESTRUCTIVE = /\b(?:rm\s+-rf|rmdir\s+\/s|rd\s+\/s|del\s+\/[sfq]|git\s+(?:reset\s+--hard|clean\s+-[a-z]*f|push\s+(?:--force|-f)|checkout\s+--\s+\.)|drop\s+(?:table|database|schema)|truncate\s+table|delete\s+from|format\s+[a-z]:|shutdown|Stop-Computer|Remove-Item\b[^\n]*-Recurse|migrate:fresh|migrate:refresh|db:wipe|pg_dropcluster)\b/iu;
const EXTERNAL = /\b(?:git\s+push|npm\s+publish|pnpm\s+publish|gh\s+release|gh\s+pr\s+(?:create|merge)|ssh\b|scp\b|remote_ops|curl\b[^\n]*(?:-X\s*(?:POST|PUT|DELETE)|--data)|Invoke-WebRequest\b[^\n]*-Method\s*(?:Post|Put|Delete)|wget\b[^\n]*--post)/iu;
const COSTLY = /\b(?:npm\s+(?:install|i|add)|pnpm\s+(?:add|install)|yarn\s+add|pip\s+install|composer\s+(?:install|update|require)|winget\s+install|choco\s+install|docker\s+pull|git\s+clone)\b/iu;
const CREDENTIAL = /\b(?:\.ssh[\\/]|id_(?:rsa|ed25519|ecdsa)|\.aws[\\/]|\.npmrc|\.git-credentials|credentials\.json|\.env(?:\.|$)|secret|token|api[_-]?key)\b/iu;
const MUTATING_TOOLS = new Set(["write", "edit", "apply_patch", "patch", "delete", "move", "mkdir", "touch"]);
const SHELL_TOOLS = new Set(["bash", "pwsh", "powershell", "shell", "sh", "zsh", "cmd", "terminal"]);

export function commandOf(args) {
  if (typeof args === "string") return args;
  if (!args || typeof args !== "object") return "";
  for (const key of ["command", "cmd", "script"]) {
    if (typeof args[key] === "string" && args[key].trim().length > 0) return args[key];
  }
  return "";
}

/** SHA-256 prefix so the runtime can show a stable fingerprint without the command. */
export function fingerprint(value) {
  return crypto.createHash("sha256").update(String(value ?? "")).digest("hex").slice(0, 12);
}

/**
 * Label a tool call by consequence. The label is advisory for policy and
 * diagnostics; the authoritative allow/deny is still the DSH permission preset
 * plus `guardrails.json`.
 *
 * @param {{name?: string, arguments?: unknown}} exec
 * @param {string} [cwd]
 * @returns {{level:'read'|'write'|'external'|'destructive'|'credential', irreversible:boolean, external:boolean, costly:boolean, needsApproval:boolean, reason:string, fingerprint:string}}
 */
export function classifyConsequence(exec, cwd = "") {
  const tool = String(exec?.name ?? "");
  const args = exec?.arguments;
  const command = commandOf(args);
  const text = [tool, command, typeof args === "object" ? JSON.stringify(args) : String(args ?? "")].join("\n");
  let level = "read";
  let reason = "read-only";

  if (DESTRUCTIVE.test(text)) {
    level = "destructive";
    reason = "destructive or irreversible command";
  } else if (EXTERNAL.test(text)) {
    level = "external";
    reason = "external side effect";
  } else if (CREDENTIAL.test(text)) {
    level = "credential";
    reason = "credential or secret path";
  } else if (MUTATING_TOOLS.has(tool) || (SHELL_TOOLS.has(tool) && command.trim().length > 0 && COSTLY.test(command))) {
    level = "write";
    reason = "workspace mutation";
  }

  return {
    level,
    irreversible: level === "destructive",
    external: level === "external" || level === "destructive",
    costly: COSTLY.test(text),
    needsApproval: level === "destructive" || level === "external" || level === "credential",
    reason,
    fingerprint: fingerprint([tool, command].join("\n")),
  };
}

const MAX_DECISIONS = 80;

/**
 * Bounded runtime. No command text, no secrets. When `persistPath` is set the
 * snapshot survives a DSH restart, which makes `/guardrails runtime` useful for
 * "what did I approve an hour ago" instead of only the current process.
 */
export function createRuntimeState({ limit = MAX_DECISIONS, persistPath = "" } = {}) {
  const decisions = [];
  let asks = 0;
  let denies = 0;
  let loaded = false;
  if (persistPath) {
    try {
      const raw = JSON.parse(fs.readFileSync(persistPath, "utf8"));
      if (Array.isArray(raw?.decisions)) decisions.push(...raw.decisions.slice(-limit));
      asks = Number(raw?.asks) || 0;
      denies = Number(raw?.denies) || 0;
      loaded = true;
    } catch {
      /* no previous runtime */
    }
  }
  function persist() {
    if (!persistPath) return;
    try {
      fs.mkdirSync(path.dirname(persistPath), { recursive: true, mode: 0o700 });
      const temporary = `${persistPath}.${process.pid}.tmp`;
      fs.writeFileSync(temporary, `${JSON.stringify({ updatedAt: new Date().toISOString(), asks, denies, decisions }, null, 2)}\n`, { mode: 0o600 });
      fs.renameSync(temporary, persistPath);
    } catch {
      /* diagnostics are best effort */
    }
  }
  return {
    record(exec, decision, { mode, rule } = {}) {
      if (!decision || (decision.kind !== "ask" && decision.kind !== "deny")) return;
      const consequence = classifyConsequence(exec, exec?.agent?.session?.header?.cwd ?? "");
      const item = {
        at: new Date().toISOString(),
        tool: String(exec?.name ?? ""),
        kind: decision.kind,
        level: consequence.level,
        irreversible: consequence.irreversible,
        external: consequence.external,
        needsApproval: consequence.needsApproval,
        fingerprint: consequence.fingerprint,
        mode: typeof mode === "string" ? mode : (mode?.name ?? ""),
        rule: String(rule ?? ""),
        reason: String(decision.reason ?? "").slice(0, 240),
      };
      decisions.push(item);
      if (decisions.length > limit) decisions.splice(0, decisions.length - limit);
      if (decision.kind === "ask") asks += 1;
      else denies += 1;
      persist();
      return item;
    },
    snapshot() {
      return {
        ok: true,
        persisted: Boolean(persistPath),
        loaded,
        count: decisions.length,
        asks,
        denies,
        last: decisions[decisions.length - 1] ?? null,
        decisions: decisions.slice(-20),
      };
    },
    reset() {
      decisions.length = 0;
      asks = 0;
      denies = 0;
      persist();
    },
  };
}
