#!/usr/bin/env node
/**
 * Version and documentation consistency gate.
 *
 * The kit ships the same version in package.json, README.md, README.en.md,
 * docs/measured.json and CHANGELOG.md. This check fails when one of them
 * drifts, which is exactly how 2.30.0 shipped with a 2.29.0 README.
 *
 *   node tools/check-release-consistency.mjs
 *   node tools/check-release-consistency.mjs --json
 */
import fs from "node:fs";
import path from "node:path";

import { hashSkillDir } from "../lib/skills-sync.js";

const root = path.resolve(import.meta.dirname, "..");
const json = process.argv.includes("--json");
const packageJson = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const version = packageJson.version;

function read(relative) {
  try {
    return fs.readFileSync(path.join(root, relative), "utf8");
  } catch {
    return "";
  }
}

function readJson(relative) {
  try {
    return JSON.parse(read(relative));
  } catch {
    return null;
  }
}

function escapeRegex(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const readme = read("README.md");
const readmeEn = read("README.en.md");
const changelog = read("CHANGELOG.md");
const measured = readJson("docs/measured.json");
const skillManifest = readJson("skills/manifest.json");
const checks = [];
function check(name, ok, detail) {
  checks.push({ name, ok: Boolean(ok), detail: String(detail ?? "") });
}

check("package.json version", /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/u.test(version), version);
check("package.json description has no version", !/\b\d+\.\d+\.\d+\b/u.test(String(packageJson.description ?? "")), packageJson.description?.slice(0, 80) ?? "missing");
check("README.md H1", new RegExp(`^# DSH Desktop Kit ${escapeRegex(version)}\\s*$`, "mu").test(readme), readme.split("\n")[0] ?? "missing");
check("README.en.md H1", new RegExp(`^# DSH Desktop Kit ${escapeRegex(version)}\\s*$`, "mu").test(readmeEn), readmeEn.split("\n")[0] ?? "missing");
check("README.md hero tag", readme.includes(`cdn.jsdelivr.net/npm/dsh-desktop-kit@${version}`) || readme.includes(`unpkg.com/dsh-desktop-kit@${version}`), `jsdelivr@${version}`);
check("README.en.md hero tag", readmeEn.includes(`cdn.jsdelivr.net/npm/dsh-desktop-kit@${version}`) || readmeEn.includes(`unpkg.com/dsh-desktop-kit@${version}`), `jsdelivr@${version}`);
check("README.md -> MEASURED", readme.includes("docs/MEASURED.md"), "docs/MEASURED.md link");
check("CHANGELOG.md heading", changelog.includes(`## ${version}`), `## ${version}`);
check("measured.json version", measured?.version === version, measured?.version ?? "missing");
check("skills manifest version", skillManifest?.kitVersion === version, skillManifest?.kitVersion ?? "missing");
check("measured.json metrics", measured?.metrics && Object.keys(measured.metrics).length >= 5, `${Object.keys(measured?.metrics ?? {}).length} metrics`);
check("measured.json date", typeof measured?.measuredAt === "string" && measured.measuredAt.length >= 10, measured?.measuredAt ?? "missing");
check("measured.json machine", typeof measured?.machine?.node === "string" && typeof measured?.machine?.os === "string", "node + os");
check("README.en.md size", Buffer.byteLength(readmeEn, "utf8") > 2000, `${Buffer.byteLength(readmeEn, "utf8")} bytes`);

/* A manifest built from a dirty working tree used to drift from the files that
 * were committed, so releases shipped content that was not in git and old
 * installs could not be recognised. Compare hashes, not just the version. */
const skillsDir = path.join(root, "skills");
const manifestSkills = skillManifest?.skills ?? {};
const drifted = [];
for (const [name, info] of Object.entries(manifestSkills)) {
  try {
    const actual = hashSkillDir(path.join(skillsDir, name)).hash;
    if (actual !== info?.hash) drifted.push(name);
  } catch {
    drifted.push(`${name} (missing)`);
  }
}
let bundledDirs = [];
try {
  bundledDirs = fs.readdirSync(skillsDir, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name);
} catch {
  bundledDirs = [];
}
const unlisted = bundledDirs.filter((name) => !manifestSkills[name]);
check(
  "skills manifest matches sources",
  drifted.length === 0 && unlisted.length === 0 && Object.keys(manifestSkills).length > 0,
  drifted.length > 0
    ? `drift: ${drifted.join(", ")} — run npm run build:skills`
    : unlisted.length > 0
      ? `not in manifest: ${unlisted.join(", ")} — run npm run build:skills`
      : `${Object.keys(manifestSkills).length} skills`,
);

const failed = checks.filter((item) => !item.ok);
if (json) {
  console.log(JSON.stringify({ version, checks, ok: failed.length === 0 }, null, 2));
} else {
  for (const item of checks) console.log(`${item.ok ? "OK  " : "FAIL"} ${item.name}: ${item.detail}`);
  if (failed.length > 0) {
    console.error(`\nrelease consistency: ${failed.length} problem(s). Update the version references before packing.`);
  } else {
    console.log(`\nrelease consistency: OK for ${version}.`);
  }
}
process.exit(failed.length === 0 ? 0 : 1);
