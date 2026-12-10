/**
 * MCP server configuration.
 *
 * Global: `~/.dsh/mcp.json`
 * Project: `<project>/.dsh/mcp.json` (loaded by `/mcp`, not auto-started)
 *
 * Servers are never started unless `trusted: true`; this is deliberate because
 * a stdio server is arbitrary process execution.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export function mcpHome() {
  return process.env.DSH_HOME || path.join(os.homedir(), ".dsh");
}

export function globalConfigPath() {
  return path.join(mcpHome(), "mcp.json");
}

export function secretsPath() {
  return path.join(mcpHome(), "mcp.secrets.json");
}

export function loadSecrets(home = mcpHome()) {
  const file = path.join(home, "mcp.secrets.json");
  if (!fs.existsSync(file)) return {};
  try {
    const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function saveSecrets(secrets, home = mcpHome()) {
  const file = path.join(home, "mcp.secrets.json");
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  fs.writeFileSync(file, `${JSON.stringify(secrets, null, 2)}\n`, { mode: 0o600 });
  return file;
}

export function readGlobalConfig() {
  try {
    return readJson(globalConfigPath()) ?? { mcpServers: {} };
  } catch {
    return { mcpServers: {} };
  }
}

export function writeGlobalConfig(config) {
  const file = globalConfigPath();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(config, null, 2)}\n`, "utf8");
  return file;
}

export function upsertGlobalServer(id, server, secrets = {}) {
  if (!/^[a-z0-9][a-z0-9_-]{0,32}$/u.test(id)) throw new Error("server id must match [a-z0-9_-]{1,33}");
  const config = readGlobalConfig();
  config.mcpServers = config.mcpServers && typeof config.mcpServers === "object" ? config.mcpServers : {};
  config.mcpServers[id] = server;
  writeGlobalConfig(config);
  const nextSecrets = { ...loadSecrets(), ...secrets };
  if (Object.keys(secrets).length > 0) saveSecrets(nextSecrets);
  return config;
}

export function removeGlobalServer(id) {
  const config = readGlobalConfig();
  if (config.mcpServers && typeof config.mcpServers === "object") delete config.mcpServers[id];
  writeGlobalConfig(config);
  const secrets = loadSecrets();
  for (const key of Object.keys(secrets)) {
    if (key.startsWith(`${id}.`)) delete secrets[key];
  }
  saveSecrets(secrets);
  return config;
}

export function setGlobalServerFlags(id, flags) {
  const config = readGlobalConfig();
  const server = config.mcpServers?.[id];
  if (!server) throw new Error(`server not found: ${id}`);
  if (typeof flags.enabled === "boolean") server.enabled = flags.enabled;
  if (typeof flags.trusted === "boolean") server.trusted = flags.trusted;
  writeGlobalConfig(config);
  return config;
}

export function findProject(start) {
  let current = path.resolve(start || process.cwd());
  const homeDsh = path.resolve(mcpHome()).toLowerCase();
  for (let depth = 0; depth < 8; depth += 1) {
    const dsh = path.join(current, ".dsh");
    /* `~/.dsh` is the global home, never a project: a cwd inside the user
       profile (the Desktop app itself) must not downgrade global servers. */
    if (path.resolve(dsh).toLowerCase() !== homeDsh && fs.existsSync(dsh)) {
      return { root: current, config: path.join(dsh, "mcp.json") };
    }
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return { root: path.resolve(start || process.cwd()), config: null };
}

function readJson(file) {
  if (!file || !fs.existsSync(file)) return null;
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (error) {
    throw new Error(`${file}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

function resolveValue(value, env, secrets) {
  if (typeof value !== "string") return value;
  return value
    .replace(/\$\{secret:([A-Za-z0-9_.-]+)\}/gu, (_, key) => {
      const resolved = secrets?.[key];
      if (resolved === undefined) throw new Error(`нет секрета ${key}`);
      return resolved;
    })
    .replace(/\$\{([A-Za-z_][A-Za-z0-9_]*)\}/gu, (_, key) => {
      const resolved = env[key];
      if (resolved === undefined) throw new Error(`нет переменной окружения ${key}`);
      return resolved;
    });
}

function normalizeServer(id, raw, env, secrets) {
  if (!raw || typeof raw !== "object") throw new Error(`server ${id}: must be an object`);
  const command = typeof raw.command === "string" ? raw.command.trim() : "";
  const url = typeof raw.url === "string" ? raw.url.trim() : "";
  if (!command && !url) throw new Error(`server ${id}: command or url is required`);
  if (command && url) throw new Error(`server ${id}: choose command or url, not both`);
  const args = Array.isArray(raw.args) ? raw.args.map((arg) => String(arg)) : [];
  const rawEnv = raw.env && typeof raw.env === "object" ? raw.env : {};
  const resolvedEnv = {};
  for (const [key, value] of Object.entries(rawEnv)) {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/u.test(key)) continue;
    resolvedEnv[key] = resolveValue(String(value), env, secrets);
  }
  const headers = {};
  if (raw.headers && typeof raw.headers === "object") {
    for (const [key, value] of Object.entries(raw.headers)) {
      if (!/^[A-Za-z0-9-]+$/u.test(key)) continue;
      headers[key] = resolveValue(String(value), env, secrets);
    }
  }
  return {
    id,
    command,
    args,
    url,
    env: resolvedEnv,
    headers,
    cwd: typeof raw.cwd === "string" ? raw.cwd : undefined,
    timeoutMs: Math.max(1_000, Math.min(120_000, Number(raw.timeoutMs) || 30_000)),
    trusted: raw.trusted === true,
    sampling: raw.sampling === true,
    elicitation: raw.elicitation === true,
    enabled: raw.enabled !== false,
  };
}

export function loadConfig({ cwd = process.cwd(), env = process.env } = {}) {
  const globalFile = globalConfigPath();
  const project = findProject(cwd);
  const projectTrusted = Boolean(project.config && fs.existsSync(path.join(path.dirname(project.config), "mcp.trusted")));
  const secrets = loadSecrets();
  const sources = [];
  const servers = new Map();
  const files = [[globalFile, "global"]];
  if (project.config && path.resolve(project.config).toLowerCase() !== path.resolve(globalFile).toLowerCase()) {
    files.push([project.config, "project"]);
  }
  for (const [file, scope] of files) {
    if (!file) continue;
    let parsed;
    try {
      parsed = readJson(file);
    } catch (error) {
      sources.push({ file, scope, error: error instanceof Error ? error.message : String(error) });
      continue;
    }
    if (!parsed) continue;
    sources.push({ file, scope });
    const map = parsed.mcpServers && typeof parsed.mcpServers === "object" ? parsed.mcpServers : {};
    for (const [id, raw] of Object.entries(map)) {
      if (!/^[a-z0-9][a-z0-9_-]{0,32}$/u.test(id)) continue;
      try {
        const normalized = normalizeServer(id, raw, env, secrets);
        if (scope === "project" && !projectTrusted) normalized.trusted = false;
        servers.set(id, { ...normalized, scope });
      } catch (error) {
        sources.push({ file, scope, error: error instanceof Error ? error.message : String(error) });
      }
    }
  }
  return { servers: [...servers.values()], sources, projectRoot: project.root, projectConfig: project.config };
}

export function writeTemplate(file = globalConfigPath()) {
  if (fs.existsSync(file)) return { created: false, file };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(
    file,
    `${JSON.stringify(
      {
        mcpServers: {
          example: {
            command: "npx",
            args: ["-y", "@modelcontextprotocol/server-everything"],
            trusted: false,
            enabled: false,
          },
        },
      },
      null,
      2,
    )}\n`,
    "utf8",
  );
  return { created: true, file };
}
