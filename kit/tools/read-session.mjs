import fs from "node:fs";
import zlib from "node:zlib";

const file = process.argv[2];
const needle = process.argv[3] || "project-memory";
const buffer = fs.readFileSync(file);
const magic = Buffer.from([0x28, 0xb5, 0x2f, 0xfd]);
const positions = [];
for (let index = buffer.indexOf(magic); index >= 0; index = buffer.indexOf(magic, index + 1)) positions.push(index);
const chunks = [];
for (let index = 0; index < positions.length; index += 1) {
  const start = positions[index];
  const end = positions[index + 1] ?? buffer.length;
  try {
    chunks.push(zlib.zstdDecompressSync(buffer.subarray(start, end)));
  } catch {}
}
const text = Buffer.concat(chunks).toString("utf8");
const events = [];
for (const line of text.split(/\r?\n/u)) {
  if (line.length === 0) continue;
  try { events.push(JSON.parse(line)); } catch {}
}
const counts = {};
for (const event of events) counts[event.type] = (counts[event.type] ?? 0) + 1;
console.log("events:", JSON.stringify(counts));
const hits = text.split(/\r?\n/u).filter((line) => line.includes(needle));
console.log("hits:", hits.length);
for (const hit of hits.slice(0, 4)) console.log(hit.slice(0, 900));
for (const event of events) {
  if (event.type === "user/message") {
    const content = event.data?.content ?? event.data?.message?.content ?? [];
    const value = Array.isArray(content) ? content.filter((b) => b.type === "text").map((b) => b.text).join(" ") : "";
    console.log("USER:", value.slice(0, 300));
  }
  if (event.type === "turn/end") console.log("TURN END:", JSON.stringify(event.data?.reason));
  if (event.type === "command/run" || event.type === "command/done") console.log(event.type + ":", JSON.stringify(event.data).slice(0, 1200));
  if (event.type === "tool/result" && event.data?.error) console.log("TOOL ERROR:", JSON.stringify(event.data.error).slice(0, 300));
}
