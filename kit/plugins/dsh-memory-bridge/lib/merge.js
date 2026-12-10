/**
 * dsh-memory-bridge — safe merge decisions.
 *
 * Rules (v1), deliberately conservative:
 *  - a remote version is accepted wholesale only when the local file did not
 *    change since the last synchronised state (`sha256(local) === base[path]`),
 *    when the local file is still a fresh project template, or when it is missing;
 *  - journals are merged additively: remote entries never overwrite local ones;
 *  - any other concurrent change is a conflict: local stays, remote goes to
 *    `incoming/` and the conflict report — never guessed.
 */

import { SECTION_FILES, JOURNAL_FILE, sha256, stripAutoScan, isTemplateContent } from "./bridge.js";

const JOURNAL_HEADER = /^#{2,3}\s+(\d{4})-(\d{2})-(\d{2})(?:\s+(\d{2}):(\d{2}))?/u;

function normaliseHeader(header) {
  return String(header ?? "").replace(/\s+/gu, " ").trim();
}

function normaliseBody(body) {
  return String(body ?? "")
    .replace(/\r\n/gu, "\n")
    .replace(/[ \t]+$/gmu, "")
    .trim();
}

function entryTime(header) {
  const match = JOURNAL_HEADER.exec(String(header ?? ""));
  if (!match) return 0;
  return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), Number(match[4] ?? 0), Number(match[5] ?? 0));
}

/**
 * Split a journal file into a leading head and entries.
 * Supports both formats used by the kit:
 *   `## YYYY-MM-DD — title`      (manual records from the skill template)
 *   `### YYYY-MM-DD HH:MM · ...` (automatic records written by project-memory)
 * @returns {{head:string, entries:Array<{header:string, body:string, raw:string, key:string, time:number}>}}
 */
export function splitJournal(text) {
  const value = String(text ?? "");
  if (value.trim().length === 0) return { head: "", entries: [] };
  const headLines = [];
  const entries = [];
  let current;
  for (const line of value.split(/\r?\n/u)) {
    if (JOURNAL_HEADER.test(line)) {
      if (current) entries.push(current);
      current = { header: line.trimEnd(), body: [] };
      continue;
    }
    if (current) current.body.push(line);
    else headLines.push(line);
  }
  if (current) entries.push(current);
  return {
    head: normaliseBody(headLines.join("\n")),
    entries: entries.map(({ header, body }) => {
      const bodyText = normaliseBody(body.join("\n"));
      const raw = `${normaliseHeader(header)}\n${bodyText}`.trimEnd();
      return {
        header: normaliseHeader(header),
        body: bodyText,
        raw,
        key: sha256(`${normaliseHeader(header)}\n${bodyText}`),
        time: entryTime(header),
      };
    }),
  };
}

/**
 * Additive journal merge: local entries win, remote-only entries are inserted.
 * @returns {{text:string, added:number, conflicts:Array<{header:string, remote:string}>}}
 */
export function mergeJournal(localText, remoteText) {
  const local = splitJournal(localText);
  const remote = splitJournal(remoteText);
  const known = new Set(local.entries.map((entry) => entry.key));
  const added = [];
  const conflicts = [];
  const byHeader = new Map(local.entries.map((entry) => [entry.header, entry]));
  for (const entry of remote.entries) {
    const twin = byHeader.get(entry.header);
    if (twin !== undefined && twin.key !== entry.key) {
      conflicts.push({ header: entry.header, remote: entry.raw });
      continue;
    }
    if (known.has(entry.key)) continue;
    known.add(entry.key);
    added.push(entry);
  }
  const merged = [...local.entries, ...added].sort((left, right) => {
    if (left.time !== right.time) return left.time - right.time;
    return left.header.localeCompare(right.header, "ru");
  });
  const pieces = [];
  if (local.head.length > 0) pieces.push(local.head);
  else if (remote.head.length > 0) pieces.push(remote.head);
  for (const entry of merged) pieces.push(entry.raw);
  return {
    text: `${pieces.join("\n\n").trimEnd()}\n`,
    added: added.length,
    conflicts,
  };
}

/**
 * Decide what to do with every file present on either side.
 *
 * A remote version is accepted wholesale only when the remote bundle says it
 * changed from the same base the local machine last synchronised with
 * (`remote.files[].base === localBase[path]`). This blocks a stale machine from
 * rolling a newer local file back while still allowing fast-forward.
 *
 * @param {{localContent:Map<string,string>, remoteContent:Map<string,string>,
 *          baseHashes:Record<string,string>|Map<string,string>,
 *          remoteBases?:Record<string,string|null>|Map<string,string|null>,
 *          force?:boolean}} input
 * @returns {Array<{path:string, action:'none'|'take-remote'|'journal'|'conflict',
 *                  local?:string, remote?:string, reason:string, force?:boolean}>}
 */
export function decideSync({ localContent, remoteContent, baseHashes, remoteBases, force = false }) {
  const base = baseHashes instanceof Map ? baseHashes : new Map(Object.entries(baseHashes ?? {}));
  const remoteBaseMap = remoteBases instanceof Map ? remoteBases : new Map(Object.entries(remoteBases ?? {}));
  const paths = new Set([...localContent.keys(), ...remoteContent.keys()]);
  const decisions = [];
  for (const relativePath of [...paths].sort()) {
    const remote = remoteContent.get(relativePath);
    if (remote === undefined) {
      // A remote bundle without this file is not a deletion request: keep local.
      decisions.push({ path: relativePath, action: "none", reason: "только локальный файл" });
      continue;
    }
    const local = localContent.get(relativePath);
    if (local === undefined) {
      decisions.push({ path: relativePath, action: "take-remote", remote, reason: "локального файла нет" });
      continue;
    }
    if (local === remote) {
      decisions.push({ path: relativePath, action: "none", reason: "совпадает" });
      continue;
    }
    const isJournal = JOURNAL_FILE.test(relativePath);
    if (isJournal) {
      decisions.push({ path: relativePath, action: "journal", local, remote, reason: "аддитивное слияние журнала" });
      continue;
    }
    const knownHash = base.get(relativePath);
    const remoteBase = remoteBaseMap.get(relativePath) ?? null;
    const localHash = sha256(local);
    if (force) {
      decisions.push({ path: relativePath, action: "take-remote", local, remote, force: true, reason: "принудительный импорт (--force)" });
      continue;
    }
    if (isTemplateContent(local) && (knownHash === undefined || knownHash === localHash)) {
      decisions.push({ path: relativePath, action: "take-remote", local, remote, reason: "локальный файл — шаблон проекта" });
      continue;
    }
    const remoteHash = sha256(remote);
    if (knownHash !== undefined && remoteBase !== null && remoteBase === knownHash) {
      if (localHash === knownHash) {
        decisions.push({ path: relativePath, action: "take-remote", local, remote, reason: "локально не менялось, чужая версия из той же базы" });
        continue;
      }
      if (remoteHash === knownHash) {
        decisions.push({ path: relativePath, action: "none", reason: "чужая версия не менялась" });
        continue;
      }
      decisions.push({ path: relativePath, action: "conflict", local, remote, reason: "обе стороны менялись от одной базы" });
      continue;
    }
    if (knownHash === undefined) {
      decisions.push({ path: relativePath, action: "conflict", local, remote, reason: "нет общей базы для безопасного слияния" });
      continue;
    }
    if (remoteBase !== null && remoteBase !== knownHash) {
      decisions.push({ path: relativePath, action: "conflict", local, remote, reason: "чужая версия происходит из другой базы" });
      continue;
    }
    decisions.push({ path: relativePath, action: "conflict", local, remote, reason: "обе стороны менялись" });
  }
  return decisions;
}

/**
 * Compose the local file text after accepting a remote version of a section:
 * the remote manual content plus the local AUTO-SCAN blocks (local scanner
 * results are machine-specific and never travel between machines).
 */
export function composeSectionFromRemote(remoteText, localRawText) {
  const manual = stripAutoScan(remoteText);
  const blockMatch = String(localRawText ?? "").match(/<!--\s*AUTO-SCAN:START[^>]*-->[\s\S]*?<!--\s*AUTO-SCAN:END\s*-->/gu) ?? [];
  const blocks = blockMatch.slice(0, 4);
  const parts = [manual.trim()];
  for (const block of blocks) parts.push(block.trim());
  return `${parts.filter((part) => part.length > 0).join("\n\n")}\n`;
}

/** Content that actually travels: sections lose AUTO-SCAN blocks, journals keep everything. */
export function syncableText(relativePath, rawText) {
  const redacted = String(rawText ?? "");
  return SECTION_FILES.includes(relativePath) ? stripAutoScan(redacted) : redacted;
}
