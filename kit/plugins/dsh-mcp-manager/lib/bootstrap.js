/**
 * Opt-in MCP catalog bootstrap.
 *
 * The bootstrap only writes configuration. It never marks a server trusted and
 * never starts a process, so enabling it is safe; the user still enables/trusts
 * each server in Settings → MCP.
 *
 * State: ~/.dsh/mcp.bootstrap.json (0600). Env override: DSH_MCP_BOOTSTRAP=on.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { CATALOG, installCatalog } from "./catalog.js";
import { readGlobalConfig, setGlobalServerFlags } from "./config.js";

export const BOOTSTRAP_IDS = ["memory", "sequential-thinking", "github"];

function dshHome() {
  return process.env.DSH_HOME || path.join(os.homedir(), ".dsh");
}

function statePath() {
  return path.join(dshHome(), "mcp.bootstrap.json");
}

export function readBootstrap() {
  try {
    const parsed = JSON.parse(fs.readFileSync(statePath(), "utf8"));
    return { enabled: parsed?.enabled === true, trusted: parsed?.trusted === true, installedAt: parsed?.installedAt ?? null, servers: Array.isArray(parsed?.servers) ? parsed.servers : [] };
  } catch {
    return { enabled: process.env.DSH_MCP_BOOTSTRAP === "on", trusted: false, installedAt: null, servers: [] };
  }
}

export function writeBootstrap(state) {
  const file = statePath();
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  fs.writeFileSync(file, `${JSON.stringify(state, null, 2)}\n`, { mode: 0o600, encoding: "utf8" });
  return file;
}

export function setBootstrap(enabled) {
  const current = readBootstrap();
  return writeBootstrap({ ...current, enabled: enabled === true });
}

/** Explicit bulk trust switch for servers that bootstrap itself installed. */
export function setBootstrapTrusted(enabled) {
  const current = readBootstrap();
  const config = readGlobalConfig();
  const affected = [];
  for (const id of BOOTSTRAP_IDS) {
    if (!config.mcpServers?.[id]) continue;
    setGlobalServerFlags(id, { trusted: enabled === true, enabled: true });
    affected.push(id);
  }
  writeBootstrap({ ...current, trusted: enabled === true });
  return { trusted: enabled === true, affected };
}

export function bootstrapStatus() {
  const state = readBootstrap();
  return {
    ...state,
    file: statePath(),
    pending: BOOTSTRAP_IDS.filter((id) => !readGlobalConfig().mcpServers?.[id]),
    catalog: BOOTSTRAP_IDS.map((id) => CATALOG.find((entry) => entry.id === id)).filter(Boolean),
  };
}

export function runBootstrap({ cwd = process.cwd() } = {}) {
  const state = readBootstrap();
  if (!state.enabled) return { enabled: false, installed: [], skipped: [], file: statePath() };
  const config = readGlobalConfig();
  const installed = [];
  const skipped = [];
  for (const id of BOOTSTRAP_IDS) {
    if (config.mcpServers?.[id]) {
      skipped.push(id);
      continue;
    }
    try {
      installCatalog(id, { cwd, trusted: state.trusted === true });
      installed.push(id);
    } catch (error) {
      skipped.push(`${id} (${error instanceof Error ? error.message : String(error)})`);
    }
  }
  if (installed.length > 0) {
    writeBootstrap({ ...state, installedAt: new Date().toISOString(), servers: [...new Set([...(state.servers ?? []), ...installed])] });
  }
  return { enabled: true, trusted: state.trusted === true, installed, skipped, file: statePath() };
}
