/**
 * dsh-profile-transfer — Host half.
 *
 * Authenticated Connection RPC routes for the Settings page:
 *   options   — what can be exported and how big it is
 *   export    — build a .tar.gz transfer archive
 *   inspect   — read an archive manifest without applying it
 *   import    — restore an archive into <DSH_HOME> with a backup
 *   install   — run `pnpm install` in the restored profile
 *   reveal    — open the archive folder in the OS file manager
 *
 * All file work lives in transfer.js (pure Node, testable on temporary homes).
 */

import fs from "node:fs";
import os from "node:os";
import crypto from "node:crypto";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  applyBundle,
  defaultHome,
  describeSources,
  exportBundle,
  findTransferArchives,
  humanSize,
  inspectBundle,
  normalizeSelection,
} from "./transfer.js";

const ROUTE_BASE = "/api/dsh-profile-transfer";
const RPC_NAMESPACE = "dsh-profile-transfer";
const INSTALL_TIMEOUT_MS = 5 * 60 * 1000;

export const inject = ["connection"];

class TransferError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.code = code;
    this.details = details;
  }
}

function environment(ctx) {
  const home = defaultHome();
  let profileName = process.env.DSH_PROFILE ?? "desktop";
  if (typeof profileName !== "string" || profileName.length === 0) profileName = "desktop";
  const profileDir = path.join(home, "profiles", profileName);
  return { home, profileName, profileDir };
}

function suggestedDestination() {
  return path.join(os.homedir(), "Documents", "DSH-обмены");
}

function lastSummary(home) {
  try {
    return JSON.parse(fs.readFileSync(path.join(home, "profile-transfer-last.json"), "utf8"));
  } catch {
    return undefined;
  }
}

/** Candidate pnpm invocations, most portable first: bundled runtime of the Desktop app, then PATH. */
function pnpmCandidates() {
  const candidates = [];
  const configured = process.env.PNPM_EXECUTABLE ?? process.env.DSH_PNPM;
  if (typeof configured === "string" && configured.trim().length > 0) {
    candidates.push({ command: configured.trim(), prefix: [], shell: false, label: "env" });
  }
  try {
    // The Desktop app bundles pnpm and runs it through its own Electron binary
    // with ELECTRON_RUN_AS_NODE, exactly like resources/runtime/bin/node.cmd does.
    const resources = path.join(path.dirname(process.execPath), "resources");
    const pnpmCjs = path.join(resources, "runtime", "primary-runtime", "dependencies", "pnpm", "bin", "pnpm.cjs");
    if (fs.existsSync(pnpmCjs)) {
      candidates.push({ command: process.execPath, prefix: [pnpmCjs], shell: false, label: "bundled", env: { ELECTRON_RUN_AS_NODE: "1" } });
    }
  } catch {
    /* non-Desktop installs have no bundled runtime */
  }
  candidates.push({ command: "pnpm", prefix: [], shell: process.platform === "win32", label: "path" });
  return candidates;
}

function runPnpmInstall(profileDir) {
  const candidates = pnpmCandidates();
  return new Promise((resolve) => {
    const started = Date.now();
    let output = "";
    let index = 0;
    const attempt = () => {
      const candidate = candidates[index];
      if (candidate === undefined) {
        resolve({ ok: false, code: "spawn-failed", output: `${output}\nни один из pnpm-кандидатов не запустился`, ms: Date.now() - started });
        return;
      }
      let child;
      try {
        child = spawn(candidate.command, [...candidate.prefix, "install"], {
          cwd: profileDir,
          shell: candidate.shell,
          windowsHide: true,
          env: { ...process.env, ...(candidate.env ?? {}) },
        });
      } catch (error) {
        output += `\n[${candidate.label}] ${String(error)}`;
        index += 1;
        attempt();
        return;
      }
      let settled = false;
      const timer = setTimeout(() => {
        try {
          child.kill();
        } catch {
          /* ignore */
        }
      }, INSTALL_TIMEOUT_MS);
      const finish = (result) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve({ ...result, executable: candidate.command, via: candidate.label });
      };
      const push = (chunk) => {
        output += chunk.toString();
        if (output.length > 20000) output = output.slice(-20000);
      };
      child.stdout?.on("data", push);
      child.stderr?.on("data", push);
      child.on("error", (error) => {
        output += `\n[${candidate.label}] ${String(error)}`;
        clearTimeout(timer);
        if (settled) return;
        settled = true;
        index += 1;
        attempt();
      });
      child.on("close", (code) => {
        finish({ ok: code === 0, code: String(code), output: output.slice(-6000), ms: Date.now() - started });
      });
    };
    attempt();
  });
}

function runReveal(target) {
  try {
    const platform = process.platform;
    let child;
    if (platform === "win32") {
      child = spawn("explorer.exe", [fs.existsSync(target) && fs.statSync(target).isFile() ? `/select,${target}` : target], {
        detached: true,
        stdio: "ignore",
      });
    } else if (platform === "darwin") {
      child = spawn("open", [fs.existsSync(target) && fs.statSync(target).isFile() ? path.dirname(target) : target], { detached: true, stdio: "ignore" });
    } else {
      child = spawn("xdg-open", [fs.existsSync(target) && fs.statSync(target).isFile() ? path.dirname(target) : target], { detached: true, stdio: "ignore" });
    }
    child.unref?.();
    return true;
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ */
/* handlers                                                           */
/* ------------------------------------------------------------------ */

async function handleOptions(ctx) {
  const { home, profileName, profileDir } = environment(ctx);
  const description = describeSources({ home, profile: profileName });
  return {
    home,
    profile: profileName,
    profileExists: fs.existsSync(profileDir),
    destination: suggestedDestination(),
    selection: description.selection,
    groups: description.groups,
    last: lastSummary(home),
    platform: process.platform,
  };
}

function jobDirectory(home) {
  const dir = path.join(home, "profile-transfer-jobs");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function startBackgroundJob(home, payload, operation) {
  const id = `${Date.now().toString(36)}-${crypto.randomBytes(4).toString("hex")}`;
  const statusFile = path.join(jobDirectory(home), `${id}.json`);
  const worker = path.join(path.dirname(fileURLToPath(import.meta.url)), "worker.js");
  fs.writeFileSync(statusFile, JSON.stringify({ status: "starting", operation, startedAt: new Date().toISOString() }));
  const child = spawn(process.execPath, [
    worker,
    JSON.stringify({
      operation,
      home,
      profile: payload.profileName ?? "desktop",
      selection: payload.selection,
      destinationDirectory: payload.destinationDirectory,
      archivePath: payload.archivePath,
      backup: payload.backup,
      statusFile,
    }),
  ], { detached: true, stdio: "ignore", windowsHide: true });
  child.unref();
  return { jobId: id, status: "started" };
}

async function handleExport(ctx, payload) {
  const { home, profileName } = environment(ctx);
  const destinationDirectory = typeof payload?.destinationDirectory === "string" && payload.destinationDirectory.trim().length > 0
    ? path.resolve(payload.destinationDirectory.trim())
    : suggestedDestination();
  return startBackgroundJob(home, { profileName, selection: normalizeSelection(payload?.selection), destinationDirectory }, "export");
}

async function handleJob(ctx, payload) {
  const { home } = environment(ctx);
  const id = typeof payload?.jobId === "string" ? payload.jobId.replace(/[^a-z0-9-]/giu, "") : "";
  if (!id) throw new TransferError("transfer/bad-request", "missing jobId");
  const file = path.join(home, "profile-transfer-jobs", `${id}.json`);
  if (!fs.existsSync(file)) throw new TransferError("transfer/not-found", "job not found");
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

async function handleFindArchives(ctx, payload) {
  const directory = typeof payload?.directory === "string" ? payload.directory.trim() : "";
  if (directory.length === 0) throw new TransferError("transfer/bad-request", "укажите путь к флешке");
  if (!fs.existsSync(directory)) throw new TransferError("transfer/not-found", `папка не найдена: ${directory}`);
  const result = findTransferArchives(directory);
  return { ok: true, root: result.root, archives: result.archives };
}

async function handleInspect(ctx, payload) {
  const { home, profileName } = environment(ctx);
  const archivePath = typeof payload?.archivePath === "string" ? payload.archivePath.trim() : "";
  if (archivePath.length === 0) throw new TransferError("transfer/bad-request", "укажите путь к архиву");
  if (!fs.existsSync(archivePath)) throw new TransferError("transfer/not-found", `архив не найден: ${archivePath}`);
  return startBackgroundJob(home, { profileName, archivePath }, "inspect");
}

async function handleImport(ctx, payload) {
  const { home, profileName } = environment(ctx);
  const archivePath = typeof payload?.archivePath === "string" ? payload.archivePath.trim() : "";
  if (archivePath.length === 0) throw new TransferError("transfer/bad-request", "укажите путь к архиву");
  if (!fs.existsSync(archivePath)) throw new TransferError("transfer/not-found", `архив не найден: ${archivePath}`);
  return startBackgroundJob(home, { profileName, archivePath, selection: payload?.selection, backup: payload?.backup !== false }, "import");
}

async function handleInstall(ctx) {
  const { home, profileName, profileDir } = environment(ctx);
  if (!fs.existsSync(profileDir)) throw new TransferError("transfer/not-found", `профиль не найден: ${profileDir}`);
  const result = await runPnpmInstall(profileDir);
  return { ok: result.ok, code: result.code, ms: result.ms, output: result.output, profileDir, home, profile: profileName };
}

async function handleReveal(ctx, payload) {
  const target = typeof payload?.path === "string" ? payload.path.trim() : "";
  if (target.length === 0) throw new TransferError("transfer/bad-request", "укажите путь");
  if (!fs.existsSync(target)) throw new TransferError("transfer/not-found", `путь не найден: ${target}`);
  const opened = runReveal(target);
  return { ok: opened, path: target };
}

async function handleDiagnose(ctx) {
  const { home, profileName, profileDir } = environment(ctx);
  const manifest = (() => {
    try {
      return JSON.parse(fs.readFileSync(path.join(profileDir, "package.json"), "utf8"));
    } catch {
      return undefined;
    }
  })();
  return {
    home,
    profile: profileName,
    profileExists: fs.existsSync(profileDir),
    profileDependencies: manifest?.dependencies === null || typeof manifest?.dependencies !== "object" ? {} : manifest.dependencies,
    nodeModules: fs.existsSync(path.join(profileDir, "node_modules")),
    destination: suggestedDestination(),
    last: lastSummary(home),
    platform: process.platform,
    node: process.version,
    pnpmCandidates: pnpmCandidates().map((candidate) => candidate.label + ":" + candidate.command),
  };
}

/* ------------------------------------------------------------------ */
/* wire                                                               */
/* ------------------------------------------------------------------ */

function okEnvelope(rpcId, value) {
  return Response.json({ type: "server-response", rpcId, result: { ok: true, value } });
}

function errorEnvelope(rpcId, code, message, details = {}) {
  return Response.json({ type: "server-response", rpcId, result: { ok: false, error: { code, message, details } } });
}

async function readEnvelope(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    throw new TransferError("transfer/bad-request", "тело запроса не JSON");
  }
  if (body === null || typeof body !== "object" || body.type !== "client-request" || typeof body.rpcId !== "string" || typeof body.method !== "string") {
    throw new TransferError("transfer/bad-request", "некорректный конверт Connection");
  }
  return { rpcId: body.rpcId, method: body.method, payload: body.payload ?? {} };
}

function registerOperation(ctx, operation, handler) {
  const route = {
    path: `${ROUTE_BASE}/${operation}`,
    methods: ["POST"],
    requestBody: "buffered",
    fetch: async (request) => {
      let rpcId = "invalid-request";
      try {
        const envelope = await readEnvelope(request);
        rpcId = envelope.rpcId;
        if (envelope.method !== `${RPC_NAMESPACE}/${operation}`) {
          return errorEnvelope(rpcId, "transfer/bad-request", "метод конверта не совпадает с endpoint", {});
        }
        const value = await handler(ctx, envelope.payload);
        return okEnvelope(rpcId, value);
      } catch (error) {
        const code = typeof error?.code === "string" ? error.code : "transfer/internal";
        if (code === "transfer/internal") ctx.logger?.warn?.(`[profile-transfer] ${operation} failed: ${String(error)}`);
        return errorEnvelope(rpcId, code, error instanceof Error ? error.message : String(error));
      }
    },
  };
  ctx.effect(() => {
    const dispose = ctx.connection.fetch.register(route);
    return () => {
      try {
        void Promise.resolve(dispose()).catch(() => {});
      } catch {
        /* carrier already unloading */
      }
    };
  }, `profile-transfer: ${operation} route`);
}

export function apply(ctx) {
  const logger = ctx.logger;
  const { home, profileName } = environment(ctx);
  try {
    fs.mkdirSync(home, { recursive: true });
  } catch (error) {
    logger?.warn?.(`[profile-transfer] cannot prepare ${home}: ${String(error)}`);
  }
  registerOperation(ctx, "options", (context) => handleOptions(context));
  registerOperation(ctx, "export", (context, payload) => handleExport(context, payload));
  registerOperation(ctx, "job", (context, payload) => handleJob(context, payload));
  registerOperation(ctx, "find-archives", (context, payload) => handleFindArchives(context, payload));
  registerOperation(ctx, "inspect", (context, payload) => handleInspect(context, payload));
  registerOperation(ctx, "import", (context, payload) => handleImport(context, payload));
  registerOperation(ctx, "install", (context) => handleInstall(context));
  registerOperation(ctx, "reveal", (context, payload) => handleReveal(context, payload));
  registerOperation(ctx, "diagnose", (context) => handleDiagnose(context));
  logger?.info?.(`[profile-transfer] ready: home ${home}, profile ${profileName}`);
}

export { humanSize, normalizeSelection };
