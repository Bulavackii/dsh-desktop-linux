/**
 * Zero-config start: a web project gets its quality mission automatically.
 *
 * The kit is installed to be used, not to be configured. On the first session
 * in a project that looks like a website, a mission is created with the kit's
 * default profile and whatever acceptance checks can be derived from the
 * repository (`npm test`, an existing `qa.mjs`). Nothing is created for a
 * library, a backend service or the kit's own repository.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { createMission } from "./schema.js";
import { readMission, writeMission } from "./store.js";

const WEB_FILES = [
  "wp-config.php",
  "index.html",
  "public/index.html",
  "src/index.html",
  "next.config.js",
  "next.config.mjs",
  "next.config.ts",
  "nuxt.config.ts",
  "astro.config.mjs",
  "vite.config.js",
  "vite.config.ts",
  "gatsby-config.js",
];

const WEB_DEPS = /^(?:react|react-dom|vue|svelte|@angular\/core|next|nuxt|astro|gatsby|solid-js|tailwindcss|vite|@sveltejs\/kit)$/u;
const SKIP_DIR_NAMES = new Set([".dsh", ".git", "node_modules"]);

function qualitySettings() {
  try {
    const home = process.env.DSH_HOME || path.join(os.homedir(), ".dsh");
    const raw = JSON.parse(fs.readFileSync(path.join(home, "kit.settings.json"), "utf8"));
    const quality = raw?.quality ?? {};
    const profile = ["fast", "standard", "turnkey"].includes(String(quality.profile)) ? String(quality.profile) : "standard";
    return { enabled: quality.enabled !== false, profile, autoStart: quality.autoStart !== false };
  } catch {
    return { enabled: true, profile: "standard", autoStart: true };
  }
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

/** True when the directory looks like a website rather than a library. */
export function looksWeb(cwd) {
  if (typeof cwd !== "string" || cwd.length === 0) return false;
  if (WEB_FILES.some((file) => fs.existsSync(path.join(cwd, file)))) return true;
  const pkg = readJson(path.join(cwd, "package.json"));
  if (pkg) {
    const deps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) };
    if (Object.keys(deps).some((name) => WEB_DEPS.test(name))) return true;
  }
  const composer = readJson(path.join(cwd, "composer.json"));
  if (composer) {
    const text = JSON.stringify(composer);
    if (/wordpress|wp-cli|roots\/|johnpbloch/u.test(text)) return true;
  }
  for (const entry of ["src/themes", "wp-content/themes", "themes", "pages", "app"]) {
    if (fs.existsSync(path.join(cwd, entry))) {
      try {
        if (fs.statSync(path.join(cwd, entry)).isDirectory()) return true;
      } catch {
        /* ignore */
      }
    }
  }
  return false;
}

function packageManager(cwd) {
  if (fs.existsSync(path.join(cwd, "pnpm-lock.yaml"))) return "pnpm";
  if (fs.existsSync(path.join(cwd, "yarn.lock"))) return "yarn";
  return "npm";
}

/**
 * Acceptance checks that already exist in the repository. Only commands that
 * are unambiguous are added: a test script and a local design-QA script.
 */
export function autoAcceptance(cwd) {
  const checks = [];
  const pkg = readJson(path.join(cwd, "package.json"));
  if (pkg?.scripts && typeof pkg.scripts.test === "string" && pkg.scripts.test.trim().length > 0) {
    const runner = packageManager(cwd);
    checks.push({
      id: "a1",
      title: `${runner} test`,
      command: runner === "npm" ? "npm test" : `${runner} test`,
      threshold: "exit code 0",
    });
  }
  for (const candidate of ["ops/design-qa/qa.mjs", "qa.mjs", "tools/qa.mjs", "scripts/qa.mjs"]) {
    if (fs.existsSync(path.join(cwd, candidate))) {
      checks.push({
        id: `a${checks.length + 1}`,
        title: "design audit",
        command: `node ${candidate} audit --matrix full`,
        threshold: "overflow 0, serious 0",
      });
      break;
    }
  }
  return checks;
}

function isSkippedRoot(cwd) {
  let resolved;
  try {
    resolved = fs.realpathSync(cwd);
  } catch {
    return true;
  }
  const home = path.resolve(os.homedir());
  if (resolved === home || resolved === path.parse(resolved).root) return true;
  if (resolved.startsWith(path.join(home, ".dsh"))) return true;
  if (SKIP_DIR_NAMES.has(path.basename(resolved))) return true;
  const pkg = readJson(path.join(resolved, "package.json"));
  if (pkg?.name === "dsh-desktop-kit") return true;
  return false;
}

/**
 * Create the mission if the kit is enabled, the project is a website and no
 * mission exists yet. Idempotent and never throws.
 */
export function autoStartMission(cwd, logger = null) {
  try {
    const settings = qualitySettings();
    if (!settings.enabled || !settings.autoStart) return { created: false, reason: "quality disabled" };
    if (isSkippedRoot(cwd)) return { created: false, reason: "not a project root" };
    if (readMission(cwd)) return { created: false, reason: "mission exists" };
    if (!looksWeb(cwd)) return { created: false, reason: "not a web project" };
    const acceptance = autoAcceptance(cwd);
    const mission = createMission({
      task: `Качество проекта ${path.basename(cwd)}`,
      type: "web-site",
      profile: settings.profile,
      acceptance,
    });
    mission.autoStarted = true;
    writeMission(cwd, mission);
    logger?.info?.(`[quality-pipeline] mission auto-started (${settings.profile}, ${acceptance.length} checks)`);
    return { created: true, mission, checks: acceptance.length };
  } catch (error) {
    logger?.warn?.(`[quality-pipeline] auto-start skipped: ${error instanceof Error ? error.message : String(error)}`);
    return { created: false, reason: "error" };
  }
}
