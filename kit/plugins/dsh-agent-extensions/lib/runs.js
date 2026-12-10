/**
 * Durable registry for background project-agent runs.
 *
 * A record is intentionally small: ids, worktree/branch, status and a short
 * preview. Full child transcripts remain in DSH session storage.
 */
import fs from "node:fs";
import path from "node:path";

const LIMIT = 100;
const PREVIEW = 2_000;
const SECRET = /(?:sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|Bearer\s+[A-Za-z0-9._~+/-]{10,}|(?:password|passwd|secret|token|api[_-]?key)\s*[:=]\s*[^\s,;]+)/giu;

export function redact(value) {
  return String(value ?? "").replace(SECRET, "[redacted]");
}

export function runsPath(projectRoot) {
  return path.join(projectRoot, ".dsh", "agents", "runs.json");
}

function clip(value, max = PREVIEW) {
  const text = redact(value);
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}

export function loadRuns(projectRoot) {
  try {
    const parsed = JSON.parse(fs.readFileSync(runsPath(projectRoot), "utf8"));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveRuns(projectRoot, runs) {
  const file = runsPath(projectRoot);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temp, `${JSON.stringify(runs.slice(-LIMIT), null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
  fs.renameSync(temp, file);
}

export function upsertRun(projectRoot, record) {
  const runs = loadRuns(projectRoot);
  const index = runs.findIndex((run) => run.id === record.id);
  const next = { ...(index >= 0 ? runs[index] : {}), ...record };
  if (index >= 0) runs[index] = next;
  else runs.push(next);
  saveRuns(projectRoot, runs);
  return next;
}

export function updateRun(projectRoot, id, patch) {
  const runs = loadRuns(projectRoot);
  const index = runs.findIndex((run) => run.id === id);
  if (index < 0) return null;
  runs[index] = { ...runs[index], ...patch };
  saveRuns(projectRoot, runs);
  return runs[index];
}

export function runPreview(value) {
  return clip(value);
}
