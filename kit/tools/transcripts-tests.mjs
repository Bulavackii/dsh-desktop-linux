import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { extractTranscript, loadTranscript, saveTranscript } from "../plugins/dsh-agent-extensions/lib/transcripts.js";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-transcripts-"));
const session = {
  ownEvents: () => [
    { type: "user/message", data: { message: { content: [{ type: "text", text: "Check sk-1234567890abcdefgh" }] } } },
    { type: "assistant/message", data: { message: { content: [{ type: "text", text: "Done" }] } } },
    { type: "tool/call", data: { name: "read", arguments: "{\"path\":\"x\"}" } },
    { type: "tool/result", data: { message: { content: [{ type: "text", text: "body" }] } } },
  ],
};
const entries = extractTranscript(session);
assert.deepEqual(entries.map((entry) => entry.role), ["user", "assistant", "tool", "tool-result"]);
assert.doesNotMatch(entries[0].text, /sk-1234567890/u);
const saved = saveTranscript(root, "run-1", session);
assert.equal(saved.count, 4);
const loaded = loadTranscript(root, "run-1");
assert.equal(loaded.entries.length, 4);
assert.equal(loaded.entries[2].text, 'read({"path":"x"})');
assert.equal(loadTranscript(root, "missing"), null);
fs.rmSync(root, { recursive: true, force: true });
console.log("transcript persistence tests: OK");
