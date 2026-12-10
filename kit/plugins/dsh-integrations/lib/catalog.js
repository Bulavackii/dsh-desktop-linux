/**
 * Local marketplace catalog.
 *
 * This is intentionally not a remote registry: entries point at a local skill
 * directory and carry an optional SHA-256 of SKILL.md. Install verifies the
 * digest, backs up an existing skill, then copies the directory. No network.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

export function marketplaceHome() {
  return path.join(dshHome(), "marketplace");
}

function dshHome() {
  return process.env.DSH_HOME ? path.resolve(process.env.DSH_HOME) : path.join(os.homedir(), ".dsh");
}

export function catalogPath(scope = "global", projectRoot = "") {
  if (scope === "remote") return path.join(marketplaceHome(), "remote.json");
  return scope === "project" && projectRoot
    ? path.join(projectRoot, ".dsh", "marketplace.json")
    : path.join(marketplaceHome(), "catalog.json");
}

function readEntries(file, scope) {
  try {
    const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
    const entries = Array.isArray(parsed) ? parsed : parsed.entries;
    return (Array.isArray(entries) ? entries : [])
      .filter((entry) => entry && typeof entry.id === "string" && (typeof entry.source === "string" || typeof entry.url === "string"))
      .map((entry) => ({ ...entry, scope }));
  } catch {
    return [];
  }
}

export function loadCatalog(projectRoot = "") {
  const entries = [
    ...readEntries(catalogPath("global"), "global"),
    ...readEntries(catalogPath("remote"), "remote"),
    ...(projectRoot ? readEntries(catalogPath("project", projectRoot), "project") : []),
  ];
  const seen = new Set();
  return entries.filter((entry) => (seen.has(entry.id) ? false : (seen.add(entry.id), true)));
}

export async function syncCatalog(url, expectedSha256, { projectRoot = "" } = {}) {
  const parsed = new URL(String(url));
  const loopback = parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost";
  if (parsed.protocol !== "https:" && !(loopback && parsed.protocol === "http:")) {
    throw new Error("marketplace: remote catalog must use HTTPS (localhost HTTP allowed for tests)");
  }
  if (!/^[a-f0-9]{64}$/iu.test(String(expectedSha256 || ""))) throw new Error("marketplace: sync requires a SHA-256 of the catalog");
  const response = await fetch(parsed, { redirect: "error" });
  if (!response.ok) throw new Error(`marketplace: catalog HTTP ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  const actual = crypto.createHash("sha256").update(bytes).digest("hex");
  if (actual !== String(expectedSha256).toLowerCase()) throw new Error("marketplace: catalog SHA-256 mismatch");
  let parsedCatalog;
  try { parsedCatalog = JSON.parse(bytes.toString("utf8")); } catch { throw new Error("marketplace: catalog is not valid JSON"); }
  const entries = Array.isArray(parsedCatalog) ? parsedCatalog : parsedCatalog?.entries;
  if (!Array.isArray(entries)) throw new Error("marketplace: catalog must contain entries[]");
  const file = path.join(marketplaceHome(), "remote.json");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  let backup = "";
  if (fs.existsSync(file)) {
    backup = path.join(dshHome(), ".dsh-kit-backups", "marketplace", `remote-${Date.now()}.json`);
    fs.mkdirSync(path.dirname(backup), { recursive: true });
    fs.copyFileSync(file, backup);
  }
  const temporary = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temporary, `${JSON.stringify({ syncedAt: new Date().toISOString(), sha256: actual, entries }, null, 2)}\n`, "utf8");
  fs.renameSync(temporary, file);
  return { file, backup, sha256: actual, count: entries.length };
}

function sha256(file) {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

export function inspectCatalog(projectRoot = "") {
  return loadCatalog(projectRoot).map((entry) => {
    const target = path.join(dshHome(), "skills", entry.id);
    return {
      id: entry.id,
      name: entry.name || entry.id,
      version: entry.version || "0.0.0",
      description: entry.description || "",
      scope: entry.scope,
      source: entry.source,
      installed: fs.existsSync(path.join(target, "SKILL.md")),
    };
  });
}

export function installFromCatalog(projectRoot, id) {
  const entry = loadCatalog(projectRoot).find((item) => item.id === String(id));
  if (!entry) throw new Error(`marketplace: entry not found: ${id}`);
  if (typeof entry.url === "string" && entry.url) return installRemote(entry);
  const source = path.resolve(entry.source);
  const skillFile = path.join(source, "SKILL.md");
  if (!fs.existsSync(skillFile)) throw new Error(`marketplace: source has no SKILL.md: ${source}`);
  if (entry.sha256) {
    const actual = sha256(skillFile);
    if (actual !== String(entry.sha256).toLowerCase()) throw new Error("marketplace: SHA-256 mismatch; refusing to install");
  }
  return copySkill(entry, source);
}

function copySkill(entry, source) {
  const target = path.join(dshHome(), "skills", entry.id);
  let backup = "";
  if (fs.existsSync(target)) {
    backup = path.join(dshHome(), ".dsh-kit-backups", "marketplace", `${entry.id}-${Date.now()}`);
    fs.mkdirSync(path.dirname(backup), { recursive: true });
    fs.cpSync(target, backup, { recursive: true });
  }
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.cpSync(source, target, { recursive: true });
  return { id: entry.id, target, backup, version: entry.version || "0.0.0" };
}

async function installRemote(entry) {
  const parsed = new URL(entry.url);
  const loopback = parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost";
  if (parsed.protocol !== "https:" && !(loopback && parsed.protocol === "http:")) throw new Error("marketplace: remote skill must use HTTPS (localhost HTTP allowed for tests)");
  if (!/^[a-f0-9]{64}$/iu.test(String(entry.sha256 || ""))) throw new Error("marketplace: remote skill requires SHA-256 of the archive");
  const response = await fetch(parsed, { redirect: "error" });
  if (!response.ok) throw new Error(`marketplace: skill HTTP ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length > 5 * 1024 * 1024) throw new Error("marketplace: skill archive is too large (max 5 MB)");
  const actual = crypto.createHash("sha256").update(bytes).digest("hex");
  if (actual !== String(entry.sha256).toLowerCase()) throw new Error("marketplace: archive SHA-256 mismatch");
  const work = fs.mkdtempSync(path.join(os.tmpdir(), `dsh-market-${entry.id}-`));
  try {
    const archive = path.join(work, "skill.tgz");
    fs.writeFileSync(archive, bytes);
    const extract = path.join(work, "source");
    fs.mkdirSync(extract);
    const entries = execFileSync("tar", ["-tzf", archive], { encoding: "utf8", timeout: 30_000 }).split(/\r?\n/u).filter(Boolean);
    if (entries.some((name) => name.startsWith("/") || name.split("/").includes(".."))) throw new Error("marketplace: archive contains an unsafe path");
    execFileSync("tar", ["-xzf", archive, "-C", extract], { timeout: 30_000 });
    const files = fs.readdirSync(extract);
    const root = files.length === 1 && fs.statSync(path.join(extract, files[0])).isDirectory() ? path.join(extract, files[0]) : extract;
    if (!fs.existsSync(path.join(root, "SKILL.md"))) throw new Error("marketplace: archive has no SKILL.md");
    return copySkill(entry, root);
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}
