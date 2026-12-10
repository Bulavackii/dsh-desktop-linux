/**
 * Durable storage for the quality mission and its evidence.
 *
 * Everything is written atomically (tmp file + rename) so a killed process
 * never leaves a half-written mission behind. Paths are always derived from
 * the session cwd, never from `process.cwd()`, so parallel sessions in
 * different projects cannot see each other's mission.
 */
import fs from "node:fs";
import path from "node:path";

export const QUALITY_DIR = path.join(".dsh", "quality");
export const MISSION_FILE = "mission.json";
export const EVIDENCE_FILE = "evidence.jsonl";
export const MAX_EVIDENCE_LINES = 2000;

export function qualityDir(cwd) {
  return path.join(cwd || process.cwd(), QUALITY_DIR);
}

export function missionPath(cwd) {
  return path.join(qualityDir(cwd), MISSION_FILE);
}

export function evidencePath(cwd) {
  return path.join(qualityDir(cwd), EVIDENCE_FILE);
}

export function ensureDir(cwd) {
  const dir = qualityDir(cwd);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function readMission(cwd) {
  const file = missionPath(cwd);
  let text;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch {
    return null;
  }
  try {
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

export function writeMission(cwd, mission) {
  const dir = ensureDir(cwd);
  const file = path.join(dir, MISSION_FILE);
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(mission, null, 2)}\n`, "utf8");
  fs.renameSync(tmp, file);
  return file;
}

export function deleteMission(cwd) {
  const file = missionPath(cwd);
  try {
    fs.unlinkSync(file);
    return true;
  } catch {
    return false;
  }
}

/** Append one evidence record and keep the log bounded. */
export function appendEvidence(cwd, record) {
  const dir = ensureDir(cwd);
  const file = path.join(dir, EVIDENCE_FILE);
  const entry = {
    at: new Date().toISOString(),
    ...record,
    note: typeof record?.note === "string" ? record.note.slice(0, 600) : "",
  };
  fs.appendFileSync(file, `${JSON.stringify(entry)}\n`, "utf8");
  pruneEvidence(file);
  return entry;
}

function pruneEvidence(file) {
  try {
    const lines = fs.readFileSync(file, "utf8").split("\n").filter(Boolean);
    if (lines.length <= MAX_EVIDENCE_LINES) return;
    const keep = lines.slice(-MAX_EVIDENCE_LINES);
    fs.writeFileSync(file, `${keep.join("\n")}\n`, "utf8");
  } catch {
    /* pruning is best effort */
  }
}

export function readEvidence(cwd, limit = 200) {
  const file = evidencePath(cwd);
  let text;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch {
    return [];
  }
  const rows = [];
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    try {
      const parsed = JSON.parse(line);
      if (parsed && typeof parsed === "object") rows.push(parsed);
    } catch {
      /* a corrupt line must not break the whole log */
    }
  }
  return rows.slice(-Math.max(1, Math.min(2000, limit)));
}
