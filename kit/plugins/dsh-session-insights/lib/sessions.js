/**
 * Local, read-only access to DSH session transcripts.
 *
 * Session files are concatenated zstd frames with newline-delimited JSON
 * events (`session.v4.jsonl.zstd`). Node's zstd stream stops after the first
 * frame, so the file is split frame-by-frame and each frame is decompressed
 * separately. Nothing here is uploaded; snippets are redacted and home paths
 * are printed as %DSH_HOME%.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";

const MAGIC = 0xfd2fb528;

export function hasZstd() {
  return typeof zlib.zstdDecompressSync === "function" && typeof zlib.zstdCompressSync === "function";
}
export function sessionsRoot(home = process.env.DSH_HOME || path.join(os.homedir(), ".dsh")) {
  return path.join(home, "sessions");
}

function frameEnd(buffer, offset) {
  if (offset + 4 > buffer.length) return -1;
  if (buffer.readUInt32LE(offset) !== MAGIC) return -1;
  let p = offset + 4;
  const descriptor = buffer[p++];
  const fcs = (descriptor >> 6) & 3;
  const single = (descriptor >> 5) & 1;
  const checksum = (descriptor >> 2) & 1;
  const dict = descriptor & 3;
  if (!single) p += 1;
  p += [0, 1, 2, 4][dict];
  p += fcs === 0 ? (single ? 1 : 0) : [0, 2, 4, 8][fcs];
  for (;;) {
    if (p + 3 > buffer.length) return -1;
    const header = buffer[p] | (buffer[p + 1] << 8) | (buffer[p + 2] << 16);
    p += 3;
    const last = header & 1;
    const type = (header >> 1) & 3;
    const size = (header >> 3) & 0x1fffff;
    if (type === 0 || type === 2) p += size;
    else if (type === 1) p += 1;
    else return -1;
    if (last) break;
  }
  if (checksum) p += 4;
  return p <= buffer.length ? p : -1;
}

/** Iterate events of one session file. Return false from onEvent to stop. */
export function forEachEvent(file, onEvent) {
  const buffer = fs.readFileSync(file);
  let offset = 0;
  let carry = "";
  while (offset < buffer.length) {
    const end = frameEnd(buffer, offset);
    if (end < 0) break;
    let chunk;
    try {
      chunk = zlib.zstdDecompressSync(buffer.subarray(offset, end)).toString("utf8");
    } catch {
      offset = end;
      continue;
    }
    offset = end;
    const lines = (carry + chunk).split("\n");
    carry = lines.pop() ?? "";
    for (const line of lines) {
      if (!line.trim()) continue;
      let event;
      try {
        event = JSON.parse(line);
      } catch {
        continue;
      }
      if (onEvent(event) === false) return;
    }
  }
  if (carry.trim()) {
    try {
      onEvent(JSON.parse(carry));
    } catch {
      /* partial line at EOF */
    }
  }
}

export function walkSessionFiles(root) {
  const files = [];
  const walk = (directory) => {
    let entries = [];
    try {
      entries = fs.readdirSync(directory, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(directory, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name === "session.v4.jsonl.zstd") files.push(full);
    }
  };
  walk(root);
  return files.sort((left, right) => {
    const a = fs.statSync(left, { throwIfNoEntry: false })?.mtimeMs ?? 0;
    const b = fs.statSync(right, { throwIfNoEntry: false })?.mtimeMs ?? 0;
    return b - a;
  });
}

export function sessionHeader(file) {
  let header = null;
  forEachEvent(file, (event) => {
    if (event.type === "session") {
      header = event;
      return false;
    }
    return undefined;
  });
  return header;
}

export function redact(text, home) {
  let value = String(text ?? "");
  if (home) {
    const variants = new Set([path.resolve(home), path.resolve(home).replace(/\\/gu, "/"), path.resolve(home).replace(/\//gu, "\\")]);
    for (const variant of variants) {
      if (!variant) continue;
      value = value.split(variant).join("%DSH_HOME%");
    }
  }
  return value
    .replace(/\b(?:sk|ghp|gho|ghu|ghs|github_pat|xox[baprs])[-_][A-Za-z0-9_-]{12,}\b/gu, "[redacted]")
    .replace(/\bBearer\s+[A-Za-z0-9._=-]{16,}\b/gu, "Bearer [redacted]")
    .replace(/\b[A-Za-z0-9+/=]{48,}\b/gu, "[redacted]")
    .replace(/\b\d{8,}:[A-Za-z0-9_-]{30,}\b/gu, "[redacted]");
}

function extractText(event) {
  const parts = [];
  const push = (content) => {
    if (!Array.isArray(content)) return;
    for (const part of content) {
      if (part?.type === "text" && typeof part.text === "string") parts.push(part.text);
    }
  };
  if (event.type === "user/message") push(event.data?.content);
  else if (event.type === "assistant/message") push(event.data?.message?.content);
  else if (event.type === "tool/result") push(event.data?.message?.content);
  return parts.join("\n");
}

function clip(text, max = 260) {
  const single = String(text ?? "").replace(/\s+/gu, " ").trim();
  return single.length <= max ? single : `${single.slice(0, max)}…`;
}

function isToolError(event) {
  return event.type === "tool/result" && event.data?.message?.isError === true;
}

export function searchSessions({ home, query, limit = 20, days = 90, cwd = "", includeSubagents = false } = {}) {
  const root = sessionsRoot(home);
  if (!hasZstd()) return { ok: false, error: "zstd is unavailable: Node >= 22.15 is required", text: "session_insights: zstd недоступен (нужен Node >= 22.15)" };
  const needle = String(query ?? "").trim();
  if (needle.length < 2) return { ok: false, error: "query is required", text: "session_insights search: нужен query (2+ символа)" };
  const since = Date.now() - Math.max(1, days) * 86_400_000;
  const lower = needle.toLowerCase();
  const results = [];
  for (const file of walkSessionFiles(root)) {
    if (results.length >= limit) break;
    const header = sessionHeader(file);
    if (!header || (header.createdAt ?? 0) < since) continue;
    if (!includeSubagents && (header.origin === "subagent" || (header.delegationDepth ?? 0) > 0)) continue;
    if (cwd && header.cwd && !String(header.cwd).toLowerCase().startsWith(String(cwd).toLowerCase())) continue;
    forEachEvent(file, (event) => {
      if (results.length >= limit) return false;
      if (!["user/message", "assistant/message", "tool/result"].includes(event.type)) return undefined;
      const text = extractText(event);
      if (text.length === 0 || !text.toLowerCase().includes(lower)) return undefined;
      const index = text.toLowerCase().indexOf(lower);
      results.push({
        sessionId: header.id,
        cwd: header.cwd,
        date: new Date(header.createdAt ?? event.time ?? Date.now()).toISOString().slice(0, 10),
        origin: header.origin ?? "user",
        role: event.type === "user/message" ? "user" : event.type === "assistant/message" ? "assistant" : "tool",
        snippet: clip(redact(text.slice(Math.max(0, index - 120), index + 260), home), 320),
      });
      return undefined;
    });
  }
  const text = results.length === 0
    ? `Совпадений по «${needle}» за ${days} дн. не найдено.`
    : [`Найдено ${results.length} (лимит ${limit}) по «${needle}»:`, ...results.map((item) => `- ${item.date} · ${item.role} · ${item.sessionId.slice(0, 18)}…\n  ${item.snippet}`)].join("\n");
  return { ok: true, query: needle, count: results.length, results, text };
}

const DESIGN_RE = /премиальн|дизайн|отступ|ширин|адаптив|плитк|единообраз|вёрстк|верстк|как на главной/iu;
const ASK_PATTERNS = {
  design: DESIGN_RE,
  browser_qa: /browser_qa|browser qa|скриншот|audit|overflow|a11y|доступност/iu,
  memory: /памят|memory|досье|синхрон|перенос профил/iu,
  agents: /субагент|subagent|роль|роли|рой|swarm|allowlist/iu,
  kit: /dsh-desktop-kit|\bkit\b|плагин|навык|skill|скилл/iu,
  context: /контекст|сжат|компакт|compact|токен|429|лимит/iu,
};

function normalizeError(text) {
  return clip(
    String(text ?? "")
      .replace(/[0-9a-f]{8,}/giu, "<id>")
      .replace(/\d{3,}/gu, "<n>")
      .replace(/C:\\[^\s"']{5,120}/gu, "<path>"),
    150,
  );
}

export function digestSessions({ home, days = 30, cwd = "", maxUserExamples = 12 } = {}) {
  const root = sessionsRoot(home);
  if (!hasZstd()) return { ok: false, error: "zstd is unavailable: Node >= 22.15 is required", text: "session_insights: zstd недоступен (нужен Node >= 22.15)" };
  const since = Date.now() - Math.max(1, days) * 86_400_000;
  const stats = {
    sessions: 0, humanSessions: 0, subagentSessions: 0, turns: 0, toolCalls: 0, toolErrors: 0,
    tools: new Map(), errors: new Map(), asks: new Map(), userExamples: [],
    designAsks: 0, allowlistErrors: 0, visionErrors: 0, jsonErrors: 0, checkpointErrors: 0,
  };
  const calls = new Map();
  for (const file of walkSessionFiles(root)) {
    const header = sessionHeader(file);
    if (!header || (header.createdAt ?? 0) < since) continue;
    if (cwd && header.cwd && !String(header.cwd).toLowerCase().startsWith(String(cwd).toLowerCase())) continue;
    const human = header.origin !== "subagent" && (header.delegationDepth ?? 0) === 0;
    stats.sessions += 1;
    if (human) stats.humanSessions += 1;
    else stats.subagentSessions += 1;
    calls.clear();
    forEachEvent(file, (event) => {
      if (event.type === "turn/start") stats.turns += 1;
      if (event.type === "tool/call") {
        const name = event.data?.name ?? "unknown";
        calls.set(event.data?.callId, name);
        stats.toolCalls += 1;
        stats.tools.set(name, (stats.tools.get(name) ?? 0) + 1);
      }
      if (event.type === "user/message" && human) {
        const text = extractText(event);
        if (!text) return undefined;
        for (const [name, re] of Object.entries(ASK_PATTERNS)) {
          if (re.test(text)) stats.asks.set(name, (stats.asks.get(name) ?? 0) + 1);
        }
        if (DESIGN_RE.test(text)) stats.designAsks += 1;
        const key = clip(text, 90);
        stats.asks.set(`ask:${key}`, (stats.asks.get(`ask:${key}`) ?? 0) + 1);
        if (stats.userExamples.length < maxUserExamples && text.length > 8) {
          stats.userExamples.push({ date: new Date(header.createdAt ?? event.time ?? Date.now()).toISOString().slice(0, 10), text: clip(redact(text, home), 220) });
        }
      }
      if (event.type === "tool/result" && event.data?.message?.isError === true) {
        stats.toolErrors += 1;
        const tool = calls.get(event.data?.callId) ?? "unknown";
        const text = extractText(event);
        const cluster = `${tool}: ${normalizeError(text)}`;
        stats.errors.set(cluster, (stats.errors.get(cluster) ?? 0) + 1);
        if (/allowlist/iu.test(text)) stats.allowlistErrors += 1;
        if (/does not declare image input|as an image/iu.test(text)) stats.visionErrors += 1;
        if (/invalid output|lossless JSON/iu.test(text)) stats.jsonErrors += 1;
        if (/git rev-parse|not a git repository/iu.test(text)) stats.checkpointErrors += 1;
      }
      return undefined;
    });
  }
  const top = (map, count) => [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, count);
  const lines = [
    `# Сводка по чатам DSH за ${days} дн.`,
    "",
    `Сессий: **${stats.sessions}** (человеческих ${stats.humanSessions}, субагентских ${stats.subagentSessions}); ходов ${stats.turns}; вызовов инструментов ${stats.toolCalls}; ошибок ${stats.toolErrors}.`,
    "",
    "## Ошибки",
    ...(stats.toolErrors === 0 ? ["Ошибок нет."] : top(stats.errors, 8).map(([text, count]) => `- ${count}× ${text}`)),
    "",
    `Сигналы: allowlist ${stats.allowlistErrors}, vision/read_image ${stats.visionErrors}, lossless-JSON ${stats.jsonErrors}, checkpoint non-git ${stats.checkpointErrors}.`,
    "",
    "## Инструменты",
    top(stats.tools, 8).map(([name, count]) => `- ${name}: ${count}`).join("\n") || "- нет",
    "",
    "## Темы запросов",
    ["design", "browser_qa", "memory", "agents", "kit", "context"].map((name) => `- ${name}: ${stats.asks.get(name) ?? 0}`).join("\n"),
    "",
    `Повторяющихся дизайн-запросов: **${stats.designAsks}**.`,
    "",
    "## Последние запросы пользователя",
    ...(stats.userExamples.length === 0 ? ["Нет."] : stats.userExamples.map((item) => `- ${item.date}: ${item.text}`)),
    "",
    "## Топ повторяющихся коротких запросов",
    ...top(new Map([...stats.asks.entries()].filter(([key]) => key.startsWith("ask:"))), 8).map(([key, count]) => `- ${count}× «${key.slice(4)}»`),
  ];
  return { ok: true, stats: { sessions: stats.sessions, humanSessions: stats.humanSessions, subagentSessions: stats.subagentSessions, turns: stats.turns, toolCalls: stats.toolCalls, toolErrors: stats.toolErrors, designAsks: stats.designAsks, allowlistErrors: stats.allowlistErrors, visionErrors: stats.visionErrors }, text: lines.join("\n") };
}

export function listSessions({ home, days = 30, limit = 30 } = {}) {
  if (!hasZstd()) return { ok: false, error: "zstd is unavailable: Node >= 22.15 is required", text: "session_insights: zstd недоступен (нужен Node >= 22.15)" };
  const since = Date.now() - Math.max(1, days) * 86_400_000;
  const rows = [];
  for (const file of walkSessionFiles(sessionsRoot(home))) {
    if (rows.length >= limit) break;
    const header = sessionHeader(file);
    if (!header || (header.createdAt ?? 0) < since) continue;
    rows.push({
      id: header.id,
      date: new Date(header.createdAt ?? Date.now()).toISOString().slice(0, 10),
      cwd: header.cwd,
      origin: header.origin ?? "user",
      preset: header.agentPreset ?? null,
    });
  }
  return { ok: true, count: rows.length, sessions: rows, text: rows.length === 0 ? "Сессий нет." : rows.map((row) => `- ${row.date} · ${row.origin} · ${row.id.slice(0, 20)}… · ${row.cwd ?? "?"}`).join("\n") };
}
