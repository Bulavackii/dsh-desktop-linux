/**
 * Durable, bounded transcripts for background project agents.
 *
 * A live child session is authoritative while it exists. When the run finishes
 * we persist a redacted snapshot so the Agents UI still has a transcript after
 * a DSH restart or session disposal.
 */
import fs from "node:fs";
import path from "node:path";
import { redact } from "./runs.js";

const LIMIT = 80;
const TEXT_LIMIT = 4_000;

function textOf(content) {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return String(content?.text ?? "");
  return content.map((block) => {
    if (block?.type === "text") return block.text ?? "";
    if (block?.type === "tool-call") return `→ ${block.name}(${block.arguments ?? ""})`;
    if (block?.type === "image") return "[image]";
    return "";
  }).filter(Boolean).join("\n");
}

export function transcriptPath(projectRoot, runId) {
  return path.join(projectRoot, ".dsh", "agents", "transcripts", `${String(runId)}.json`);
}

export function extractTranscript(session) {
  const events = typeof session?.ownEvents === "function" ? session.ownEvents() : [];
  const entries = [];
  for (const event of events) {
    const data = event?.data ?? {};
    if (event.type === "user/message" || event.type === "assistant/message") {
      const text = textOf(data.message?.content ?? data.content).trim();
      if (text) entries.push({ role: event.type === "user/message" ? "user" : "assistant", text: text.slice(0, TEXT_LIMIT) });
    } else if (event.type === "tool/call") {
      entries.push({ role: "tool", text: `${data.name}(${String(data.arguments ?? "").slice(0, 500)})` });
    } else if (event.type === "tool/result") {
      const text = textOf(data.message?.content ?? data.content).trim();
      if (text) entries.push({ role: data.error ? "error" : "tool-result", text: text.slice(0, 2_000) });
    }
  }
  return entries.slice(-LIMIT).map((entry) => ({ ...entry, text: redact(entry.text) }));
}

export function saveTranscript(projectRoot, runId, session) {
  const entries = extractTranscript(session);
  if (entries.length === 0) return null;
  const file = transcriptPath(projectRoot, runId);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temp, `${JSON.stringify({ runId: String(runId), savedAt: new Date().toISOString(), entries }, null, 2)}\n`, { mode: 0o600, encoding: "utf8" });
  fs.renameSync(temp, file);
  return { file, count: entries.length };
}

export function loadTranscript(projectRoot, runId) {
  try {
    const parsed = JSON.parse(fs.readFileSync(transcriptPath(projectRoot, runId), "utf8"));
    return Array.isArray(parsed.entries) ? { savedAt: parsed.savedAt ?? "", entries: parsed.entries } : null;
  } catch {
    return null;
  }
}
