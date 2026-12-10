#!/usr/bin/env node
/**
 * One-command release preparation.
 *
 *   npm run release                 # checks + client/skill build + tarball + sha256
 *   npm run release -- --bump patch # bump version, rebuild, checks, tarball
 *   npm run release -- --dry-run    # print the plan, change nothing
 *   npm run release -- --skip-tests # faster local packaging
 *   npm run release -- --allow-dirty # pack even with uncommitted tracked changes
 *   npm run release -- --publish    # publish the produced tarball (requires npm auth)
 *
 * Publishing is never implicit: without --publish the script only prepares the
 * artifact and prints the exact publish command.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const has = (flag) => args.includes(flag);
const valueOf = (flag) => {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : undefined;
};

const dryRun = has("--dry-run");
const skipTests = has("--skip-tests");
const publish = has("--publish");
const bump = valueOf("--bump");
const waitSeconds = Number(valueOf("--wait-seconds") ?? 600);
const npm = process.platform === "win32" ? "npm.cmd" : "npm";
const packagePath = path.join(root, "package.json");
const releaseDir = path.join(root, "release");
const packageJson = JSON.parse(fs.readFileSync(packagePath, "utf8"));

function fail(message) {
  console.error(`release: ${message}`);
  process.exitCode = 1;
  process.exit();
}

function run(command, commandArgs, options = {}) {
  const result = spawnSync(command, commandArgs, {
    cwd: root,
    stdio: "inherit",
    shell: Boolean(options.shell),
    env: process.env,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} ${commandArgs.join(" ")} exited with ${result.status}`);
}

function runNpm(commandArgs) {
  run(npm, commandArgs, { shell: process.platform === "win32" });
}

function nextVersion(version, kind) {
  if (!kind) return version;
  const match = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/u.exec(version);
  if (!match) fail(`unsupported current version: ${version}`);
  let [, major, minor, patch] = match;
  major = Number(major);
  minor = Number(minor);
  patch = Number(patch);
  if (kind === "major") return `${major + 1}.0.0`;
  if (kind === "minor") return `${major}.${minor + 1}.0`;
  if (kind === "patch") return `${major}.${minor}.${patch + 1}`;
  fail("--bump expects patch, minor or major");
}

function sha256(file) {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

/**
 * npm publish is asynchronous: exit 0 means the registry accepted the upload,
 * not that the version is visible. Poll the packument instead of trusting the
 * first `npm view`; a staged/2FA version never appears without approval.
 */
async function waitForVersion(name, version, timeoutMs = 600_000) {
  const deadline = Date.now() + timeoutMs;
  const url = `https://registry.npmjs.org/${encodeURIComponent(name)}`;
  let attempts = 0;
  while (Date.now() < deadline) {
    attempts += 1;
    try {
      const response = await fetch(url, { headers: { accept: "application/json" } });
      if (response.ok) {
        const packument = await response.json();
        const published = Boolean(packument?.versions?.[version]);
        const latest = packument?.["dist-tags"]?.latest;
        if (published && latest === version) {
          console.log(`release: registry confirms ${name}@${version} (latest) after ${attempts} check(s)`);
          return true;
        }
        if (published) console.log(`release: ${name}@${version} is visible, latest is ${latest ?? "unknown"}`);
        else if (attempts === 1 || attempts % 6 === 0) console.log(`release: waiting for ${name}@${version} (latest ${latest ?? "?"})`);
      } else if (attempts === 1 || attempts % 6 === 0) {
        console.log(`release: registry HTTP ${response.status}; waiting`);
      }
    } catch (error) {
      if (attempts === 1 || attempts % 6 === 0) console.log(`release: registry check failed (${error.message}); waiting`);
    }
    await new Promise((resolve) => setTimeout(resolve, 5_000));
  }
  return false;
}

if (has("--help") || has("-h")) {
  console.log(`Usage: npm run release -- [options]

  --bump <patch|minor|major>  bump package version and rebuild
  --skip-tests                skip npm test (other checks still run)
  --dry-run                   print the plan; change nothing
  --publish                   publish the produced tarball (requires npm auth)
  --wait-seconds <n>          how long to poll the registry after publish (default 600)

Before packing, versions must be consistent:
  npm run check:release      # package.json, README.md, README.en.md, measured.json, CHANGELOG.md
  npm run measure            # refresh docs/measured.json + docs/MEASURED.md`);
  process.exit(0);
}

const targetVersion = nextVersion(packageJson.version, bump);
if (dryRun) {
  console.log(`release: dry run for ${packageJson.name}@${targetVersion}`);
  console.log("  0. release consistency: package.json, README.md, README.en.md, measured.json, CHANGELOG.md");
  console.log("  1. bump version and rebuild client + skills manifest" + (bump ? ` (${packageJson.version} -> ${targetVersion})` : " (no bump)"));
  console.log("  2. validate skills, client and token budget" + (skipTests ? "" : " + npm test"));
  console.log("  3. npm pack -> release/ and SHA-256 checksums.txt");
  console.log("  4. publish only with --publish");
  process.exit(0);
}

/* A release must be packed from a committed tree. Packing from a dirty tree
 * used to publish skill content that was never committed, so the tarball
 * drifted from the git tags and skills-sync could not recognise those installs.
 * The generated package.json/manifest changes from --bump happen after this
 * check on purpose. */
if (!has("--allow-dirty")) {
  const status = spawnSync("git", ["status", "--porcelain", "--untracked-files=no"], { cwd: root, encoding: "utf8" });
  if (status.status === 0 && String(status.stdout ?? "").trim().length > 0) {
    fail("working tree has uncommitted tracked changes. Commit them first, or pass --allow-dirty if you really mean it: published content must exist in git.");
  }
}

try {
  if (bump) {
    packageJson.version = targetVersion;
    fs.writeFileSync(packagePath, `${JSON.stringify(packageJson, null, 2)}\n`, "utf8");
    console.log(`release: version ${targetVersion}`);
    run("node", ["tools/build-client.mjs"]);
    run("node", ["tools/build-skill-manifest.mjs", targetVersion]);
  } else {
    console.log(`release: packaging ${packageJson.name}@${packageJson.version} (no bump)`);
    run("node", ["tools/build-client.mjs"]);
  }

  run("node", ["tools/validate-skills.mjs"]);
  run("node", ["tools/skill-cost.mjs", "--check"]);
  run("node", ["tools/check-client.mjs", "client.js"]);
  if (!skipTests) runNpm(["test"]);

  fs.rmSync(releaseDir, { recursive: true, force: true });
  fs.mkdirSync(releaseDir, { recursive: true });
  runNpm(["pack", "--pack-destination", releaseDir]);
  const tarball = fs.readdirSync(releaseDir).find((name) => name.endsWith(".tgz"));
  if (!tarball) fail("npm pack produced no tarball");
  const tarballPath = path.join(releaseDir, tarball);
  const digest = sha256(tarballPath);
  fs.writeFileSync(path.join(releaseDir, "checksums.txt"), `${digest}  ${tarball}\n`, "utf8");
  console.log(`release: artifact ${tarballPath}`);
  console.log(`release: sha256 ${digest}`);

  if (publish) {
    runNpm(["whoami"]);
    runNpm(["publish", tarballPath, "--access", "public"]);
    const visible = await waitForVersion(packageJson.name, packageJson.version, Math.max(30, waitSeconds) * 1000);
    if (!visible) {
      console.error(`release: npm accepted the upload but ${packageJson.name}@${packageJson.version} is not live after ${waitSeconds}s.`);
      console.error("release: check `npm stage list`, the npmjs.com Staged Packages tab and 2FA approval; do not re-publish the same version.");
      process.exitCode = 1;
    } else {
      runNpm(["view", `${packageJson.name}@${packageJson.version}`, "version"]);
    }
  } else {
    console.log(`release: not published. When ready:\n  npm publish "${tarballPath}" --access public`);
  }
  if (bump) {
    console.log("release: update README.md, README.en.md and CHANGELOG.md, run `npm run measure`; the consistency gate blocks stale versions.");
  }
} catch (error) {
  fail(error instanceof Error ? error.message : String(error));
}
