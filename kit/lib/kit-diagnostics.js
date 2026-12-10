/**
 * Kit diagnostics: environment probe, installation plan and tune measurements.
 *
 * Pure Node ESM with no DSH runtime imports, so it can be unit-tested outside
 * the harness. Every external check is best-effort: a missing tool is data,
 * never an exception. Nothing in this module changes the profile — only
 * `applyTune` writes, and it writes a measurements block into
 * `kit.settings.json` after taking a backup.
 *
 * Used by the `/kit doctor|plan|tune` commands (index.js), the tests in
 * tools/kit-diagnostics-tests.mjs and tools/measure.mjs.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { loadSkillState, STATE_FILE } from "./skills-sync.js";

const KIT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** Keep in sync with tools/skill-cost.mjs: bytes / 3.2 ≈ tokens. */
export const TOKENS_PER_BYTE = 3.2;
export const SKILL_CORE_BUDGET = 6000;
export const DIAGNOSTICS_SCHEMA = 1;
export const USAGE_WINDOW_DAYS = 30;

export const KIT_VERSION = (() => {
  try {
    return JSON.parse(fs.readFileSync(path.join(KIT_ROOT, "package.json"), "utf8")).version ?? "unknown";
  } catch {
    return "unknown";
  }
})();

/* ------------------------------------------------------------------ */
/* Small file helpers                                                  */
/* ------------------------------------------------------------------ */

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

function readText(file) {
  try {
    return fs.readFileSync(file, "utf8");
  } catch {
    return "";
  }
}

function statSafe(file) {
  try {
    return fs.statSync(file);
  } catch {
    return null;
  }
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function writeAtomic(file, text) {
  ensureDir(path.dirname(file));
  const tmp = `${file}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmp, text, "utf8");
  fs.renameSync(tmp, file);
}

/** Replace the DSH home prefix with %DSH_HOME% so output can be pasted safely. */
export function tokenizeHome(text, home) {
  const raw = String(text ?? "");
  if (!home) return raw;
  const normalizedHome = path.resolve(home);
  const variants = new Set([normalizedHome, normalizedHome.replace(/\\/g, "/"), normalizedHome.replace(/\//g, "\\")]);
  let result = raw;
  for (const variant of variants) {
    if (!variant) continue;
    const pattern = new RegExp(variant.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi");
    result = result.replace(pattern, "%DSH_HOME%");
  }
  return result;
}

/* ------------------------------------------------------------------ */
/* Process probes                                                      */
/* ------------------------------------------------------------------ */

function runLine(commandLine, { timeoutMs = 5000 } = {}) {
  if (process.platform === "win32") {
    const result = spawnSync("cmd.exe", ["/d", "/s", "/c", commandLine], {
      timeout: timeoutMs,
      windowsHide: true,
      encoding: "utf8",
    });
    return { ok: result.status === 0, status: result.status, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
  }
  const result = spawnSync(commandLine, { shell: true, timeout: timeoutMs, encoding: "utf8" });
  return { ok: result.status === 0, status: result.status, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
}

function probeBinary(command, args = ["--version"], { timeoutMs = 4000 } = {}) {
  try {
    const result = spawnSync(command, args, {
      timeout: timeoutMs,
      windowsHide: true,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    if (result.error) return { found: false, version: null, status: null };
    const text = `${result.stdout ?? ""}`.trim().split(/\r?\n/u)[0] ?? "";
    return { found: result.status === 0 || text.length > 0, version: text || null, status: result.status };
  } catch {
    return { found: false, version: null, status: null };
  }
}

/** Locations the DSH CLI is installed to when it is not on PATH (same list as tools/kit-env.mjs). */
function dshCandidates() {
  const home = os.homedir();
  const candidates = [];
  const override = process.env.DSH_KIT_DSH_BIN;
  if (override && override.trim().length > 0) candidates.push(override.trim());
  candidates.push("dsh");
  if (process.platform === "win32") {
    const localAppData = process.env.LOCALAPPDATA || "";
    if (localAppData) {
      candidates.push(path.join(localAppData, "Programs", "DeepSeek Harness", "resources", "runtime", "cli", "bin", "dsh.cmd"));
    }
  } else if (process.platform === "darwin") {
    candidates.push("/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh");
    candidates.push(path.join(home, "Applications", "DeepSeek Harness.app", "Contents", "Resources", "runtime", "cli", "bin", "dsh"));
  } else {
    candidates.push("/opt/DeepSeek Harness/resources/runtime/cli/bin/dsh");
    candidates.push("/usr/local/bin/dsh");
    candidates.push(path.join(home, ".local", "bin", "dsh"));
  }
  return candidates;
}

function findDsh() {
  for (const candidate of dshCandidates()) {
    if (candidate !== "dsh" && !fs.existsSync(candidate)) continue;
    const probe = probeBinary(candidate, ["--version"]);
    if (probe.found) {
      return { found: true, command: candidate, version: probe.version };
    }
  }
  return { found: false, command: null, version: null };
}

function detectDshRunning() {
  try {
    if (process.platform === "win32") {
      const result = spawnSync("tasklist", ["/FI", "IMAGENAME eq DeepSeek Harness.exe", "/NH"], {
        timeout: 4000,
        windowsHide: true,
        encoding: "utf8",
      });
      return `${result.stdout ?? ""}`.includes("DeepSeek Harness");
    }
    const result = spawnSync("pgrep", ["-f", "DeepSeek Harness"], { timeout: 4000, encoding: "utf8" });
    return result.status === 0;
  } catch {
    return false;
  }
}

function detectBrowser() {
  const candidates = [];
  if (process.env.CHROME_PATH) candidates.push({ file: process.env.CHROME_PATH, kind: "chrome" });
  const home = os.homedir();
  const programFiles = process.env.ProgramFiles || "C:\\Program Files";
  const programFilesX86 = process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)";
  const localAppData = process.env.LOCALAPPDATA || "";
  candidates.push(
    { file: path.join(programFiles, "Google", "Chrome", "Application", "chrome.exe"), kind: "chrome" },
    { file: path.join(programFilesX86, "Google", "Chrome", "Application", "chrome.exe"), kind: "chrome" },
    ...(localAppData ? [{ file: path.join(localAppData, "Google", "Chrome", "Application", "chrome.exe"), kind: "chrome" }] : []),
    { file: path.join(programFilesX86, "Microsoft", "Edge", "Application", "msedge.exe"), kind: "edge" },
    { file: path.join(programFiles, "Microsoft", "Edge", "Application", "msedge.exe"), kind: "edge" },
    // Linux and macOS: the same executables browser_qa searches for.
    { file: "/usr/bin/google-chrome", kind: "chrome" },
    { file: "/usr/bin/google-chrome-stable", kind: "chrome" },
    { file: "/usr/bin/chromium", kind: "chromium" },
    { file: "/usr/bin/chromium-browser", kind: "chromium" },
    { file: "/snap/bin/chromium", kind: "chromium" },
    { file: "/var/lib/flatpak/exports/bin/com.google.Chrome", kind: "chrome" },
    { file: path.join(home, ".local", "share", "flatpak", "exports", "bin", "com.google.Chrome"), kind: "chrome" },
    { file: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", kind: "chrome" },
    { file: "/Applications/Chromium.app/Contents/MacOS/Chromium", kind: "chromium" },
  );
  for (const candidate of candidates) {
    if (candidate.file && fs.existsSync(candidate.file)) return { found: true, path: candidate.file, kind: candidate.kind };
  }
  return { found: false, path: null, kind: null };
}

function detectGh() {
  const version = probeBinary("gh", ["--version"]);
  if (!version.found) return { found: false, version: null, authed: false };
  let authed = false;
  try {
    const result = spawnSync("gh", ["auth", "status"], { timeout: 5000, windowsHide: true, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    authed = result.status === 0;
  } catch {
    authed = false;
  }
  return { found: true, version: version.version, authed };
}

function detectGit() {
  const version = probeBinary("git", ["--version"]);
  return { found: version.found, version: version.version };
}

function diskFree(target) {
  try {
    const root = path.parse(path.resolve(target || ".")).root || path.resolve(target || ".");
    const stat = fs.statfsSync(root);
    const free = stat.bfree * stat.bsize;
    const total = stat.blocks * stat.bsize;
    return { freeGb: roundGb(free), totalGb: roundGb(total) };
  } catch {
    return { freeGb: null, totalGb: null };
  }
}

function roundGb(bytes) {
  return Math.round((bytes / (1024 * 1024 * 1024)) * 10) / 10;
}

/* ------------------------------------------------------------------ */
/* Profile and dossier readers                                         */
/* ------------------------------------------------------------------ */

export function defaultHome() {
  return process.env.DSH_HOME || path.join(os.homedir(), ".dsh");
}

function readProfiles(home) {
  const root = path.join(home, "profiles");
  let entries = [];
  try {
    entries = fs.readdirSync(root, { withFileTypes: true });
  } catch {
    return [];
  }
  return entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort()
    .map((name) => {
      const directory = path.join(root, name);
      const manifestFile = path.join(directory, "package.json");
      const manifest = readJson(manifestFile);
      const bundles = manifest?.dsh?.profile?.bundles;
      const dependency = manifest?.dependencies?.["dsh-desktop-kit"] ?? null;
      const installedFile = path.join(directory, "node_modules", "dsh-desktop-kit", "package.json");
      const installed = readJson(installedFile);
      let linked = false;
      try {
        linked = fs.lstatSync(path.join(directory, "node_modules", "dsh-desktop-kit")).isSymbolicLink();
      } catch {
        linked = false;
      }
      return {
        name,
        directory,
        manifestFile,
        exists: manifest !== null,
        bundles: Array.isArray(bundles) ? bundles.filter((item) => typeof item === "string") : [],
        dependency,
        installedKitVersion: typeof installed?.version === "string" ? installed.version : null,
        linked,
      };
    });
}

function readMcp(home) {
  const file = path.join(home, "mcp.json");
  const parsed = readJson(file);
  const servers = parsed && typeof parsed.mcpServers === "object" && parsed.mcpServers !== null ? parsed.mcpServers : {};
  const names = Object.keys(servers);
  const enabled = names.filter((name) => servers[name]?.enabled !== false);
  const trusted = names.filter((name) => servers[name]?.trusted === true);
  const pending = enabled.filter((name) => servers[name]?.trusted !== true);
  return { file, exists: parsed !== null, servers: names, enabled, trusted, pending };
}

function readSkills(home) {
  const directory = path.join(home, "skills");
  let count = 0;
  try {
    count = fs.readdirSync(directory, { withFileTypes: true }).filter((entry) => entry.isDirectory()).length;
  } catch {
    count = 0;
  }
  const state = loadSkillState(directory);
  const packaged = Object.keys(state.skills).length;
  const conflicts = Object.keys(state.conflicts);
  return {
    directory,
    count,
    packaged,
    conflicts,
    updatedAt: state.updatedAt || null,
    stateFile: path.join(directory, STATE_FILE),
  };
}

/* ------------------------------------------------------------------ */
/* Project registry                                                    */
/* ------------------------------------------------------------------ */

function readProjectRegistry(home) {
  const file = path.join(home, "projects-memory", "registry.json");
  const parsed = readJson(file);
  const projects = Array.isArray(parsed?.projects) ? parsed.projects : [];
  return projects.map((project) => {
    const roots = Array.isArray(project.roots) ? project.roots.filter((root) => typeof root === "string") : [];
    const missing = roots.filter((root) => !fs.existsSync(root));
    return {
      slug: typeof project.slug === "string" ? project.slug : "?",
      name: typeof project.name === "string" ? project.name : typeof project.slug === "string" ? project.slug : "?",
      roots,
      missing,
      exists: roots.length > 0 && missing.length === 0,
    };
  });
}

/* ------------------------------------------------------------------ */
/* Environment probe                                                   */
/* ------------------------------------------------------------------ */

/**
 * @param {object} [options]
 * @param {string} [options.home] DSH home, defaults to DSH_HOME / ~/.dsh
 * @param {string} [options.profile] profile name, defaults to "desktop"
 * @param {string} [options.repoPath] kit source root (for version), defaults to this package
 * @param {boolean} [options.skipExternal] skip process probes (tests, CI containers)
 */
export function detectEnvironment(options = {}) {
  const home = path.resolve(options.home || defaultHome());
  const profileName = options.profile || "desktop";
  const repoPath = path.resolve(options.repoPath || KIT_ROOT);
  const skipExternal = options.skipExternal === true;
  const now = options.now instanceof Date ? options.now : new Date();

  const repoPackage = readJson(path.join(repoPath, "package.json"));
  const kitVersion = typeof repoPackage?.version === "string" ? repoPackage.version : KIT_VERSION;
  const profiles = readProfiles(home);
  const profile = profiles.find((item) => item.name === profileName) ?? {
    name: profileName,
    directory: path.join(home, "profiles", profileName),
    manifestFile: path.join(home, "profiles", profileName, "package.json"),
    exists: false,
    bundles: [],
    dependency: null,
    installedKitVersion: null,
    linked: false,
  };

  const dshRunning = skipExternal ? null : detectDshRunning();
  const dsh = skipExternal ? { found: false, command: null, version: null, skipped: true } : findDsh();
  const gh = skipExternal ? { found: false, version: null, authed: false, skipped: true } : detectGh();
  const git = skipExternal ? { found: false, version: null, skipped: true } : detectGit();
  const browser = skipExternal ? { found: false, path: null, kind: null, skipped: true } : detectBrowser();
  const disk = diskFree(home);
  const mcp = readMcp(home);
  const skills = readSkills(home);
  const projects = readProjectRegistry(home);
  const settingsFile = path.join(home, "kit.settings.json");
  const settings = readJson(settingsFile);
  const tuneFile = path.join(home, "kit-tune.json");

  const nodeMajor = Number(process.versions.node.split(".")[0]);
  const problems = [];
  const addProblem = (level, code, message) => problems.push({ level, code, message });
  const profileManifest = readJson(profile.manifestFile);
  const dependenciesAll = Object.keys(profileManifest?.dependencies ?? {});

  if (!skipExternal && !dsh.found) addProblem("error", "dsh-missing", "CLI dsh не найден: установите DeepSeek Harness и запустите его один раз.");
  if (!profile.exists) addProblem("error", "profile-missing", `Профиль «${profileName}» не найден: ${path.join(home, "profiles", profileName)}`);
  if (nodeMajor < 20) addProblem("error", "node-old", `Node.js ${process.versions.node}: нужен >= 20.`);
  if (dshRunning === true) addProblem("warn", "dsh-running", "DSH запущен: профиль нельзя переписывать на лету, закройте окно.");
  if (profile.exists && !profile.dependency) addProblem("warn", "kit-missing", "dsh-desktop-kit не установлен в этом профиле.");
  if (profile.dependency && profile.installedKitVersion && profile.installedKitVersion !== kitVersion) {
    addProblem("warn", "kit-version", `Установлен kit ${profile.installedKitVersion}, в источнике ${kitVersion}.`);
  }
  if (skills.conflicts.length > 0) addProblem("warn", "skill-conflicts", `Конфликты навыков: ${skills.conflicts.join(", ")} (ваши правки сохранены).`);
  if (mcp.pending.length > 0) addProblem("warn", "mcp-untrusted", `MCP-серверы без доверия не запустятся: ${mcp.pending.join(", ")}.`);
  for (const project of projects) {
    if (!project.exists) {
      addProblem(
        "warn",
        "project-root-missing",
        `Проект «${project.name}»: корень не найден — ${project.missing.join(", ") || "нет roots"}. Перерегистрируйте проект в памяти проектов.`,
      );
    }
  }
  const pinned = dependenciesAll.filter((name) => name.startsWith("@deepseek-ai/"));
  if (pinned.length > 0) addProblem("warn", "pinned-dsh-packages", `Закреплены пакеты @deepseek-ai/*: ${pinned.join(", ")} — после обновления DSH возможна несовместимость.`);
  if (!skipExternal && gh.found && !gh.authed) addProblem("info", "gh-anonymous", "gh не авторизован: github_review/PR-проверки ограничены.");
  if (!skipExternal && !browser.found) addProblem("info", "browser-missing", "Chrome/Edge не найден: browser_qa будет недоступен.");
  if (disk.freeGb !== null && disk.freeGb < 2) addProblem("warn", "disk-low", `Свободно ${disk.freeGb} ГБ: установка/обновление может не пройти.`);

  return {
    schema: DIAGNOSTICS_SCHEMA,
    generatedAt: now.toISOString(),
    home,
    profile: {
      name: profile.name,
      directory: profile.directory,
      manifestFile: profile.manifestFile,
      exists: profile.exists,
      bundles: profile.bundles,
      kitBundled: profile.bundles.includes("dsh-desktop-kit"),
      dependency: profile.dependency,
      installedKitVersion: profile.installedKitVersion,
      linked: profile.linked,
      dependenciesAll,
    },
    kit: { version: kitVersion, root: repoPath, settingsFile, settingsExists: settings !== null, tuneFile },
    dsh: { ...dsh, running: dshRunning },
    node: { version: process.versions.node, ok: nodeMajor >= 20 },
    git,
    gh,
    browser,
    disk,
    skills,
    mcp,
    projects,
    settings: settings
      ? {
          researchFirst: settings.researchFirst ?? null,
          autoScaffold: settings.autoScaffold ?? null,
          swarm: settings.swarm ?? null,
          mcpBootstrap: settings.mcpBootstrap ?? null,
        }
      : null,
    problems,
    ok: problems.every((problem) => problem.level !== "error"),
  };
}

/* ------------------------------------------------------------------ */
/* Installation plan (read-only)                                       */
/* ------------------------------------------------------------------ */

const STATUS_LABEL = { done: "ok", todo: "todo", blocked: "blocked", skip: "skip" };

export function planActions(env) {
  const steps = [];
  const add = (id, title, status, reason, extra = {}) => steps.push({ id, title, status, reason, ...extra });

  add(
    "environment",
    "Окружение",
    env.problems.some((problem) => problem.level === "error") ? "blocked" : "done",
    env.problems.filter((problem) => problem.level === "error").map((problem) => problem.message).join(" ") || "Все обязательные компоненты на месте.",
  );
  add("backup", "Бэкап манифеста профиля", "todo", "package.json и cordis.patch.yml копируются в backup-kit-<дата> перед изменениями.", {
    affects: [env.profile.manifestFile, path.join(env.profile.directory, "cordis.patch.yml")],
  });
  add(
    "package",
    "Пакет dsh-desktop-kit",
    env.profile.dependency && env.profile.installedKitVersion === env.kit.version ? "done" : "todo",
    env.profile.dependency
      ? env.profile.installedKitVersion === env.kit.version
        ? `Уже установлен ${env.profile.installedKitVersion}.`
        : `Установлен ${env.profile.installedKitVersion ?? "?"}, будет ${env.kit.version}.`
      : `Будет установлен ${env.kit.version} из ${env.kit.root}.`,
    { command: `dsh plugin --profile ${env.profile.name} add "${env.kit.root}"` },
  );
  add(
    "bundle",
    "Bundle в dsh.profile.bundles",
    env.profile.kitBundled ? "done" : "todo",
    env.profile.kitBundled ? "dsh-desktop-kit уже включён." : "Строка dsh-desktop-kit будет добавлена в dsh.profile.bundles.",
    { command: "правка package.json профиля", affects: [env.profile.manifestFile] },
  );
  add(
    "restart",
    "Перезапуск DSH",
    env.dsh.running === true ? "todo" : "skip",
    env.dsh.running === true ? "Закройте окно DeepSeek Harness и откройте снова, чтобы kit загрузился." : "DSH не запущен — перезапуск не нужен.",
  );
  add(
    "skills",
    "Синхронизация навыков",
    env.skills.packaged > 0 ? "done" : "todo",
    env.skills.packaged > 0
      ? `${env.skills.packaged} навыков уже синхронизировано${env.skills.conflicts.length > 0 ? `, конфликтов ${env.skills.conflicts.length}` : ""}.`
      : "При первом старте kit скопирует навыки; ваши правки не перезаписываются.",
    { affected: "package skills → %DSH_HOME%/skills" },
  );
  add("verify", "Проверка после установки", "todo", "После старта: /kit doctor и /kit status.");

  const summary = { done: 0, todo: 0, blocked: 0, skip: 0 };
  for (const step of steps) summary[step.status] += 1;
  return {
    schema: DIAGNOSTICS_SCHEMA,
    generatedAt: env.generatedAt,
    profile: env.profile.name,
    kitVersion: env.kit.version,
    blocked: summary.blocked > 0,
    changes: summary.todo,
    summary,
    steps,
  };
}

export function formatPlan(plan, env) {
  const lines = [
    `DSH Desktop Kit ${plan.kitVersion} — план установки`,
    `Профиль: ${plan.profile}`,
    "",
  ];
  for (const step of plan.steps) {
    lines.push(`[${STATUS_LABEL[step.status] ?? step.status}] ${step.title} — ${tokenizeHome(step.reason, env.home)}`);
    if (step.command) lines.push(`       ${tokenizeHome(step.command, env.home)}`);
  }
  lines.push("");
  lines.push(`Итого: изменений ${plan.summary.todo}, готово ${plan.summary.done}, блокеров ${plan.summary.blocked}, пропущено ${plan.summary.skip}.`);
  if (plan.blocked) lines.push("Есть блокеры — установка не начнётся, пока они не устранены.");
  return lines.join("\n");
}

/* ------------------------------------------------------------------ */
/* Doctor output                                                       */
/* ------------------------------------------------------------------ */

export function formatDoctor(env) {
  const token = (value) => tokenizeHome(value, env.home);
  const line = (label, value) => `  ${label.padEnd(11)} ${value}`;
  const levelTag = { error: "ОШИБКА", warn: "ВНИМАНИЕ", info: "СПРАВКА" };
  const lines = [`DSH Desktop Kit ${env.kit.version} — диагностика`, ""];
  lines.push("Окружение");
  lines.push(line("dsh", env.dsh.skipped ? "проверка пропущена" : env.dsh.found ? `${env.dsh.version ?? ""} (${token(env.dsh.command ?? "")})` : "не найден"));
  lines.push(line("node", `${env.node.version}${env.node.ok ? "" : " (нужен >= 20)"}`));
  lines.push(line("git", env.git.skipped ? "проверка пропущена" : env.git.found ? env.git.version : "не найден"));
  lines.push(line("gh", env.gh.skipped ? "проверка пропущена" : env.gh.found ? `${env.gh.authed ? "вход выполнен" : "не авторизован"}` : "не найден"));
  lines.push(line("browser", env.browser.skipped ? "проверка пропущена" : env.browser.found ? `${env.browser.kind}: ${token(env.browser.path)}` : "не найден"));
  lines.push(line("DSH", env.dsh.running === true ? "запущен" : env.dsh.running === false ? "не запущен" : "проверка пропущена"));
  lines.push(line("диск", env.disk.freeGb === null ? "неизвестно" : `${env.disk.freeGb} ГБ свободно`));
  lines.push("");
  lines.push("Профиль");
  lines.push(line("имя", env.profile.name));
  lines.push(line("путь", token(env.profile.directory)));
  lines.push(line("существует", env.profile.exists ? "да" : "нет"));
  lines.push(line("эта версия", env.profile.installedKitVersion ?? "не установлена"));
  lines.push(line("bundle", env.profile.kitBundled ? "включён" : "не включён"));
  lines.push(line("источник", env.profile.linked ? "link (dev)" : env.profile.dependency ? "npm/каталог" : "нет"));
  lines.push("");
  lines.push("Навыки");
  lines.push(line("в каталоге", String(env.skills.count)));
  lines.push(line("синхронизировано", String(env.skills.packaged)));
  lines.push(line("конфликты", env.skills.conflicts.length > 0 ? env.skills.conflicts.join(", ") : "нет"));
  lines.push(line("обновлено", env.skills.updatedAt ?? "ещё не записано"));
  lines.push("");
  lines.push("MCP");
  lines.push(line("серверов", String(env.mcp.servers.length)));
  lines.push(line("включено", String(env.mcp.enabled.length)));
  lines.push(line("доверено", env.mcp.trusted.length > 0 ? env.mcp.trusted.join(", ") : "нет"));
  lines.push("");
  lines.push("Проекты");
  if (!Array.isArray(env.projects) || env.projects.length === 0) {
    lines.push(line("в памяти", "нет зарегистрированных проектов"));
  } else {
    for (const project of env.projects) {
      lines.push(line(project.slug, project.exists ? "корень на месте" : `нет корня: ${project.missing.join(", ")}`));
    }
  }
  lines.push("");
  if (env.problems.length === 0) {
    lines.push("Проблем не найдено.");
  } else {
    lines.push(`Проблемы (${env.problems.length})`);
    for (const problem of env.problems) lines.push(`  [${levelTag[problem.level] ?? problem.level}] ${token(problem.message)}`);
  }
  return lines.join("\n");
}

/* ------------------------------------------------------------------ */
/* Tune measurements                                                   */
/* ------------------------------------------------------------------ */

export function readSkillCost(repoPath = KIT_ROOT) {
  const root = path.join(path.resolve(repoPath), "skills");
  const rows = [];
  let entries = [];
  try {
    entries = fs.readdirSync(root, { withFileTypes: true });
  } catch {
    return { rows, totalTokens: 0, totalReferences: 0, over: [] };
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const skillDir = path.join(root, entry.name);
    const core = path.join(skillDir, "SKILL.md");
    const stat = statSafe(core);
    if (!stat) continue;
    let referenceBytes = 0;
    let references = 0;
    try {
      for (const item of fs.readdirSync(path.join(skillDir, "references"), { withFileTypes: true })) {
        if (!item.isFile()) continue;
        const refStat = statSafe(path.join(skillDir, "references", item.name));
        if (!refStat) continue;
        references += 1;
        referenceBytes += refStat.size;
      }
    } catch {
      // no references directory
    }
    rows.push({
      name: entry.name,
      bytes: stat.size,
      tokens: Math.round(stat.size / TOKENS_PER_BYTE),
      references,
      referenceTokens: Math.round(referenceBytes / TOKENS_PER_BYTE),
    });
  }
  rows.sort((left, right) => right.tokens - left.tokens);
  const totalTokens = rows.reduce((sum, row) => sum + row.tokens, 0);
  const totalReferences = rows.reduce((sum, row) => sum + row.referenceTokens, 0);
  const over = rows.filter((row) => row.tokens > SKILL_CORE_BUDGET);
  return { rows, totalTokens, totalReferences, over };
}

function usageTimestamp(entry) {
  const candidates = [entry.at, entry.ts, entry.time, entry.timestamp, entry.date, entry.createdAt];
  for (const value of candidates) {
    if (typeof value === "number" && Number.isFinite(value)) {
      const date = new Date(value < 1e12 ? value * 1000 : value);
      if (!Number.isNaN(date.getTime())) return date;
    }
    if (typeof value === "string" && value.length > 0) {
      const date = new Date(value);
      if (!Number.isNaN(date.getTime())) return date;
    }
  }
  return null;
}

export function readSkillUsage(home, { windowDays = USAGE_WINDOW_DAYS, now = new Date() } = {}) {
  const file = path.join(home, "quality", "skill-usage.jsonl");
  const text = readText(file);
  if (text.length === 0) {
    return { available: false, file, events: 0, bySkill: [], windowDays, lastAt: null };
  }
  const since = new Date(now.getTime() - windowDays * 24 * 60 * 60 * 1000);
  const counts = new Map();
  let events = 0;
  let lastAt = null;
  for (const line of text.split(/\r?\n/u)) {
    const trimmed = line.trim();
    if (trimmed.length === 0) continue;
    let entry;
    try {
      entry = JSON.parse(trimmed);
    } catch {
      continue;
    }
    const name = entry?.skill ?? entry?.name ?? entry?.slug ?? entry?.skillName;
    if (typeof name !== "string" || name.length === 0) continue;
    const at = usageTimestamp(entry);
    if (at && at < since) continue;
    events += 1;
    counts.set(name, (counts.get(name) ?? 0) + 1);
    if (at && (!lastAt || at > lastAt)) lastAt = at;
  }
  const bySkill = [...counts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((left, right) => right.count - left.count || left.name.localeCompare(right.name));
  return { available: true, file, events, bySkill, windowDays, lastAt: lastAt ? lastAt.toISOString() : null };
}

function buildRecommendations({ cost, usage, mcp, env }) {
  const recommendations = [];
  for (const row of cost.over) {
    recommendations.push({
      id: `skill-core-${row.name}`,
      level: "warn",
      text: `Ядро навыка ${row.name} — ${row.tokens} токенов (бюджет ${SKILL_CORE_BUDGET}).`,
      hint: "Вынесите подробности в references/<тема>.md и оставьте в SKILL.md только правила и карту ссылок.",
    });
  }
  if (usage.available && usage.events > 0) {
    const loaded = new Set(usage.bySkill.map((item) => item.name));
    const heavy = cost.rows.filter((row) => row.tokens > 2000 && !loaded.has(row.name));
    for (const row of heavy.slice(0, 5)) {
      recommendations.push({
        id: `skill-idle-${row.name}`,
        level: "info",
        text: `${row.name} (${row.tokens} токенов) не загружался за ${usage.windowDays} дней.`,
        hint: "Проверьте, что тема действительно нужна: мёртвый навык в каталоге — это бюджет контекста.",
      });
    }
  } else {
    recommendations.push({
      id: "usage-missing",
      level: "info",
      text: "Телеметрии загрузок навыков пока нет.",
      hint: "Она появляется после 2.29 при первом вызове skill; без неё tune оценивает только каталог.",
    });
  }
  if (mcp.pending.length > 0) {
    recommendations.push({
      id: "mcp-untrusted",
      level: "warn",
      text: `MCP-серверы без доверия не запускаются: ${mcp.pending.join(", ")}.`,
      hint: "Проверьте команду и нажмите «Проверить и доверять» — или отключите сервер.",
    });
  }
  if (env && env.profile.dependency && env.profile.installedKitVersion && env.profile.installedKitVersion !== env.kit.version) {
    recommendations.push({
      id: "kit-version",
      level: "warn",
      text: `Установлен kit ${env.profile.installedKitVersion}, источник — ${env.kit.version}.`,
      hint: "Обновите пакет и перезапустите DSH; профиль перезаписывается только после закрытия окна.",
    });
  }
  return recommendations;
}

export function collectTuneMetrics(options = {}) {
  const home = path.resolve(options.home || defaultHome());
  const repoPath = path.resolve(options.repoPath || KIT_ROOT);
  const now = options.now instanceof Date ? options.now : new Date();
  const env = detectEnvironment({ home, repoPath, profile: options.profile, skipExternal: true, now });
  const cost = readSkillCost(repoPath);
  const usage = readSkillUsage(home, { now });
  const recommendations = buildRecommendations({ cost, usage, mcp: env.mcp, env });
  const cpus = os.cpus();
  return {
    schema: DIAGNOSTICS_SCHEMA,
    kitVersion: env.kit.version,
    measuredAt: now.toISOString(),
    machine: {
      platform: `${process.platform} ${process.arch}`,
      osRelease: os.release(),
      cpu: cpus[0]?.model?.trim() ?? "unknown",
      cores: cpus.length,
      ramGb: Math.round((os.totalmem() / (1024 * 1024 * 1024)) * 10) / 10,
      node: process.versions.node,
    },
    profile: {
      name: env.profile.name,
      installedKitVersion: env.profile.installedKitVersion,
      bundles: env.profile.bundles,
    },
    skills: {
      count: cost.rows.length,
      totalTokens: cost.totalTokens,
      totalReferenceTokens: cost.totalReferences,
      budget: SKILL_CORE_BUDGET,
      maxTokens: cost.rows[0]?.tokens ?? 0,
      maxSkill: cost.rows[0]?.name ?? null,
      over: cost.over.map((row) => ({ name: row.name, tokens: row.tokens })),
    },
    usage,
    mcp: {
      servers: env.mcp.servers.length,
      enabled: env.mcp.enabled.length,
      trusted: env.mcp.trusted.length,
      pending: env.mcp.pending,
    },
    disk: env.disk,
    recommendations,
  };
}

export function tuneReportPath(home) {
  return path.join(path.resolve(home || defaultHome()), "kit-tune.json");
}

export function writeTuneReport(home, report) {
  const file = tuneReportPath(home);
  writeAtomic(file, `${JSON.stringify(report, null, 2)}\n`);
  return file;
}

/**
 * Persist the measurements into kit.settings.json under `tuning`.
 * Behaviour does not change: this block is a record for future versions.
 * The previous settings file is copied to kit.settings.json.bak-<stamp>.
 */
export function applyTune(home, report, { now = new Date() } = {}) {
  const resolvedHome = path.resolve(home || defaultHome());
  const settingsFile = path.join(resolvedHome, "kit.settings.json");
  const settings = readJson(settingsFile) ?? {};
  const stamp = now.toISOString().replace(/[-:]/gu, "").replace("T", "-").slice(0, 15);
  const backup = `${settingsFile}.bak-${stamp}`;
  if (statSafe(settingsFile)) fs.copyFileSync(settingsFile, backup);
  const tuning = {
    schema: DIAGNOSTICS_SCHEMA,
    kitVersion: report.kitVersion,
    measuredAt: report.measuredAt,
    updatedAt: now.toISOString(),
    skillBudget: report.skills.budget,
    skillCatalogTokens: report.skills.totalTokens,
    skillCoreMaxTokens: report.skills.maxTokens,
    recommendations: report.recommendations.map((item) => item.id),
  };
  const next = { ...settings, tuning };
  writeAtomic(settingsFile, `${JSON.stringify(next, null, 2)}\n`);
  return { settingsFile, backup: statSafe(backup) ? backup : null, tuning };
}

export function formatTune(report, applyResult) {
  const lines = [`DSH Desktop Kit ${report.kitVersion} — замеры (${report.measuredAt})`, ""];
  lines.push(`Машина: ${report.machine.cpu}, ${report.machine.cores} потоков, ${report.machine.ramGb} ГБ RAM, Node ${report.machine.node}`);
  lines.push(`Навыки: ${report.skills.count}, ядра ${report.skills.totalTokens} токенов, максимум ${report.skills.maxSkill} ${report.skills.maxTokens}/${report.skills.budget}`);
  lines.push(`References: ${report.skills.totalReferenceTokens} токенов грузятся только по необходимости.`);
  if (report.usage.available) {
    lines.push(`Загрузки навыков за ${report.usage.windowDays} дней: ${report.usage.events}${report.usage.bySkill.length > 0 ? `, топ: ${report.usage.bySkill.slice(0, 3).map((item) => `${item.name}×${item.count}`).join(", ")}` : ""}`);
  } else {
    lines.push("Загрузки навыков: телеметрии пока нет.");
  }
  lines.push(`MCP: ${report.mcp.servers} серверов, включено ${report.mcp.enabled}, доверено ${report.mcp.trusted}${report.mcp.pending.length > 0 ? `, без доверия: ${report.mcp.pending.join(", ")}` : ""}`);
  lines.push(`Диск: ${report.disk.freeGb ?? "?"} ГБ свободно из ${report.disk.totalGb ?? "?"}.`);
  if (report.recommendations.length > 0) {
    lines.push("");
    lines.push("Рекомендации");
    for (const item of report.recommendations) lines.push(`  [${item.level}] ${item.text}\n        ${item.hint}`);
  }
  lines.push("");
  if (applyResult) {
    lines.push(`Замеры записаны: ${applyResult.settingsFile}`);
    if (applyResult.backup) lines.push(`Бэкап настроек: ${applyResult.backup}`);
    lines.push("Поведение не изменилось: блок tuning — это запись замеров для будущих версий.");
  }
  return lines.join("\n");
}

export { KIT_ROOT };
