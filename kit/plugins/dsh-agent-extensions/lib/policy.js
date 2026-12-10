/**
 * Enforcement for project subagents.
 *
 * DSH's subagents service starts a child before a parent can attach a policy,
 * so `project_agent` reserves the child id, records the policy, and only then
 * starts the child. The global pre-execute hook denies calls made by that child
 * when its tool allowlist or permission level forbids them.
 */
const MUTATING_TOOLS = new Set(["write", "edit", "apply_patch", "patch", "delete", "move", "mkdir", "touch"]);
const SHELL_TOOLS = new Set(["bash", "pwsh", "powershell", "shell", "sh", "zsh", "cmd", "terminal"]);
const MUTATING_SHELL = /(?:^|[;&|]\s*|\s)(?:rm|rmdir|mv|cp|mkdir|touch|truncate|tee|dd|chmod|chown|Set-Content|Add-Content|Out-File|New-Item|Remove-Item|Move-Item|Copy-Item|git\s+(?:commit|push|reset|checkout|clean|merge|rebase)|npm\s+(?:install|uninstall|update)|pnpm\s+(?:add|remove|install)|composer\s+(?:install|update)|php\s+artisan\s+(?:migrate|db:)|dropdb|createdb|psql\b[^\n]*(?:insert|update|delete|drop|truncate|alter))/iu;

const policies = new Map();

export function parseAllowedTools(value) {
  if (typeof value !== "string") return new Set();
  return new Set(value.split(/[,\s]+/u).map((name) => name.trim()).filter(Boolean));
}

export function setChildPolicy(childId, definition) {
  if (!childId) return;
  policies.set(String(childId), {
    name: definition?.name ?? "project-agent",
    allowed: parseAllowedTools(definition?.tools),
    disallowed: parseAllowedTools(definition?.disallowedTools ?? definition?.disallowed_tools),
    maxTurns: Number(definition?.maxTurns ?? definition?.max_turns ?? 0) || 0,
    permission: definition?.permission === "read-only" || definition?.permission === "workspace-write"
      ? definition.permission
      : "full",
  });
}

export function clearChildPolicy(childId) {
  if (childId) policies.delete(String(childId));
}

export function checkChildTool(exec) {
  const id = String(exec?.agent?.id ?? "");
  const policy = policies.get(id);
  if (!policy) return null;
  const tool = String(exec?.name ?? "");
  if (policy.permission === "read-only") {
    if (MUTATING_TOOLS.has(tool)) {
      return { kind: "deny", reason: `subagent ${policy.name}: permission read-only запрещает ${tool}` };
    }
    if (SHELL_TOOLS.has(tool)) {
      const command = exec?.arguments && typeof exec.arguments === "object" ? exec.arguments.command : "";
      if (typeof command === "string" && MUTATING_SHELL.test(command)) {
        return { kind: "deny", reason: `subagent ${policy.name}: permission read-only запрещает изменяющую shell-команду` };
      }
    }
  }
  if (policy.allowed.size > 0 && !policy.allowed.has(tool)) {
    return { kind: "deny", reason: `subagent ${policy.name}: tool ${tool} не входит в allowlist` };
  }
  if (policy.disallowed.size > 0 && policy.disallowed.has(tool)) {
    return { kind: "deny", reason: `subagent ${policy.name}: tool ${tool} запрещён disallowed_tools` };
  }
  return null;
}

export function registerChildPolicyHook(ctx) {
  const disposers = [];
  const on = (event, handler) => {
    try {
      const dispose = ctx.on(event, handler);
      if (typeof dispose === "function") disposers.push(dispose);
    } catch (error) {
      ctx.logger?.warn?.(`[agent-extensions] policy hook ${event} skipped: ${error instanceof Error ? error.message : String(error)}`);
    }
  };
  on("tools/pre-execute", (exec, next) => {
    const hit = checkChildTool(exec);
    if (hit) return { kind: "deny", reason: hit.reason };
    return typeof next === "function" ? next() : { kind: "allow" };
  });
  on("agent/disposed", (payload) => clearChildPolicy(payload?.agent?.id));
  return {
    dispose() {
      for (const dispose of disposers) {
        try { dispose(); } catch { /* best effort */ }
      }
    },
  };
}

export function childPolicyCount() {
  return policies.size;
}
