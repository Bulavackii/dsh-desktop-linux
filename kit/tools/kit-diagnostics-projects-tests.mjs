import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { detectEnvironment, formatDoctor } from "../lib/kit-diagnostics.js";

const repoRoot = path.resolve(import.meta.dirname, "..");
const home = fs.mkdtempSync(path.join(os.tmpdir(), "kit-diagnostics-projects-"));

/* Ready profile for a clean baseline. */
const profileDir = path.join(home, "profiles", "desktop");
fs.mkdirSync(profileDir, { recursive: true });
fs.writeFileSync(
  path.join(profileDir, "package.json"),
  JSON.stringify({ name: "dsh-profile-desktop", dependencies: { "dsh-desktop-kit": "2.40.0" }, dsh: { profile: { bundles: ["dsh-desktop-kit"] } } }, null, 2),
  "utf8",
);
fs.mkdirSync(path.join(profileDir, "node_modules", "dsh-desktop-kit"), { recursive: true });
fs.writeFileSync(path.join(profileDir, "node_modules", "dsh-desktop-kit", "package.json"), JSON.stringify({ name: "dsh-desktop-kit", version: "2.40.0" }), "utf8");

const missingRoot = path.join(home, "missing-project");
fs.mkdirSync(path.join(home, "projects-memory"), { recursive: true });
fs.writeFileSync(
  path.join(home, "projects-memory", "registry.json"),
  JSON.stringify({
    schema: 1,
    projects: [
      { slug: "alive", name: "Alive", roots: [profileDir] },
      { slug: "moved", name: "Moved", roots: [missingRoot] },
    ],
  }),
  "utf8",
);

const env = detectEnvironment({ home, repoPath: repoRoot, skipExternal: true, profile: "desktop" });
assert.equal(env.projects.length, 2);
assert.equal(env.projects.find((project) => project.slug === "alive").exists, true);
assert.equal(env.projects.find((project) => project.slug === "moved").exists, false);
assert.ok(env.problems.some((problem) => problem.code === "project-root-missing" && problem.message.includes("Moved")));
const doctor = formatDoctor(env);
assert.match(doctor, /Проекты/u);
assert.match(doctor, /moved/u);

fs.rmSync(home, { recursive: true, force: true });
console.log("kit diagnostics projects tests: OK");
