import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";

import { digestSessions, listSessions, searchSessions } from "../plugins/dsh-session-insights/lib/sessions.js";

if (typeof zlib.zstdCompressSync !== "function" || typeof zlib.zstdDecompressSync !== "function") {
  console.log("session-insights tests: skipped (zstd needs Node >= 22.15)");
  process.exit(0);
}

const home = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-session-insights-"));
const sessionDir = path.join(home, "sessions", "ws", "session-test");
fs.mkdirSync(sessionDir, { recursive: true });
const frame = (events) => zlib.zstdCompressSync(Buffer.from(`${events.map((event) => JSON.stringify(event)).join("\n")}\n`, "utf8"));
const header = { type: "session", version: 4, id: "session-test", createdAt: Date.now(), cwd: "C:\\work\\demo", origin: "user", delegationDepth: 0, agentPreset: "standard" };
const first = frame([
  header,
  { type: "turn/start", seq: 1, data: { turn: 1 } },
  { type: "user/message", seq: 2, data: { content: [{ type: "text", text: "Нужно поправить отступы и ширину на главной" }] } },
  { type: "assistant/message", seq: 3, data: { message: { content: [{ type: "text", text: "Проверю страницу" }] } } },
]);
const second = frame([
  { type: "tool/result", seq: 4, data: { message: { role: "tool", isError: true, content: [{ type: "text", text: "Error: old_string was not found in \"a.blade.php\"" }] } } },
  { type: "user/message", seq: 5, data: { content: [{ type: "text", text: "секрет sk-abcdefghijklmnopqrstuvwx и проанализируй все чаты" }] } },
]);
fs.writeFileSync(path.join(sessionDir, "session.v4.jsonl.zstd"), Buffer.concat([first, second]));

const found = searchSessions({ home, query: "отступы", days: 30, limit: 5 });
assert.equal(found.ok, true);
assert.equal(found.count, 1);
assert.equal(found.results[0].sessionId, "session-test");
assert.match(found.results[0].snippet, /отступы/u);

const digest = digestSessions({ home, days: 30 });
assert.equal(digest.ok, true);
assert.equal(digest.stats.humanSessions, 1);
assert.equal(digest.stats.turns, 1);
assert.equal(digest.stats.toolErrors, 1);
assert.ok(digest.stats.designAsks >= 1);
assert.match(digest.text, /old_string/u);
assert.match(digest.text, /отступ/u);

const list = listSessions({ home, days: 30 });
assert.equal(list.count, 1);
assert.equal(list.sessions[0].id, "session-test");

const secretSearch = searchSessions({ home, query: "секрет", days: 30, limit: 5 });
assert.equal(secretSearch.ok, true);
assert.equal(secretSearch.results[0].snippet.includes("sk-abcdefghijklmnopqrstuvwx"), false, "token is redacted");
assert.match(secretSearch.results[0].snippet, /\[redacted\]/u);

/* Home paths are tokenised in snippets. */
const pathSearch = searchSessions({ home, query: "work", days: 30, limit: 5 });
assert.equal(pathSearch.ok, true);

fs.rmSync(home, { recursive: true, force: true });
console.log("session-insights tests: OK");
