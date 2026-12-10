/**
 * Advisory writer locks for project agents.
 *
 * The lock is acquired atomically with O_EXCL (`wx`), refreshed by a heartbeat,
 * and released by the owner. It is still advisory: other tools can edit the
 * project; the value is that two `project_agent` writers do not start on the
 * same root by accident. A dead PID or an expired heartbeat makes a lock
 * stealable, so a crashed agent cannot block the project forever.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const DEFAULT_TTL_MS = 15 * 60 * 1000;
const HEARTBEAT_MS = 30 * 1000;
const heartbeats = new Map();

function homeDirectory(home) {
  return home || process.env.DSH_HOME || path.join(os.homedir(), ".dsh");
}

function lockDirectory(home) {
  return path.join(homeDirectory(home), "agent-extensions", "locks");
}

function lockFile(root, home) {
  const digest = crypto.createHash("sha256").update(path.resolve(root).toLowerCase()).digest("hex").slice(0, 20);
  return path.join(lockDirectory(home), `${digest}.json`);
}

function readLock(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

function processAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error?.code === "EPERM";
  }
}

function isStale(lock, now = Date.now()) {
  const heartbeat = Date.parse(lock?.heartbeatAt ?? lock?.createdAt ?? "");
  const ttl = Number(lock?.ttlMs) > 0 ? Number(lock.ttlMs) : DEFAULT_TTL_MS;
  if (!Number.isFinite(heartbeat) || now - heartbeat > ttl) return true;
  return !processAlive(Number(lock?.pid));
}

function atomicWrite(file, value) {
  const temporary = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(temporary, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
  fs.renameSync(temporary, file);
}

function createExclusive(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const fd = fs.openSync(file, "wx", 0o600);
  try {
    fs.writeFileSync(fd, `${JSON.stringify(value, null, 2)}\n`);
  } finally {
    fs.closeSync(fd);
  }
}

function stopHeartbeat(file) {
  const timer = heartbeats.get(file);
  if (timer) clearInterval(timer);
  heartbeats.delete(file);
}

function startHeartbeat(file, owner) {
  stopHeartbeat(file);
  const timer = setInterval(() => {
    try {
      const current = readLock(file);
      if (!current || String(current.owner) !== String(owner)) {
        stopHeartbeat(file);
        return;
      }
      atomicWrite(file, { ...current, heartbeatAt: new Date().toISOString() });
    } catch {
      stopHeartbeat(file);
    }
  }, HEARTBEAT_MS);
  timer.unref?.();
  heartbeats.set(file, timer);
}

export function acquireLock({ cwd, owner, scope = "writer", ttlMs = DEFAULT_TTL_MS, home } = {}) {
  if (!cwd) throw new Error("lock: cwd is required");
  if (!owner) throw new Error("lock: owner is required");
  const root = path.resolve(cwd);
  const file = lockFile(root, home);
  const now = new Date().toISOString();
  const lock = {
    id: crypto.randomUUID(),
    root,
    owner: String(owner),
    scope: String(scope),
    pid: process.pid,
    createdAt: now,
    heartbeatAt: now,
    ttlMs: Number(ttlMs) > 0 ? Number(ttlMs) : DEFAULT_TTL_MS,
  };
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      createExclusive(file, lock);
      startHeartbeat(file, owner);
      return { ok: true, lock, refreshed: false, stop: () => stopHeartbeat(file) };
    } catch (error) {
      if (error?.code !== "EEXIST") throw error;
      const existing = readLock(file);
      if (!existing) continue;
      if (String(existing.owner) === String(owner)) {
        const refreshed = { ...existing, heartbeatAt: now };
        atomicWrite(file, refreshed);
        startHeartbeat(file, owner);
        return { ok: true, lock: refreshed, refreshed: true, stop: () => stopHeartbeat(file) };
      }
      if (!isStale(existing)) return { ok: false, holder: existing, file };
      try { fs.rmSync(file, { force: true }); } catch { /* another contender may win */ }
    }
  }
  return { ok: false, holder: readLock(file) ?? null, file };
}

export function releaseLock({ cwd, owner, home } = {}) {
  if (!cwd || !owner) return { ok: false, reason: "cwd and owner are required" };
  const file = lockFile(cwd, home);
  const existing = readLock(file);
  if (!existing) {
    stopHeartbeat(file);
    return { ok: true, released: false };
  }
  if (String(existing.owner) !== String(owner)) return { ok: false, reason: "lock belongs to another owner", holder: existing };
  stopHeartbeat(file);
  fs.rmSync(file, { force: true });
  return { ok: true, released: true };
}

export function refreshLock({ cwd, owner, home } = {}) {
  const file = lockFile(cwd, home);
  const existing = readLock(file);
  if (!existing || String(existing.owner) !== String(owner)) return { ok: false, reason: "lock not held by owner" };
  const refreshed = { ...existing, heartbeatAt: new Date().toISOString() };
  atomicWrite(file, refreshed);
  return { ok: true, lock: refreshed };
}

export function listLocks({ home, includeStale = false } = {}) {
  const directory = lockDirectory(home);
  if (!fs.existsSync(directory)) return [];
  return fs.readdirSync(directory)
    .filter((name) => name.endsWith(".json"))
    .map((name) => readLock(path.join(directory, name)))
    .filter(Boolean)
    .filter((lock) => includeStale || !isStale(lock))
    .sort((left, right) => String(right.heartbeatAt).localeCompare(String(left.heartbeatAt)));
}

export function lockCount({ home } = {}) {
  return listLocks({ home }).length;
}

export const LOCK_TTL_MS = DEFAULT_TTL_MS;
export const LOCK_HEARTBEAT_MS = HEARTBEAT_MS;
