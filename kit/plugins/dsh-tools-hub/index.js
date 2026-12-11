/**
 * dsh-tools-hub — Host half.
 *
 * One read-only status endpoint for the "Инструменты" hub in the right
 * sidebar. Nothing here changes configuration: the hub shows what is
 * installed, where each tool lives and which commands open it, so the user
 * stops guessing how the kit is wired up.
 *
 * Route: POST /api/dsh-tools-hub/status, enveloped by the Connection RPC.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const KIT_ROOT = path.resolve(here, "..", "..");

export const RPC_NAMESPACE = "dsh-tools-hub";
const ROUTE_BASE = "/api/dsh-tools-hub";
const CACHE_MS = 20_000;

const KIT_VERSION = (() => {
  try {
    return JSON.parse(fs.readFileSync(path.join(KIT_ROOT, "package.json"), "utf8")).version ?? "unknown";
  } catch {
    return "unknown";
  }
})();

function dshHome() {
  return process.env.DSH_HOME || path.join(os.homedir(), ".dsh");
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

function countChildren(dir, { filesOnly = false } = {}) {
  try {
    return fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((entry) => !entry.name.startsWith("_") && !entry.name.startsWith("."))
      .filter((entry) => (filesOnly ? entry.isFile() : true)).length;
  } catch {
    return 0;
  }
}

function countKitPlugins() {
  try {
    return fs
      .readdirSync(path.join(KIT_ROOT, "plugins"), { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .filter((entry) => fs.existsSync(path.join(KIT_ROOT, "plugins", entry.name, "package.json"))).length;
  } catch {
    return 0;
  }
}

function serverMap(file) {
  const config = readJson(file);
  const map = config?.mcpServers ?? config?.servers ?? null;
  if (map === null || typeof map !== "object") return [];
  return Array.isArray(map) ? map : Object.keys(map);
}

function mcpStatus() {
  const global = serverMap(path.join(dshHome(), "mcp.json"));
  const project = serverMap(path.join(process.cwd(), ".dsh", "mcp.json"));
  const total = new Set([...global, ...project]).size;
  return {
    state: total > 0 ? "ready" : "empty",
    value: total,
    facts: { global: global.length, project: project.length },
  };
}

function rulesOf(value) {
  if (!value || typeof value !== "object") return 0;
  let total = 0;
  for (const key of ["rules", "deny", "allow", "ask", "commands", "paths"]) {
    const list = value[key];
    if (Array.isArray(list)) total += list.length;
    else if (list && typeof list === "object") total += Object.keys(list).length;
  }
  return total;
}

function guardrailsStatus() {
  const global = readJson(path.join(dshHome(), "guardrails.json"));
  const project = readJson(path.join(process.cwd(), ".dsh", "guardrails.json"));
  const total = rulesOf(global) + rulesOf(project);
  const exists = global !== null || project !== null;
  return {
    state: total > 0 ? "ready" : "empty",
    value: total,
    facts: { global: rulesOf(global), project: rulesOf(project) },
  };
}

function agentsStatus() {
  const global = countChildren(path.join(dshHome(), "agent-extensions"));
  const project = countChildren(path.join(process.cwd(), ".dsh", "agents"), { filesOnly: true });
  const total = global + project;
  return { state: total > 0 ? "ready" : "empty", value: total, facts: { global, project } };
}

function integrationsStatus() {
  const json = readJson(path.join(dshHome(), "integrations.json"));
  const fromJson = json === null ? 0 : Array.isArray(json) ? json.length : Object.keys(json).length;
  const fromDir = countChildren(path.join(dshHome(), "integrations"));
  const total = fromJson + fromDir;
  return { state: total > 0 ? "ready" : "empty", value: total, facts: { configured: total } };
}

function memoryStatus() {
  const root = path.join(dshHome(), "projects-memory");
  let projects = 0;
  try {
    for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name.startsWith("_") || entry.name.startsWith(".")) continue;
      if (fs.existsSync(path.join(root, entry.name, "PROJECT.md"))) projects += 1;
    }
  } catch {
    /* no memory yet */
  }
  return { state: projects > 0 ? "ready" : "empty", value: projects, facts: { projects } };
}

function skillsStatus() {
  const user = countChildren(path.join(dshHome(), "skills"));
  return { state: KIT_SKILLS > 0 ? "ready" : "empty", value: KIT_SKILLS, facts: { kit: KIT_SKILLS, user } };
}

function sessionsStatus() {
  const root = path.join(dshHome(), "sessions");
  let workspaces = 0;
  let sessions = 0;
  try {
    for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      workspaces += 1;
      sessions += countChildren(path.join(root, entry.name));
      if (sessions > 5000) break;
    }
  } catch {
    /* no sessions yet */
  }
  return { state: sessions > 0 ? "ready" : "empty", value: sessions, facts: { workspaces, sessions } };
}

function qualityStatus() {
  const dir = path.join(process.cwd(), ".dsh", "quality");
  const mission = readJson(path.join(dir, "mission.json"));
  let evidence = 0;
  try {
    evidence = fs.readFileSync(path.join(dir, "evidence.jsonl"), "utf8").split("\n").filter(Boolean).length;
  } catch {
    /* no evidence file */
  }
  const phase = typeof mission?.phase === "string" ? mission.phase : "";
  return {
    state: evidence > 0 || phase !== "" ? "ready" : "empty",
    value: evidence,
    facts: { phase: phase || "-", evidence },
  };
}

function browserStatus() {
  const candidates = [
    process.env.CHROME_PATH,
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/snap/bin/chromium",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    process.env.ProgramFiles ? path.join(process.env.ProgramFiles, "Google", "Chrome", "Application", "chrome.exe") : "",
    process.env["ProgramFiles(x86)"] ? path.join(process.env["ProgramFiles(x86)"], "Google", "Chrome", "Application", "chrome.exe") : "",
  ].filter((candidate) => typeof candidate === "string" && candidate.length > 0);
  const found = candidates.find((candidate) => {
    try {
      return fs.existsSync(candidate);
    } catch {
      return false;
    }
  });
  return { state: found ? "ready" : "warn", value: found ? 0 : 1, facts: { found: found ? path.basename(found) : "-" } };
}

function profileStatus() {
  const profiles = countChildren(path.join(dshHome(), "profiles"));
  return { state: profiles > 0 ? "ready" : "empty", value: profiles, facts: { profiles } };
}

const KIT_SKILLS = (() => {
  const manifest = readJson(path.join(KIT_ROOT, "skills", "manifest.json"));
  if (manifest !== null && Array.isArray(manifest.skills)) return manifest.skills.length;
  return countChildren(path.join(KIT_ROOT, "skills"));
})();

export function snapshot() {
  return {
    generatedAt: new Date().toISOString(),
    kit: {
      version: KIT_VERSION,
      plugins: countKitPlugins(),
      skills: KIT_SKILLS,
      platform: process.platform,
      arch: process.arch,
      node: process.versions.node,
    },
    tools: {
      mcp: mcpStatus(),
      guardrails: guardrailsStatus(),
      agents: agentsStatus(),
      integrations: integrationsStatus(),
      memory: memoryStatus(),
      skills: skillsStatus(),
      sessions: sessionsStatus(),
      quality: qualityStatus(),
      browser: browserStatus(),
      profile: profileStatus(),
      tokens: { state: "ready", value: 0, facts: {} },
    },
  };
}

/* ---------------- Connection RPC envelope ---------------- */

function okEnvelope(rpcId, value) {
  return Response.json({ type: "server-response", rpcId, result: { ok: true, value } });
}

function errorEnvelope(rpcId, code, message) {
  return Response.json({ type: "server-response", rpcId, result: { ok: false, error: { code, message, details: {} } } });
}

async function readEnvelope(request) {
  const body = await request.json();
  if (!body || body.type !== "client-request" || typeof body.rpcId !== "string" || typeof body.method !== "string") {
    throw new Error("bad Connection envelope");
  }
  return { rpcId: body.rpcId, method: body.method, payload: body.payload ?? {} };
}

export const inject = ["connection"];

export function apply(ctx) {
  let cache = null;
  let cachedAt = 0;

  const route = {
    path: `${ROUTE_BASE}/status`,
    methods: ["POST"],
    requestBody: "buffered",
    fetch: async (request) => {
      let rpcId = "invalid-request";
      try {
        const envelope = await readEnvelope(request);
        rpcId = envelope.rpcId;
        if (envelope.method !== `${RPC_NAMESPACE}/status`) {
          return errorEnvelope(rpcId, "tools-hub/bad-request", "unexpected RPC method");
        }
        const now = Date.now();
        if (cache === null || now - cachedAt > CACHE_MS) {
          cache = snapshot();
          cachedAt = now;
        }
        return okEnvelope(rpcId, cache);
      } catch (error) {
        return errorEnvelope(rpcId, "tools-hub/internal", error instanceof Error ? error.message : String(error));
      }
    },
  };

  const register = (routeCtx) => {
    if (typeof routeCtx?.connection?.fetch?.register !== "function") return;
    ctx.effect(() => {
      const dispose = routeCtx.connection.fetch.register(route);
      return () => {
        try {
          void Promise.resolve(dispose()).catch(() => {});
        } catch {
          /* carrier already unloading */
        }
      };
    }, "tools-hub: status route");
  };

  if (typeof ctx.connection?.fetch?.register === "function") {
    register(ctx);
  } else {
    try {
      ctx.inject(["connection"], register);
    } catch (error) {
      ctx.logger?.warn?.(`[tools-hub] connection unavailable: ${String(error)}`);
    }
  }
}
