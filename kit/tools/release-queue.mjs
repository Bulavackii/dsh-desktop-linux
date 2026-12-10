#!/usr/bin/env node
/**
 * Small release queue: batch 3–5 changes, then make one release.
 * State: .dsh/release-queue.json
 */
import fs from "node:fs";
import path from "node:path";

const file = path.resolve(".dsh", "release-queue.json");
const read = () => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : { items: [] });
const write = (state) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(state, null, 2)}\n`, "utf8");
};
const args = process.argv.slice(2);
const action = args[0] ?? "list";
const state = read();
if (action === "add") {
  const title = args.slice(1).join(" ").trim();
  if (!title) { console.error("queue: empty item"); process.exit(2); }
  state.items.push({ title, addedAt: new Date().toISOString() });
  write(state);
  console.log(`queue: ${state.items.length} item(s)`);
} else if (action === "list") {
  for (const [index, item] of state.items.entries()) console.log(`${index + 1}. ${item.title}`);
  if (!state.items.length) console.log("queue: empty");
} else if (action === "clear") {
  write({ items: [] });
  console.log("queue: cleared");
} else if (action === "check") {
  const count = state.items.length;
  if (count < 1) { console.error("queue: empty — add at least one change"); process.exit(1); }
  if (count > 5) { console.error(`queue: ${count} items — release train max 5`); process.exit(1); }
  console.log(`queue: OK (${count} item(s))`);
} else {
  console.error("usage: node tools/release-queue.mjs add <title> | list | check | clear");
  process.exit(2);
}
