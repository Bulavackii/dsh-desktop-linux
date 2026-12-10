/**
 * Update-safe skill synchronisation.
 *
 * Rules:
 *  - a missing skill is installed;
 *  - a skill that still matches the hash recorded at the last sync is updated
 *    (with a backup);
 *  - a skill whose content matches ANY released kit version is kit content and
 *    is updated (with a backup) — even without a state entry or when the entry
 *    points at a newer version. Old installs, restored profiles and manual
 *    copies therefore heal instead of staying "user-owned" forever;
 *  - only content that matches no released version is treated as a user edit:
 *    it is reported as a conflict and stays untouched.
 *
 * The state file lives next to the skills and is written atomically.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export const SKILLS_SYNC_SCHEMA = 1;
export const STATE_FILE = ".dsh-kit-skills.json";
export const MARKER_FILE = ".dsh-kit-skill.json";
export const BACKUP_DIR = ".dsh-kit-backups";
const SKIP_FILES = new Set([".DS_Store", "Thumbs.db", STATE_FILE, MARKER_FILE]);

function sha256(data) {
  return crypto.createHash("sha256").update(data).digest("hex");
}

export function hashText(text) {
  return sha256(String(text ?? ""));
}

/**
 * Windows checkouts with core.autocrlf=true rewrite text files to CRLF while the
 * manifest and the published tarball carry LF bytes. Hashing the raw working copy
 * made the same skill look different there: the release gate reported a fake
 * manifest drift and skills-sync saw a fake user edit. Text is hashed with LF
 * line endings; binary files keep their exact bytes.
 */
function normalizeEol(content) {
  if (content.length === 0 || content.includes(0)) return content;
  const text = content.toString("utf8");
  /* Invalid UTF-8 (a binary file without NUL bytes) keeps its bytes too. */
  if (Buffer.byteLength(text, "utf8") !== content.length) return content;
  if (!text.includes("\r\n")) return content;
  return Buffer.from(text.replace(/\r\n/gu, "\n"), "utf8");
}

/** Deterministic directory hash: sorted relative paths + bytes, text with LF. */
export function hashSkillDir(directory) {
  return hashSkillDirWith(directory, true);
}

/**
 * Hash of the same directory with raw line endings. Copies installed by kits
 * before EOL normalisation carry this hash in their marker/state/baseline, so
 * sync recognises them as kit content instead of reporting a fake user edit.
 */
export function hashSkillDirRaw(directory) {
  return hashSkillDirWith(directory, false);
}

function hashSkillDirWith(directory, normalizeLineEndings) {
  const hash = crypto.createHash("sha256");
  let files = 0;
  let bytes = 0;
  const walk = (current, relative) => {
    let entries;
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((left, right) => (left.name < right.name ? -1 : left.name > right.name ? 1 : 0));
    for (const entry of entries) {
      if (SKIP_FILES.has(entry.name)) continue;
      const full = path.join(current, entry.name);
      const rel = relative.length > 0 ? `${relative}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (entry.name === "node_modules" || entry.name === ".git") continue;
        walk(full, rel);
        continue;
      }
      if (!entry.isFile()) continue;
      try {
        const content = fs.readFileSync(full);
        const payload = normalizeLineEndings ? normalizeEol(content) : content;
        hash.update(rel);
        hash.update("\0");
        hash.update(String(payload.length));
        hash.update("\0");
        hash.update(payload);
        files += 1;
        bytes += payload.length;
      } catch {
        /* unreadable file: ignore, the hash stays stable */
      }
    }
  };
  walk(directory, "");
  return { hash: hash.digest("hex"), files, bytes };
}

export function readManifest(packageRoot) {
  try {
    const parsed = JSON.parse(fs.readFileSync(path.join(packageRoot, "skills", "manifest.json"), "utf8"));
    return parsed && parsed.schema === SKILLS_SYNC_SCHEMA && parsed.skills ? parsed : null;
  } catch {
    return null;
  }
}

export function readBaseline(packageRoot) {
  try {
    const parsed = JSON.parse(fs.readFileSync(path.join(packageRoot, "skills-baseline.json"), "utf8"));
    return parsed && parsed.versions ? parsed.versions : {};
  } catch {
    return {};
  }
}

/**
 * Provenance marker written into every skill the kit installs. It records the
 * source hash, so the next sync can tell "kit copy, possibly from a version the
 * baseline does not know" (safe to update) from "user edit" (never overwritten).
 * The marker is excluded from the directory hash.
 */
export function readSkillMarker(directory) {
  try {
    const parsed = JSON.parse(fs.readFileSync(path.join(directory, MARKER_FILE), "utf8"));
    return parsed && parsed.schema === SKILLS_SYNC_SCHEMA && typeof parsed.hash === "string" ? parsed : null;
  } catch {
    return null;
  }
}

export function writeSkillMarker(directory, hash, kitVersion) {
  try {
    fs.writeFileSync(
      path.join(directory, MARKER_FILE),
      `${JSON.stringify({ schema: SKILLS_SYNC_SCHEMA, hash, kitVersion, installedAt: new Date().toISOString() }, null, 2)}\n`,
      "utf8",
    );
  } catch {
    /* provenance is best effort: an unwritable marker must not fail a sync */
  }
}

export function loadSkillState(target) {
  try {
    const parsed = JSON.parse(fs.readFileSync(path.join(target, STATE_FILE), "utf8"));
    if (!parsed || parsed.schema !== SKILLS_SYNC_SCHEMA) return emptyState();
    return {
      ...emptyState(),
      ...parsed,
      skills: parsed.skills && typeof parsed.skills === "object" ? parsed.skills : {},
      conflicts: parsed.conflicts && typeof parsed.conflicts === "object" ? parsed.conflicts : {},
    };
  } catch {
    return emptyState();
  }
}

function emptyState() {
  return { schema: SKILLS_SYNC_SCHEMA, kitVersion: "", updatedAt: "", skills: {}, conflicts: {} };
}

function writeAtomic(file, text) {
  const temp = `${file}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(temp, text, "utf8");
  fs.renameSync(temp, file);
}

export function saveSkillState(target, state) {
  try {
    fs.mkdirSync(target, { recursive: true });
    writeAtomic(path.join(target, STATE_FILE), `${JSON.stringify(state, null, 2)}\n`);
  } catch {
    /* state is an optimization; a failed write must not break skills */
  }
}

function copySkill(source, destination) {
  const parent = path.dirname(destination);
  fs.mkdirSync(parent, { recursive: true });
  const temp = path.join(parent, `.${path.basename(destination)}.kit-tmp-${process.pid}-${Date.now()}`);
  fs.rmSync(temp, { recursive: true, force: true });
  try {
    fs.cpSync(source, temp, { recursive: true });
  } catch (error) {
    fs.rmSync(temp, { recursive: true, force: true });
    throw error;
  }
  return temp;
}

function sleepSync(ms) {
  /* Atomics.wait is a synchronous sleep in Node (browsers forbid it). */
  try {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
  } catch {
    /* no SharedArrayBuffer: fall through to a tight retry loop */
  }
}

/**
 * Windows refuses a directory rename while a freshly written copy is still
 * being scanned by the indexer or an antivirus (EPERM/EBUSY). A short retry
 * turns that transient failure into a normal update instead of a failed start.
 */
function renameWithRetry(from, to) {
  const retryable = new Set(["EPERM", "EBUSY", "EACCES", "ENOTEMPTY"]);
  let lastError;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    try {
      fs.renameSync(from, to);
      return;
    } catch (error) {
      lastError = error;
      if (!retryable.has(error?.code)) throw error;
      sleepSync(20 * (attempt + 1));
    }
  }
  throw lastError;
}

function moveWithBackup(target, source, name) {
  const hadTarget = fs.existsSync(target);
  let backup = null;
  if (hadTarget) {
    const backupRoot = path.join(path.dirname(target), BACKUP_DIR, "skills");
    fs.mkdirSync(backupRoot, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/gu, "-");
    backup = path.join(backupRoot, `${name}-${stamp}`);
    renameWithRetry(target, backup);
  }
  try {
    renameWithRetry(source, target);
  } catch (error) {
    if (backup && !fs.existsSync(target)) {
      try { renameWithRetry(backup, target); } catch { /* best effort */ }
    }
    throw error;
  }
  return backup;
}

/**
 * Synchronise bundled skills into `target`.
 * @returns {{added:string[],updated:string[],adopted:string[],kept:string[],conflicts:string[],removed:string[],state:object}}
 */
export function syncSkills({ source, target, kitVersion, manifest, baseline, force = false, logger } = {}) {
  const result = { added: [], updated: [], adopted: [], kept: [], conflicts: [], removed: [], state: emptyState() };
  if (typeof source !== "string" || typeof target !== "string" || !fs.existsSync(source)) return result;
  fs.mkdirSync(target, { recursive: true });
  const state = loadSkillState(target);
  state.kitVersion = kitVersion ?? state.kitVersion;
  state.updatedAt = new Date().toISOString();
  state.schema = SKILLS_SYNC_SCHEMA;
  const knownBaselines = new Map();
  for (const version of Object.values(baseline ?? {})) {
    for (const [name, value] of Object.entries(version ?? {})) {
      if (!knownBaselines.has(name)) knownBaselines.set(name, new Set());
      /* A version may hold an array when the git tree and the published
       * tarball drifted; both hashes are legitimate kit content. */
      for (const hash of Array.isArray(value) ? value : [value]) knownBaselines.get(name).add(hash);
    }
  }
  const bundled = [];
  for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
    if (entry.isDirectory()) bundled.push(entry.name);
  }
  bundled.sort();

  for (const name of bundled) {
    const sourceDir = path.join(source, name);
    const targetDir = path.join(target, name);
    const sourceInfo = hashSkillDir(sourceDir);
    const manifestHash = manifest?.skills?.[name]?.hash;
    const sourceHash = sourceInfo.hash;
    const targetExists = fs.existsSync(targetDir);
    const entry = state.skills[name];
    const targetHash = targetExists ? hashSkillDir(targetDir).hash : "";
    /* Kits before the EOL fix hashed raw bytes; match their records too, so an
     * old Windows copy heals instead of being reported as a user edit. */
    const rawTargetHash = targetExists ? hashSkillDirRaw(targetDir).hash : "";
    const marker = targetExists ? readSkillMarker(targetDir) : null;

    if (!targetExists) {
      const temp = copySkill(sourceDir, targetDir);
      moveWithBackup(targetDir, temp, name);
      writeSkillMarker(targetDir, sourceHash, state.kitVersion);
      state.skills[name] = { hash: sourceHash, updatedAt: state.updatedAt, kitVersion: state.kitVersion };
      delete state.conflicts[name];
      result.added.push(name);
      continue;
    }
    if (targetHash === sourceHash || (manifestHash && targetHash === manifestHash && sourceHash === manifestHash)) {
      state.skills[name] = { hash: sourceHash, updatedAt: entry?.updatedAt ?? state.updatedAt, kitVersion: state.kitVersion };
      delete state.conflicts[name];
      if (!marker || marker.hash !== sourceHash) writeSkillMarker(targetDir, sourceHash, state.kitVersion);
      if (!entry) result.adopted.push(name);
      continue;
    }
    /* The kit installed this copy itself and nobody touched it since: its
     * version may be missing from the baseline, but the content is still the
     * kit's, not a user edit. */
    const unchangedSinceSync =
      Boolean(entry && (entry.hash === targetHash || entry.hash === rawTargetHash)) ||
      Boolean(marker && (marker.hash === targetHash || marker.hash === rawTargetHash));
    /* Matching any released version makes the copy kit content, not a user
     * edit. The backup in moveWithBackup keeps an intentional revert
     * recoverable even though the file itself is replaced. */
    const knownBaseline = Boolean(knownBaselines.get(name)?.has(targetHash) || knownBaselines.get(name)?.has(rawTargetHash));
    if (force || unchangedSinceSync || knownBaseline) {
      const temp = copySkill(sourceDir, targetDir);
      moveWithBackup(targetDir, temp, name);
      writeSkillMarker(targetDir, sourceHash, state.kitVersion);
      state.skills[name] = { hash: sourceHash, updatedAt: state.updatedAt, kitVersion: state.kitVersion };
      delete state.conflicts[name];
      result.updated.push(name);
      continue;
    }
    state.conflicts[name] = {
      reason: entry ? "modified-since-last-sync" : "modified-unknown-base",
      hash: targetHash,
      at: state.updatedAt,
    };
    result.kept.push(name);
    result.conflicts.push(name);
  }

  /* Skills removed from the bundle are never deleted: they may be user-owned. */
  for (const name of Object.keys(state.skills)) {
    if (!bundled.includes(name) && fs.existsSync(path.join(target, name))) result.removed.push(name);
  }

  /* A conflict record for a skill the bundle no longer ships can never be
   * resolved by a later sync, so it would keep the profile "conflicted"
   * forever. Drop such stale records. */
  for (const name of Object.keys(state.conflicts)) {
    if (!bundled.includes(name)) delete state.conflicts[name];
  }

  saveSkillState(target, state);
  result.state = state;
  if (result.added.length + result.updated.length > 0) {
    logger?.info?.(`[dsh-desktop-kit] skills: +${result.added.length} ~${result.updated.length}, conflicts ${result.conflicts.length}`);
  }
  return result;
}

export function kitManifestSummary(manifest) {
  if (!manifest?.skills) return { count: 0, bytes: 0 };
  const values = Object.values(manifest.skills);
  return { count: values.length, bytes: values.reduce((sum, skill) => sum + (Number(skill.bytes) || 0), 0) };
}
