/**
 * Team board: durable, file-backed task/message exchange for project agents.
 *
 * Messages are the asynchronous sibling channel; DSH's live `sendMessage`
 * remains parent ⇄ direct child only. Every write is redacted, bounded and
 * atomically renamed, so a crashed child cannot leave half a board.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { projectFor } from "./project.js";

const MAX_MESSAGES = 200;
const MAX_TASKS = 100;
const MAX_TEXT = 4_000;

function boardPath(root) {
  return path.join(root, ".dsh", "agents", "board.json");
}

function redact(text) {
  return String(text ?? "")
    .replace(/\b(?:sk|pk|npm)[-_][A-Za-z0-9_-]{12,}\b/gu, "[redacted]")
    .replace(/\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/gu, "[redacted]")
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]{20,}\b/giu, "Bearer [redacted]")
    .replace(/\b(password|passwd|token|secret|api[_-]?key)\s*[:=]\s*\S+/giu, "$1=[redacted]");
}

function read(root) {
  const file = boardPath(root);
  try {
    const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
    return {
      messages: Array.isArray(parsed.messages) ? parsed.messages : [],
      tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
    };
  } catch {
    return { messages: [], tasks: [] };
  }
}

function write(root, board) {
  const file = boardPath(root);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(temp, `${JSON.stringify(board, null, 2)}\n`, { mode: 0o600, encoding: "utf8" });
  fs.renameSync(temp, file);
}

function projectRoot(cwd) {
  return projectFor(cwd || process.cwd()).root;
}

function withLock(root, operation) {
  const dir = path.join(root, ".dsh", "agents");
  fs.mkdirSync(dir, { recursive: true });
  const lock = path.join(dir, "board.lock");
  const started = Date.now();
  const sleeper = new Int32Array(new SharedArrayBuffer(4));
  /* Windows reports a contended lock as EPERM/EACCES/EBUSY, not only EEXIST
     (antivirus, concurrent workers, a handle still open). Retry them all. */
  const RETRY_CODES = new Set(["EEXIST", "EPERM", "EACCES", "EBUSY"]);
  while (true) {
    try {
      const fd = fs.openSync(lock, "wx");
      try {
        fs.writeFileSync(fd, `${process.pid}\n`, "utf8");
        return operation();
      } finally {
        try { fs.closeSync(fd); } catch { /* best effort */ }
        try { fs.unlinkSync(lock); } catch { /* best effort */ }
      }
    } catch (error) {
      if (!RETRY_CODES.has(error?.code)) throw error;
      if (error?.code === "EEXIST") {
        try {
          const age = Date.now() - fs.statSync(lock).mtimeMs;
          if (age > 30_000) fs.unlinkSync(lock);
        } catch { /* lock vanished */ }
      }
      if (Date.now() - started > 5_000) throw new Error("board is busy; lock timeout");
      /* Jitter keeps concurrent workers from retrying in lockstep. */
      Atomics.wait(sleeper, 0, 0, 20 + Math.floor(Math.random() * 30));
    }
  }
}

export function postMessage(cwd, { teamId = "", from = "", to = "", text = "" } = {}) {
  const clean = redact(text).trim();
  if (!clean) throw new Error("board message text is required");
  if (clean.length > MAX_TEXT) throw new Error("board message is too long");
  const root = projectRoot(cwd);
  const message = {
    id: crypto.randomUUID(),
    teamId: String(teamId),
    from: String(from),
    to: String(to),
    text: clean,
    createdAt: new Date().toISOString(),
  };
  withLock(root, () => {
    const board = read(root);
    board.messages.push(message);
    board.messages = board.messages.slice(-MAX_MESSAGES);
    write(root, board);
  });
  return { root, message };
}

export function readBoard(cwd, { teamId = "", since = "" } = {}) {
  const root = projectRoot(cwd);
  const board = read(root);
  const messages = board.messages.filter((message) => (!teamId || message.teamId === teamId) && (!since || message.createdAt > since));
  const tasks = board.tasks
    .filter((task) => !teamId || task.teamId === teamId)
    .map((task) => ({ ...task, ...taskState(board.tasks, task) }));
  return { root, messages, tasks };
}

function dependencyIds(task) {
  return Array.isArray(task?.dependsOn) ? task.dependsOn.map(String) : [];
}

export function taskState(tasks, task) {
  const byId = new Map(tasks.map((item) => [String(item.id), item]));
  const blockedBy = dependencyIds(task).filter((id) => byId.get(id)?.status !== "done");
  return { blockedBy, ready: task.status !== "done" && blockedBy.length === 0 };
}

function validateDependencies(tasks, id, dependsOn) {
  const ids = [...new Set(dependsOn.map(String).filter(Boolean))];
  const known = new Set(tasks.map((task) => String(task.id)));
  for (const dependency of ids) {
    if (dependency === id) throw new Error("board task cannot depend on itself");
    if (!known.has(dependency)) throw new Error(`board dependency not found: ${dependency}`);
  }
  return ids;
}

export function addTask(cwd, { teamId = "", title = "", owner = "", dependsOn = [], priority = "normal", acceptance = "", requireEvidence = false } = {}) {
  const clean = redact(title).trim();
  if (!clean) throw new Error("board task title is required");
  const root = projectRoot(cwd);
  const id = crypto.randomUUID();
  const task = {
    id,
    teamId: String(teamId),
    title: clean,
    owner: String(owner),
    status: "open",
    priority: ["low", "normal", "high"].includes(priority) ? priority : "normal",
    acceptance: redact(acceptance).trim(),
    requiresEvidence: requireEvidence === true || redact(acceptance).trim().length > 0,
    evidence: "",
    dependsOn: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  withLock(root, () => {
    const board = read(root);
    task.dependsOn = validateDependencies(board.tasks, id, Array.isArray(dependsOn) ? dependsOn : []);
    board.tasks.push(task);
    board.tasks = board.tasks.slice(-MAX_TASKS);
    write(root, board);
    task.state = taskState(board.tasks, task);
  });
  return { root, task: { ...task, ...(task.state ?? {}) } };
}

export function updateTask(cwd, { id = "", status = "", owner = "", evidence = "" } = {}) {
  if (!["open", "claimed", "done"].includes(status)) throw new Error("board task status must be open, claimed or done");
  const root = projectRoot(cwd);
  let result;
  withLock(root, () => {
    const board = read(root);
    const task = board.tasks.find((item) => item.id === String(id));
    if (!task) throw new Error(`board task not found: ${id}`);
    const state = taskState(board.tasks, task);
    if (status === "claimed") {
      if (task.status === "claimed" && task.owner && owner && task.owner !== owner) throw new Error(`board task already claimed by ${task.owner}`);
      if (!state.ready) throw new Error(`board task is blocked by: ${state.blockedBy.join(", ")}`);
      task.status = "claimed";
      task.owner = owner || task.owner;
    } else if (status === "done") {
      if (task.owner && owner && task.owner !== owner) throw new Error(`board task is owned by ${task.owner}`);
      if (!state.ready) throw new Error(`board task cannot be done before: ${state.blockedBy.join(", ")}`);
      const cleanEvidence = redact(evidence).trim();
      if (task.requiresEvidence && !cleanEvidence) throw new Error("board task requires evidence before done (file:line, command/result or URL/date)");
      if (cleanEvidence) task.evidence = cleanEvidence.slice(0, MAX_TEXT);
      task.status = "done";
    } else {
      task.status = "open";
    }
    task.updatedAt = new Date().toISOString();
    write(root, board);
    result = { ...task, ...taskState(board.tasks, task) };
  });
  return { root, task: result };
}
