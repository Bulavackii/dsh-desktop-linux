/**
 * Profile-level Kit controls shown in Settings → Agents.
 * Stored at ~/.dsh/kit.settings.json; feature readers use the same file.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const DEFAULTS = {
  researchFirst: true,
  autoScaffold: true,
  swarm: { enabled: true, threshold: 3, maxAgents: 4 },
  mcpBootstrap: { enabled: true, trusted: false },
  quality: { enabled: true, profile: "standard", autoStart: true },
};

const QUALITY_PROFILES = new Set(["fast", "standard", "turnkey"]);

function qualityProfileOf(value) {
  const profile = String(value ?? "");
  return QUALITY_PROFILES.has(profile) ? profile : DEFAULTS.quality.profile;
}

function home() {
  return process.env.DSH_HOME || path.join(os.homedir(), ".dsh");
}

export function settingsPath() {
  return path.join(home(), "kit.settings.json");
}

export function readSettings() {
  let current = {};
  try {
    current = JSON.parse(fs.readFileSync(settingsPath(), "utf8"));
  } catch { /* defaults */ }
  return {
    researchFirst: current.researchFirst !== false,
    autoScaffold: current.autoScaffold !== false,
    swarm: {
      enabled: current.swarm?.enabled !== false,
      threshold: Number.isFinite(Number(current.swarm?.threshold)) ? Math.max(1, Math.min(5, Number(current.swarm.threshold))) : DEFAULTS.swarm.threshold,
      maxAgents: Number.isFinite(Number(current.swarm?.maxAgents)) ? Math.max(2, Math.min(6, Number(current.swarm.maxAgents))) : DEFAULTS.swarm.maxAgents,
    },
    mcpBootstrap: {
      enabled: current.mcpBootstrap?.enabled !== false,
      trusted: current.mcpBootstrap?.trusted === true,
    },
    quality: {
      enabled: current.quality?.enabled !== false,
      profile: qualityProfileOf(current.quality?.profile),
      autoStart: current.quality?.autoStart !== false,
    },
  };
}

export function updateSettings(patch = {}) {
  const current = readSettings();
  const next = {
    ...current,
    ...(typeof patch.researchFirst === "boolean" ? { researchFirst: patch.researchFirst } : {}),
    ...(typeof patch.autoScaffold === "boolean" ? { autoScaffold: patch.autoScaffold } : {}),
    swarm: {
      ...current.swarm,
      ...(typeof patch.swarm?.enabled === "boolean" ? { enabled: patch.swarm.enabled } : {}),
      ...(Number.isFinite(Number(patch.swarm?.threshold)) ? { threshold: Math.max(1, Math.min(5, Number(patch.swarm.threshold))) } : {}),
      ...(Number.isFinite(Number(patch.swarm?.maxAgents)) ? { maxAgents: Math.max(2, Math.min(6, Number(patch.swarm.maxAgents))) } : {}),
    },
    mcpBootstrap: {
      ...current.mcpBootstrap,
      ...(typeof patch.mcpBootstrap?.enabled === "boolean" ? { enabled: patch.mcpBootstrap.enabled } : {}),
      ...(typeof patch.mcpBootstrap?.trusted === "boolean" ? { trusted: patch.mcpBootstrap.trusted } : {}),
    },
    quality: {
      ...current.quality,
      ...(typeof patch.quality?.enabled === "boolean" ? { enabled: patch.quality.enabled } : {}),
      ...(typeof patch.quality?.autoStart === "boolean" ? { autoStart: patch.quality.autoStart } : {}),
      ...(typeof patch.quality?.profile === "string" ? { profile: qualityProfileOf(patch.quality.profile) } : {}),
    },
  };
  const file = settingsPath();
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  fs.writeFileSync(file, `${JSON.stringify(next, null, 2)}\n`, { mode: 0o600, encoding: "utf8" });
  return next;
}

export function bootstrapState() {
  try {
    const parsed = JSON.parse(fs.readFileSync(path.join(home(), "mcp.bootstrap.json"), "utf8"));
    return { enabled: parsed?.enabled === true, trusted: parsed?.trusted === true };
  } catch {
    return { enabled: false, trusted: false };
  }
}

export function applyMcpBootstrap(enabled, trusted) {
  const file = path.join(home(), "mcp.bootstrap.json");
  const state = { enabled: enabled === true, trusted: trusted === true, updatedAt: new Date().toISOString() };
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  fs.writeFileSync(file, `${JSON.stringify(state, null, 2)}\n`, { mode: 0o600, encoding: "utf8" });
  const configFile = path.join(home(), "mcp.json");
  try {
    const config = JSON.parse(fs.readFileSync(configFile, "utf8"));
    for (const id of ["memory", "sequential-thinking", "github"]) {
      if (config.mcpServers?.[id]) {
        config.mcpServers[id].trusted = trusted === true;
        config.mcpServers[id].enabled = true;
      }
    }
    fs.writeFileSync(configFile, `${JSON.stringify(config, null, 2)}\n`, "utf8");
  } catch { /* config may be absent; bootstrap installs it later */ }
  return state;
}
