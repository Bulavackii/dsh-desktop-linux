import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const asar = require(process.env.TEMP + "/dsh-qa/node_modules/@electron/asar");
const archive = process.argv[2] || process.env.DSH_ASAR || "resources/app.asar";
const list = asar.listPackage(archive);
const files = list.filter((entry) => /lib[\\/](client|index)\.js$/.test(entry));
const counts = new Map();
for (const file of files) {
  let text = "";
  try { text = asar.extractFile(archive, file.replace(/^\\/, "")).toString("utf8"); } catch { continue; }
  for (const match of text.matchAll(/["']((?:conversation|sidebar|shell|settings|workspace)\.[a-zA-Z0-9_.-]+)["']/g)) {
    counts.set(match[1], (counts.get(match[1]) ?? 0) + 1);
  }
}
const rows = [...counts.entries()].sort((a, b) => b[1] - a[1]);
for (const [name, count] of rows.slice(0, 120)) console.log(String(count).padStart(5), name);
console.log("files", files.length, "slots", rows.length);
