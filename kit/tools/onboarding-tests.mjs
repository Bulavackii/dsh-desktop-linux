import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const repoRoot = path.resolve(import.meta.dirname, "..");
const kitVersion = JSON.parse(fs.readFileSync(path.join(repoRoot, "package.json"), "utf8")).version;
const installScript = path.join(repoRoot, "install.ps1");
const doctorScript = path.join(repoRoot, "doctor.ps1");

if (process.platform !== "win32") {
  console.log("onboarding tests: skipped (Windows-only PowerShell scripts)");
  process.exit(0);
}

function findShell() {
  for (const candidate of ["pwsh", "powershell.exe"]) {
    const result = spawnSync(candidate, ["-NoProfile", "-Command", "exit 0"], { encoding: "utf8", timeout: 20000 });
    if (!result.error && result.status === 0) return candidate;
  }
  return null;
}

const shell = findShell();
if (!shell) {
  console.log("onboarding tests: skipped (no PowerShell found)");
  process.exit(0);
}

function run(script, args) {
  return spawnSync(shell, ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", script, ...args], { encoding: "utf8", timeout: 120000 });
}

function write(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text, "utf8");
}

function makeHome({ withProfile = true } = {}) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-kit-onboarding-"));
  if (withProfile) {
    const profileDir = path.join(home, "profiles", "desktop");
    write(
      path.join(profileDir, "package.json"),
      JSON.stringify(
        {
          name: "dsh-profile-desktop",
          private: true,
          dependencies: { "dsh-desktop-kit": "link:C:/kit" },
          dsh: { profile: { bundles: ["@deepseek-ai/dsh-base", "dsh-desktop-kit"] } },
        },
        null,
        2,
      ),
    );
    write(path.join(profileDir, "node_modules", "dsh-desktop-kit", "package.json"), JSON.stringify({ name: "dsh-desktop-kit", version: kitVersion }));
  }
  return home;
}

function listFiles(root) {
  const files = [];
  const walk = (directory) => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const full = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        files.push(`${full}/`);
        walk(full);
      } else {
        files.push(full);
      }
    }
  };
  if (fs.existsSync(root)) walk(root);
  return files.sort();
}

function planArgs(home) {
  return ["-Plan", "-Json", "-SkipExternal", "-DshHome", home, "-Profile", "desktop", "-RepoPath", repoRoot];
}

/* Plan JSON on a ready profile */
{
  const home = makeHome();
  const before = listFiles(home);
  const result = run(installScript, planArgs(home));
  assert.equal(result.status, 0, result.stderr || result.stdout);
  const payload = JSON.parse(result.stdout);
  assert.equal(payload.environment.profile.exists, true);
  assert.equal(payload.environment.profile.name, "desktop");
  assert.equal(payload.environment.kit.version, kitVersion);
  assert.equal(payload.plan.steps.length, 7);
  assert.equal(payload.plan.blocked, false);
  assert.equal(payload.plan.steps.find((step) => step.id === "package").status, "done");
  assert.equal(payload.plan.steps.find((step) => step.id === "bundle").status, "done");
  assert.equal(payload.plan.steps.find((step) => step.id === "environment").status, "done");
  assert.match(result.stdout, /%DSH_HOME%|profile|plan/);
  assert.deepEqual(listFiles(home), before, "plan mode must not write anything");
  fs.rmSync(home, { recursive: true, force: true });
}

/* Plan JSON without a profile is blocked, not a crash */
{
  const home = makeHome({ withProfile: false });
  const result = run(installScript, planArgs(home));
  assert.equal(result.status, 0, result.stderr || result.stdout);
  const payload = JSON.parse(result.stdout);
  assert.equal(payload.environment.profile.exists, false);
  assert.equal(payload.plan.blocked, true);
  assert.equal(payload.plan.steps.find((step) => step.id === "environment").status, "blocked");
  assert.equal(payload.plan.steps.find((step) => step.id === "package").status, "todo");
  fs.rmSync(home, { recursive: true, force: true });
}

/* doctor.ps1 -Json shares the same probe */
{
  const home = makeHome();
  const result = run(doctorScript, ["-Json", "-SkipExternal", "-DshHome", home, "-Profile", "desktop"]);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  const payload = JSON.parse(result.stdout);
  assert.equal(payload.environment.profile.exists, true);
  assert.equal(payload.environment.ok, true);
  assert.equal(payload.plan.steps.length, 7);
  fs.rmSync(home, { recursive: true, force: true });
}

/* Human plan prints the same steps */
{
  const home = makeHome();
  const result = run(installScript, ["-Plan", "-SkipExternal", "-DshHome", home, "-Profile", "desktop", "-RepoPath", repoRoot]);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /\[todo\]/u);
  assert.match(result.stdout, /план установки/u);
  assert.match(result.stdout, /Итого:/u);
  assert.doesNotMatch(result.stdout, /\{"/u, "human mode must not print JSON");
  fs.rmSync(home, { recursive: true, force: true });
}

console.log("onboarding tests: OK");
