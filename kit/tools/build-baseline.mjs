#!/usr/bin/env node
/**
 * Rebuild skills-baseline.json from every released kit version.
 *
 * Why this exists: skills-sync only adopts or updates an installed skill when
 * its content matches a hash known from some released version. Two bugs made
 * profiles stuck: build-skill-manifest wrote every release under the hard-coded
 * key "2.1.4" (so 2.31-2.37 never entered the baseline), and releases packed
 * from a dirty working tree shipped skill content that was never committed
 * (so the published tarball and the git tag disagreed). Both hashes are
 * legitimate kit content, therefore a version stores them as an array.
 *
 * Sources per version:
 *  - git tag "v<version>" — the committed tree;
 *  - npm registry tarball — exactly what users installed.
 *
 *   node tools/build-baseline.mjs                    # every released version
 *   node tools/build-baseline.mjs --dry-run          # print what would change
 *   node tools/build-baseline.mjs --versions 2.1.4,2.36.0
 *   node tools/build-baseline.mjs --no-npm            # git tags only (offline)
 *   node tools/build-baseline.mjs --no-git            # published tarballs only
 *   node tools/build-baseline.mjs --jobs 8            # parallel downloads
 *   node tools/build-baseline.mjs --keep-temp
 *
 * The tool never publishes or installs anything; it only rewrites
 * skills-baseline.json. Run it after a release if a version was missed.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { hashSkillDir } from "../lib/skills-sync.js";

const root = path.resolve(import.meta.dirname, "..");
const packageJson = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const keepTemp = args.includes("--keep-temp");
const noNpm = args.includes("--no-npm");
const noGit = args.includes("--no-git");
const jobs = Math.max(1, Math.min(16, Number(valueOf("--jobs") ?? 6) || 6));
const explicitVersions = valueOf("--versions")?.split(",").map((item) => item.trim()).filter(Boolean) ?? null;

function valueOf(flag) {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : undefined;
}

function log(message) {
  console.log(`baseline: ${message}`);
}

function run(command, commandArgs, options = {}) {
  const { encoding = "utf8", ...rest } = options;
  const result = spawnSync(command, commandArgs, {
    cwd: root,
    encoding,
    maxBuffer: 128 * 1024 * 1024,
    ...rest,
  });
  if (result.error) return { ok: false, error: result.error.message };
  if (result.status !== 0) {
    return { ok: false, error: (result.stderr || result.stdout || "").toString().slice(0, 400) };
  }
  return { ok: true, stdout: result.stdout?.toString() ?? "", stderr: result.stderr?.toString() ?? "" };
}

async function mapLimit(items, limit, worker) {
  const results = new Array(items.length);
  let next = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await worker(items[index], index);
    }
  });
  await Promise.all(runners);
  return results;
}

function registryUrl() {
  const configured = process.env.npm_config_registry ?? "";
  const base = configured.length > 0 ? configured : "https://registry.npmjs.org/";
  return base.endsWith("/") ? base : `${base}/`;
}

/** Published versions and their tarball URLs, straight from the registry. */
async function publishedPackages() {
  if (noNpm) return new Map();
  const url = `${registryUrl()}${packageJson.name.replace("/", "%2F")}`;
  try {
    const response = await fetchWithTimeout(url, {
      timeoutMs: 30_000,
      headers: { accept: "application/vnd.npm.install-v1+json, application/json" },
    });
    if (!response.ok) throw new Error(`registry HTTP ${response.status}`);
    const packument = await response.json();
    const packages = new Map();
    for (const [version, info] of Object.entries(packument?.versions ?? {})) {
      if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/u.test(version)) continue;
      const tarball = info?.dist?.tarball;
      if (typeof tarball === "string" && tarball.length > 0) packages.set(version, tarball);
    }
    return packages;
  } catch (error) {
    log(`npm registry unavailable (${error.message}); falling back to git tags`);
    return new Map();
  }
}

function gitTags() {
  if (noGit) return new Map();
  const result = run("git", ["tag", "-l"]);
  if (!result.ok) {
    log(`git tags unavailable (${result.error}); installing from npm only`);
    return new Map();
  }
  const tags = new Map();
  for (const tag of result.stdout.split(/\r?\n/u).map((line) => line.trim()).filter(Boolean)) {
    const version = tag.replace(/^v/u, "");
    if (/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/u.test(version)) tags.set(version, tag);
  }
  return tags;
}

function extractTar(tarPath, destination) {
  fs.mkdirSync(destination, { recursive: true });
  const result = run("tar", ["-xf", tarPath, "-C", destination]);
  if (!result.ok) throw new Error(`tar failed: ${result.error}`);
}

function hashSkillsDirectory(skillsDir) {
  const skills = {};
  for (const entry of fs.readdirSync(skillsDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith(".")) continue;
    skills[entry.name] = hashSkillDir(path.join(skillsDir, entry.name)).hash;
  }
  return skills;
}

function readGitVersion(tag, tempRoot) {
  const tarPath = path.join(tempRoot, `git-${tag}.tar`);
  const destination = path.join(tempRoot, `git-${tag}`);
  const archived = run("git", ["archive", "--format=tar", `--output=${tarPath}`, tag, "skills"]);
  if (!archived.ok) return { ok: false, error: `git archive ${tag}: ${archived.error}` };
  try {
    extractTar(tarPath, destination);
    const skillsDir = path.join(destination, "skills");
    if (!fs.existsSync(skillsDir)) return { ok: false, error: `${tag} has no skills/ directory` };
    return { ok: true, skills: hashSkillsDirectory(skillsDir) };
  } finally {
    fs.rmSync(destination, { recursive: true, force: true });
    fs.rmSync(tarPath, { force: true });
  }
}

async function fetchWithTimeout(url, options = {}) {
  const { timeoutMs = 120_000, ...rest } = options;
  return fetch(url, { ...rest, signal: AbortSignal.timeout(timeoutMs) });
}

async function fetchTarball(url, destination) {
  let lastError;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await fetchWithTimeout(url, { timeoutMs: 180_000 });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      fs.writeFileSync(destination, Buffer.from(await response.arrayBuffer()));
      return;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

async function readNpmVersion(version, tarballUrl, tempRoot) {
  const destination = path.join(tempRoot, `npm-${version}`);
  const tarball = path.join(tempRoot, `npm-${version}.tgz`);
  try {
    await fetchTarball(tarballUrl, tarball);
    extractTar(tarball, destination);
    const skillsDir = path.join(destination, "package", "skills");
    if (!fs.existsSync(skillsDir)) return { ok: false, error: `${version} has no skills/ directory` };
    return { ok: true, skills: hashSkillsDirectory(skillsDir) };
  } catch (error) {
    return { ok: false, error: `${version}: ${error.message}` };
  } finally {
    if (!keepTemp) {
      fs.rmSync(destination, { recursive: true, force: true });
      fs.rmSync(tarball, { force: true });
    }
  }
}

/**
 * A version may exist in two shapes: the committed tree and the published
 * tarball. They drift when a release is packed from a dirty working tree, so
 * both hashes must be remembered — a user can have installed either one.
 */
function mergeHashes(maps) {
  const merged = new Map();
  for (const map of maps) {
    for (const [name, hash] of Object.entries(map ?? {})) {
      if (!merged.has(name)) merged.set(name, new Set());
      merged.get(name).add(hash);
    }
  }
  const skills = {};
  for (const [name, hashes] of merged) {
    const list = [...hashes];
    skills[name] = list.length === 1 ? list[0] : list;
  }
  return skills;
}

function readBaseline() {
  try {
    const parsed = JSON.parse(fs.readFileSync(path.join(root, "skills-baseline.json"), "utf8"));
    return parsed && parsed.versions && typeof parsed.versions === "object" ? parsed : { versions: {} };
  } catch {
    return { versions: {} };
  }
}

function sortVersions(versions) {
  return [...versions].sort((left, right) => left.localeCompare(right, "en", { numeric: true }));
}

async function main() {
  const tags = gitTags();
  const packages = await publishedPackages();
  let versions = explicitVersions ?? [...new Set([...tags.keys(), ...packages.keys()])];
  versions = sortVersions(versions.filter((version) => /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/u.test(version)));
  if (versions.length === 0) {
    console.error("baseline: nothing to build — no tags, no published versions and no --versions");
    process.exitCode = 1;
    return;
  }

  const baseline = readBaseline();
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-kit-baseline-"));
  const before = Object.keys(baseline.versions).length;
  const skipped = [];
  let rebuilt = 0;
  let drifted = 0;

  /* Published tarballs are downloaded in parallel; hashing stays sequential. */
  const needNpm = versions.filter((version) => !noNpm && packages.has(version));
  const npmResults = new Map();
  if (needNpm.length > 0) {
    log(`downloading ${needNpm.length} published tarball(s), ${jobs} at a time …`);
    let finished = 0;
    const results = await mapLimit(needNpm, jobs, async (version) => {
      const result = await readNpmVersion(version, packages.get(version), tempRoot);
      finished += 1;
      if (finished % 10 === 0 || finished === needNpm.length) log(`  downloaded ${finished}/${needNpm.length}`);
      return result;
    });
    needNpm.forEach((version, index) => npmResults.set(version, results[index]));
  }

  for (const version of versions) {
    const sources = [];
    const maps = [];
    if (!noGit && tags.has(version)) {
      const fromGit = readGitVersion(tags.get(version), tempRoot);
      if (fromGit.ok) {
        maps.push(fromGit.skills);
        sources.push("git");
      }
    }
    const fromNpm = npmResults.get(version);
    if (fromNpm?.ok) {
      maps.push(fromNpm.skills);
      sources.push("npm");
    }
    const skills = mergeHashes(maps);
    if (Object.keys(skills).length === 0) {
      const reason = fromNpm && !fromNpm.ok ? fromNpm.error : maps.length === 0 ? "no git tag and no published tarball" : "no skills/";
      skipped.push({ version, reason });
      continue;
    }
    baseline.versions[version] = skills;
    rebuilt += 1;
    const hasDrift = Object.values(skills).some((value) => Array.isArray(value));
    if (hasDrift) drifted += 1;
    log(`  ${version.padEnd(10)} ${(sources.join("+") || "?").padEnd(8)} ${Object.keys(skills).length} skills${hasDrift ? " (git+npm drift stored)" : ""}`);
  }

  if (!keepTemp) fs.rmSync(tempRoot, { recursive: true, force: true });

  const ordered = {};
  for (const version of sortVersions(Object.keys(baseline.versions))) ordered[version] = baseline.versions[version];
  const output = { schema: 1, versions: ordered };
  const totalVersions = Object.keys(ordered).length;
  const totalHashes = Object.values(ordered).reduce(
    (sum, skills) => sum + Object.values(skills).reduce((inner, value) => inner + (Array.isArray(value) ? value.length : 1), 0),
    0,
  );

  log(`${rebuilt} version(s) rebuilt (${before} -> ${totalVersions} in baseline), ${totalHashes} hashes, ${(Buffer.byteLength(JSON.stringify(output)) / 1024).toFixed(0)} KiB, ${drifted} version(s) with git/npm drift`);
  for (const item of skipped) log(`  skipped ${item.version}: ${item.reason}`);

  if (dryRun) {
    log("dry run — skills-baseline.json not written");
    return;
  }
  fs.writeFileSync(path.join(root, "skills-baseline.json"), `${JSON.stringify(output, null, 2)}\n`, "utf8");
  log("wrote skills-baseline.json");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}

export { mergeHashes, sortVersions };
