import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { buildRepoMap, findRelevant } from "../plugins/dsh-repo-map/lib/repo-map.js";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-repo-map-test-"));
const write = (relative, text) => {
  const file = path.join(root, relative);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text, "utf8");
};
write("package.json", JSON.stringify({ name: "clinic", scripts: { test: "vitest" } }, null, 2));
write("src/app.js", "import { login } from './auth.js';\nimport { db } from './db.js';\nexport function createApp() { return { login, db }; }\n");
write("src/auth.js", "export function login(user, password) { return { user, password }; }\nexport class Session {}\n");
write("src/db.js", "export const db = { query() {} };\n");
write("node_modules/junk/index.js", "export const junk = true;\n");

const map = await buildRepoMap(root);
assert.equal(map.files, 4, "node_modules and non-source files excluded");
assert.ok(map.mapText.includes("src/app.js"));
assert.equal(map.languages.javascript, 3);
const app = map.entries.find((entry) => entry.path === "src/app.js");
assert.ok(app.imports.includes("./auth.js"));
assert.ok(app.symbols.includes("createApp"));

const auth = await findRelevant(root, "login auth session", { map, limit: 5 });
assert.equal(auth[0].path, "src/auth.js", "symbol query ranks auth.js first");
const noMatch = await findRelevant(root, "zzzz-not-found", { map });
assert.equal(noMatch.length, 0);

fs.rmSync(root, { recursive: true, force: true });
console.log("repo-map tests: OK");
