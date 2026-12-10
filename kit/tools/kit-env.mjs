/**
 * Cross-platform environment probe and install plan for dsh-desktop-kit.
 *
 * The kit used to ship only PowerShell drivers (install.ps1 / doctor.ps1 / uninstall.ps1), so Linux
 * and macOS users had no supported install at all, and both drivers depended on tools/kit-env.ps1
 * which the published npm package did not include. This module is the single no-dependency
 * implementation every platform can run through Node.js — including the Node runtime that the
 * DeepSeek Harness desktop client already bundles:
 *
 *   node tools/install.mjs --plan     # print the plan, write nothing
 *   node tools/install.mjs            # interactive install
 *   node tools/install.mjs --yes      # unattended install (CI)
 *   node tools/doctor.mjs [--json]    # diagnosis, exit 1 when a blocking problem exists
 *   node tools/uninstall.mjs [--remove-skills]
 *
 * The Windows .ps1 drivers keep working for users without Node on PATH and delegate to these scripts
 * when they find a runtime.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

/** Absolute path of the kit root (the folder that contains this tools/ directory). */
export const KIT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const PACKAGE_NAME = "dsh-desktop-kit";

/** Resolve the DSH home the same way the DSH CLI does. */
export function resolveDshHome(explicit) {
  if (explicit) return path.resolve(explicit);
  if (process.env.DSH_HOME) return path.resolve(process.env.DSH_HOME);
  const home = process.env.USERPROFILE || process.env.HOME || os.homedir();
  return path.join(home, ".dsh");
}

/** Read one JSON file; returns undefined when it is missing or unreadable. */
export function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return undefined;
  }
}

/** Where a DSH CLI may live when it is not on PATH. */
export function dshCandidates() {
  const home = process.env.USERPROFILE || process.env.HOME || os.homedir();
  const candidates = [];
  if (process.platform === "win32") {
    const localAppData = process.env.LOCALAPPDATA || path.join(home, "AppData", "Local");
    candidates.push(path.join(localAppData, "Programs", "DeepSeek Harness", "resources", "runtime", "cli", "bin", "dsh.cmd"));
    candidates.push(path.join(localAppData, "Programs", "DeepSeek Harness", "resources", "runtime", "cli", "bin", "dsh.exe"));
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

/** Find an executable on PATH without spawning a shell. */
export function findOnPath(command) {
  const names = process.platform === "win32" ? [command, `${command}.cmd`, `${command}.exe`] : [command];
  const directories = (process.env.PATH || "").split(path.delimiter).filter(Boolean);
  for (const directory of directories) {
    for (const name of names) {
      const candidate = path.join(directory, name);
      try {
        fs.accessSync(candidate, fs.constants.X_OK);
        return candidate;
      } catch {
        /* keep looking */
      }
    }
  }
  return undefined;
}

/** First runnable DSH CLI, or undefined. */
export function findDshCli() {
  const onPath = findOnPath("dsh");
  if (onPath) return onPath;
  for (const candidate of dshCandidates()) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return undefined;
}

/** Run a command and return trimmed stdout, or undefined when it fails. */
export function runCapture(command, args, options = {}) {
  try {
    return execFileSync(command, args, {
      encoding: "utf8",
      timeout: options.timeoutMs ?? 30_000,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  } catch {
    return undefined;
  }
}

/** Whether a DeepSeek Harness desktop process is running (best effort per platform). */
export function isHostRunning() {
  if (process.platform === "win32") {
    const out = runCapture("tasklist", ["/FI", "IMAGENAME eq DeepSeek Harness.exe", "/NH"]);
    return typeof out === "string" && out.toLowerCase().includes("deepseek harness.exe");
  }
  const out = runCapture("ps", ["-A", "-o", "comm="]);
  if (typeof out !== "string") return false;
  return out
    .split("\n")
    .map(line => line.trim().toLowerCase())
    .some(line => line.includes("deepseek harness") || line === "deepseek-harness" || line === "deepseek harness");
}

/** Node runtime reported by the DSH desktop client when it bundles one. */
export function bundledNodeCandidates() {
  const home = process.env.USERPROFILE || process.env.HOME || os.homedir();
  if (process.platform === "win32") {
    const localAppData = process.env.LOCALAPPDATA || path.join(home, "AppData", "Local");
    return [
      path.join(localAppData, "Programs", "DeepSeek Harness", "resources", "runtime", "primary-runtime", "dependencies", "node", "bin", "node.exe"),
    ];
  }
  if (process.platform === "darwin") {
    return [
      "/Applications/DeepSeek Harness.app/Contents/Resources/runtime/primary-runtime/dependencies/node/bin/node",
    ];
  }
  const candidates = [
    "/opt/DeepSeek Harness/resources/runtime/primary-runtime/dependencies/node/bin/node",
  ];
  try {
    const runtimes = path.join(home, ".dsh", "dsh-runtimes");
    for (const entry of fs.readdirSync(runtimes)) {
      candidates.push(path.join(runtimes, entry, "dependencies", "node", "bin", "node"));
    }
  } catch {
    /* no runtimes directory */
  }
  return candidates;
}

/** Version string of the installed kit package, or undefined. */
export function readKitVersion(repoPath = KIT_ROOT) {
  const manifest = readJson(path.join(repoPath, "package.json"));
  return typeof manifest?.version === "string" ? manifest.version : undefined;
}

/** Summary of one profile: dependency, bundle switch and the linked package. */
export function inspectProfile({ dshHome, profile }) {
  const dir = path.join(dshHome, "profiles", profile);
  const manifestPath = path.join(dir, "package.json");
  const patchPath = path.join(dir, "cordis.patch.yml");
  const manifest = readJson(manifestPath);
  const nodeModules = path.join(dir, "node_modules");
  const packageDir = path.join(nodeModules, PACKAGE_NAME);
  let packageKind = "missing";
  let linkedTarget;
  try {
    const stat = fs.lstatSync(packageDir);
    if (stat.isSymbolicLink()) {
      packageKind = "link";
      linkedTarget = fs.readlinkSync(packageDir);
    } else {
      packageKind = "directory";
    }
  } catch {
    /* missing */
  }
  const installedVersion = packageKind === "missing" ? undefined : readKitVersion(packageDir);
  const bundles = Array.isArray(manifest?.dsh?.profile?.bundles) ? manifest.dsh.profile.bundles : [];
  const dependency = typeof manifest?.dependencies?.[PACKAGE_NAME] === "string"
    ? manifest.dependencies[PACKAGE_NAME]
    : undefined;
  let stale = [];
  try {
    stale = fs
      .readdirSync(nodeModules)
      .filter(entry => entry.startsWith(`${PACKAGE_NAME}_tmp_`));
  } catch {
    /* no node_modules */
  }
  return {
    dir,
    manifestPath,
    patchPath,
    manifestExists: manifest !== undefined,
    manifest,
    dependency,
    bundleEnabled: bundles.includes(PACKAGE_NAME),
    bundles,
    packageKind,
    linkedTarget,
    installedVersion,
    stale,
  };
}

/** Skill synchronisation state written by the kit host on first start. */
export function inspectSkills(dshHome) {
  const stateFile = path.join(dshHome, "skills", ".dsh-kit-skills.json");
  const state = readJson(stateFile);
  const names = state?.skills && typeof state.skills === "object" ? Object.keys(state.skills) : [];
  const conflicts = state?.conflicts && typeof state.conflicts === "object" ? Object.keys(state.conflicts) : [];
  let count = 0;
  try {
    count = fs.readdirSync(path.join(dshHome, "skills"), { withFileTypes: true }).filter(entry => entry.isDirectory()).length;
  } catch {
    /* folder does not exist yet */
  }
  return { stateFile, state, packaged: names.length, conflicts, count };
}

/** Compare two dotted versions numerically; returns -1, 0 or 1. */
export function compareVersions(left, right) {
  const parse = value => String(value || "0").split(/[.+-]/u).map(part => Number.parseInt(part, 10) || 0);
  const a = parse(left);
  const b = parse(right);
  for (let index = 0; index < Math.max(a.length, b.length); index += 1) {
    const x = a[index] ?? 0;
    const y = b[index] ?? 0;
    if (x !== y) return x < y ? -1 : 1;
  }
  return 0;
}

/** Ordered checklist of what an install will do. */
export function planInstall(environment) {
  const steps = [
    `Сделать резервную копию ${path.join(environment.profile.dir, "package.json")} и cordis.patch.yml`,
    `Поставить пакет: ${environment.dsh.path ?? "<dsh>"} plugin --profile ${environment.profileName} add "${environment.kit.repoPath}"`,
    `Включить bundle «${PACKAGE_NAME}» в dsh.profile.bundles профиля`,
    "Проверить, что профиль видит пакет и версию",
    "Перезапустить DeepSeek Harness — при первом старте kit скопирует недостающие навыки",
  ];
  const warnings = [];
  const problems = [];
  if (!environment.kit.version) problems.push(`package.json не найден в ${environment.kit.repoPath}`);
  if (!environment.profile.manifestExists) {
    problems.push(
      `профиль «${environment.profileName}» не найден (${environment.profile.dir}). ` +
        "Запустите DeepSeek Harness один раз, закройте его и повторите.",
    );
  }
  if (environment.external && !environment.dsh.path) {
    problems.push("CLI dsh не найден. Установите DeepSeek Harness, запустите его один раз и повторите.");
  }
  if (environment.hostRunning) {
    warnings.push("DeepSeek Harness запущен: закройте приложение, чтобы профиль не записался дважды.");
  }
  if (environment.profile.packageKind === "link") {
    warnings.push("Сейчас пакет подключён символической ссылкой (dev-режим): установка заменит её настоящим пакетом.");
  }
  if (environment.profile.stale.length > 0) {
    warnings.push(
      `Найдены временные каталоги pnpm (${environment.profile.stale.join(", ")}). ` +
        "В Windows они дают EPERM — удалите их перед установкой.",
    );
  }
  if (environment.kit.version && environment.profile.installedVersion
      && compareVersions(environment.profile.installedVersion, environment.kit.version) === 0) {
    warnings.push(`Версия ${environment.kit.version} уже установлена: установка переустановит её из источника.`);
  }
  return { blocked: problems.length > 0, problems, warnings, steps };
}

/** Full environment probe shared by doctor and install. */
export function detectEnvironment(options = {}) {
  const repoPath = path.resolve(options.repoPath ?? KIT_ROOT);
  const dshHome = resolveDshHome(options.dshHome);
  const profileName = options.profile ?? process.env.DSH_PROFILE ?? "desktop";
  const external = options.skipExternal !== true;
  const dshPath = external ? findDshCli() : undefined;
  const dshVersion = dshPath ? runCapture(dshPath, ["--version"]) : undefined;
  const kitVersion = readKitVersion(repoPath);
  const profile = inspectProfile({ dshHome, profile: profileName });
  const skills = inspectSkills(dshHome);
  const hostRunning = external ? isHostRunning() : false;
  const environment = {
    generatedAt: new Date().toISOString(),
    platform: process.platform,
    arch: process.arch,
    node: process.version,
    repository: repoPath,
    dshHome,
    profileName,
    external,
    dsh: { path: dshPath, version: dshVersion },
    kit: { repoPath, version: kitVersion },
    profile,
    skills,
    hostRunning,
  };
  const plan = planInstall(environment);
  environment.plan = plan;
  environment.ok = !plan.blocked;
  /* Installed means the profile both depends on the kit and enables its bundle. */
  environment.installed = Boolean(
    profile.manifestExists && profile.dependency !== undefined && profile.bundleEnabled,
  );
  return environment;
}

/** Human-readable diagnosis. */
export function formatDoctor(environment) {
  const lines = [
    `Платформа: ${environment.platform}/${environment.arch} · Node ${environment.node}`,
    `DSH home:  ${environment.dshHome}`,
    `Профиль:   ${environment.profile.dir}`,
    `Пакет:     ${PACKAGE_NAME} ${environment.kit.version ?? "(package.json не найден)"}`,
    `CLI dsh:   ${environment.dsh.path ? `${environment.dsh.path} (${environment.dsh.version ?? "версия неизвестна"})` : "не найден"}`,
  ];
  if (!environment.profile.manifestExists) {
    lines.push("Манифест профиля: НЕ НАЙДЕН");
  } else {
    lines.push(`Зависимость:      ${environment.profile.dependency ?? "не установлена"}`);
    lines.push(`Bundle:          ${environment.profile.bundleEnabled ? "включён" : "не включён"}`);
    lines.push(`Пакет в профиле:  ${environment.profile.installedVersion ?? "отсутствует"}` +
      (environment.profile.packageKind === "link" ? " (символическая ссылка)" : ""));
    if (environment.profile.stale.length > 0) {
      lines.push(`Временные каталоги pnpm: ${environment.profile.stale.join(", ")}`);
    }
  }
  const skills = environment.skills;
  lines.push(
    `Навыки:          ${skills.count} каталог(ов), состояние ${skills.state ? "записано" : "ещё не записано"}` +
      (skills.state ? ` (пакетных ${skills.packaged}, конфликтов ${skills.conflicts.length})` : ""),
  );
  lines.push(`Хост запущен:    ${environment.hostRunning ? "да — рекомендуется закрыть перед установкой" : "нет"}`);
  if (environment.plan.problems.length > 0) {
    lines.push("", "Блокеры:");
    for (const problem of environment.plan.problems) lines.push(`  - ${problem}`);
  }
  if (environment.plan.warnings.length > 0) {
    lines.push("", "Предупреждения:");
    for (const warning of environment.plan.warnings) lines.push(`  - ${warning}`);
  }
  if (!environment.installed && environment.profile.manifestExists) {
    lines.push("", "Kit не установлен в этот профиль: запустите ./install.sh (или node tools/install.mjs).");
  }
  lines.push(
    "",
    environment.ok && environment.installed
      ? "Всё на месте."
      : environment.ok
        ? "Окружение готово, kit не установлен."
        : "Есть проблемы — см. выше.",
  );
  return lines.join("\n");
}

/** Human-readable plan. */
export function formatPlan(environment) {
  const lines = ["План установки:"];
  for (const [index, step] of environment.plan.steps.entries()) lines.push(`  ${index + 1}. ${step}`);
  if (environment.plan.warnings.length > 0) {
    lines.push("", "Предупреждения:");
    for (const warning of environment.plan.warnings) lines.push(`  - ${warning}`);
  }
  return lines.join("\n");
}

/** Template config path used by doctor to explain where settings live. */
export function kitDiagnosticsHint() {
  return "Диагностика после установки: /kit doctor, /kit plan, /kit status (в окне DeepSeek Harness).";
}
