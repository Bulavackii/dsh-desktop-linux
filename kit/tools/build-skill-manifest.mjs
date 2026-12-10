import fs from "node:fs";
import path from "node:path";
import { hashSkillDir, SKILLS_SYNC_SCHEMA } from "../lib/skills-sync.js";

const root = path.resolve(import.meta.dirname, "..");
const packageJson = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
/* Default to the package version: a hard-coded fallback used to overwrite the
 * "2.1.4" baseline entry on every release, so released versions after 2.30.0
 * never entered the baseline and old installs could not be adopted. */
const requested = process.argv.slice(2).find((arg) => !arg.startsWith("-")) ?? packageJson.version;
const baselineVersion = requested.replace(/^v/u, "");
const writeBaseline = !process.argv.includes("--no-baseline");
if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/u.test(baselineVersion)) {
  console.error(`build-skill-manifest: unsupported baseline version "${requested}"`);
  process.exit(1);
}
const skillsDir = path.join(root, "skills");
const skills = {};
for (const entry of fs.readdirSync(skillsDir, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;
  const info = hashSkillDir(path.join(skillsDir, entry.name));
  skills[entry.name] = { hash: info.hash, files: info.files, bytes: info.bytes };
}
const manifest = {
  schema: SKILLS_SYNC_SCHEMA,
  kitVersion: packageJson.version,
  generatedAt: new Date().toISOString(),
  skills,
};
fs.writeFileSync(path.join(skillsDir, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`, "utf8");

const baselinePath = path.join(root, "skills-baseline.json");
let baseline = { schema: SKILLS_SYNC_SCHEMA, versions: {} };
try {
  const parsed = JSON.parse(fs.readFileSync(baselinePath, "utf8"));
  if (parsed && parsed.versions) baseline = parsed;
} catch {
  /* first run */
}
if (writeBaseline) {
  baseline.schema = SKILLS_SYNC_SCHEMA;
  baseline.versions[baselineVersion] = Object.fromEntries(Object.entries(skills).map(([name, info]) => [name, info.hash]));
  fs.writeFileSync(baselinePath, `${JSON.stringify(baseline, null, 2)}\n`, "utf8");
}
console.log(`manifest: ${Object.keys(skills).length} skills, kit ${packageJson.version}`);
console.log(writeBaseline
  ? `baseline: ${baselineVersion} (${Object.keys(baseline.versions).join(", ")})`
  : "baseline: skipped (--no-baseline)");
