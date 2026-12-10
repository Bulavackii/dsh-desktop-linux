/**
 * Bridge DSH permission presets into the kit's tool guard.
 *
 * DSH already owns the picker and the approval card. The kit must not create a
 * second one; it only enforces hard limits for the effective preset.
 */
import path from "node:path";

const MUTATING_TOOLS = new Set(["write", "edit", "apply_patch", "delete", "move"]);
const SHELL_TOOLS = new Set(["bash", "pwsh", "shell"]);
const MUTATING_SHELL = /(?:^|[;&|]\s*|\s)(?:rm|rmdir|mv|cp|mkdir|touch|truncate|tee|dd|chmod|chown|Set-Content|Add-Content|Out-File|New-Item|Remove-Item|Move-Item|Copy-Item|git\s+(?:commit|push|reset|checkout|clean|merge|rebase)|npm\s+(?:install|uninstall|update)|pnpm\s+(?:add|remove|install)|composer\s+(?:install|update)|php\s+artisan\s+(?:migrate|db:)|dropdb|createdb|psql\b[^\n]*(?:insert|update|delete|drop|truncate|alter))/iu;

export function requestedPaths(toolName, args) {
  if (!args || typeof args !== "object") return [];
  const values = [];
  for (const key of ["file_path", "path", "cwd", "target", "source", "destination"]) {
    if (typeof args[key] === "string" && args[key].length > 0) values.push(args[key]);
  }
  if (Array.isArray(args.paths)) values.push(...args.paths.filter((value) => typeof value === "string"));
  return values;
}

export function isMutatingShell(command) {
  return typeof command === "string" && MUTATING_SHELL.test(command);
}

function isInside(cwd, target) {
  if (!cwd || !target) return false;
  try {
    const root = path.resolve(cwd);
    const value = path.isAbsolute(target) ? path.resolve(target) : path.resolve(root, target);
    return value === root || value.startsWith(root.endsWith(path.sep) ? root : `${root}${path.sep}`);
  } catch {
    return false;
  }
}

/**
 * @param {{name?: string, sandbox?: string, approval?: string}|null} mode
 * @param {{name?: string, arguments?: unknown}} exec
 * @param {string} cwd
 * @returns {{kind:'deny'|'ask', reason:string}|null}
 */
export function modeDecision(mode, exec, cwd) {
  if (!mode || mode.sandbox === "danger-full-access") return null;
  const tool = String(exec?.name ?? "");
  const args = exec?.arguments && typeof exec.arguments === "object" ? exec.arguments : {};
  if (mode.sandbox === "read-only") {
    if (MUTATING_TOOLS.has(tool)) {
      return { kind: "deny", reason: `permission ${mode.name ?? "read-only"}: изменение файлов запрещено` };
    }
    if (SHELL_TOOLS.has(tool)) {
      const command = typeof args.command === "string" ? args.command : "";
      if (isMutatingShell(command)) return { kind: "deny", reason: `permission ${mode.name ?? "read-only"}: изменяющая shell-команда запрещена` };
    }
  }
  if (mode.sandbox === "workspace-write") {
    if (MUTATING_TOOLS.has(tool)) {
      const paths = requestedPaths(tool, args);
      const outside = paths.find((target) => !isInside(cwd, target));
      if (outside) return { kind: "ask", reason: `permission ${mode.name ?? "workspace-write"}: запись вне рабочей папки — ${outside}` };
    }
  }
  return null;
}

export function resolveMode(ctx, agent) {
  try {
    const service = ctx?.get?.("permissionPresets");
    const session = agent?.session;
    if (!service || !session) return null;
    const name = service.current(session);
    return { name, ...service.resolve(name) };
  } catch {
    return null;
  }
}
