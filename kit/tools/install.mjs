#!/usr/bin/env node
/**
 * Install dsh-desktop-kit into a DeepSeek Harness profile on Linux, macOS or Windows.
 *
 *   node tools/install.mjs --plan          # show the environment and the plan, write nothing
 *   node tools/install.mjs --plan --json   # machine-readable plan (tests)
 *   node tools/install.mjs                 # interactive install (asks one question)
 *   node tools/install.mjs --yes           # unattended install for scripts and CI
 *
 * The kit is linked from this folder; the bundle is added to dsh.profile.bundles and the DSH
 * launcher is asked to run pnpm. Skills are copied by the kit itself on first start, so nothing else
 * is written into the profile.
 */
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { spawnSync } from "node:child_process";
import {
  PACKAGE_NAME,
  compareVersions,
  detectEnvironment,
  formatDoctor,
  formatPlan,
} from "./kit-env.mjs";

/** Parse `--name value` and boolean flags without a dependency. */
export function parseArgs(argv) {
  const options = { profile: undefined, dshHome: undefined, repoPath: undefined };
  const flags = new Set();
  for (let index = 0; index < argv.length; index += 1) {
    const item = argv[index];
    if (!item.startsWith("--")) continue;
    const [key, inline] = item.slice(2).split("=", 2);
    if (inline !== undefined) {
      options[key] = inline;
    } else if (["profile", "dsh-home", "repo-path"].includes(key) && argv[index + 1] && !argv[index + 1].startsWith("--")) {
      options[key] = argv[index + 1];
      index += 1;
    } else {
      flags.add(key);
    }
  }
  return { options, flags };
}

/** Run an executable with inherited stdio; .cmd/.bat wrappers need a shell on Windows. */
export function runStep(command, args, options = {}) {
  const needsShell = process.platform === "win32" && /\.(cmd|bat)$/iu.test(command);
  const result = spawnSync(command, args, {
    stdio: options.quiet ? "pipe" : "inherit",
    shell: needsShell,
    windowsHide: true,
    encoding: "utf8",
  });
  return { status: result.status ?? 1, stdout: result.stdout ?? "", stderr: result.stderr ?? "", error: result.error };
}

/** Copy package.json and cordis.patch.yml into a timestamped backup folder. */
export function backupProfile(profile) {
  const stamp = new Date().toISOString().replace(/[-:]/gu, "").replace("T", "-").slice(0, 15);
  const backupDir = path.join(profile.dir, `backup-kit-${stamp}`);
  fs.mkdirSync(backupDir, { recursive: true });
  if (fs.existsSync(profile.manifestPath)) {
    fs.copyFileSync(profile.manifestPath, path.join(backupDir, "package.json"));
  }
  if (fs.existsSync(profile.patchPath)) {
    fs.copyFileSync(profile.patchPath, path.join(backupDir, "cordis.patch.yml"));
  }
  return backupDir;
}

/** Restore the backed-up manifest after a failed install. */
export function restoreProfile(profile, backupDir) {
  const manifest = path.join(backupDir, "package.json");
  if (fs.existsSync(manifest)) fs.copyFileSync(manifest, profile.manifestPath);
  const patchBackup = path.join(backupDir, "cordis.patch.yml");
  if (fs.existsSync(patchBackup)) fs.copyFileSync(patchBackup, profile.patchPath);
}

/** Add the kit to dsh.profile.bundles without touching the rest of the manifest. */
export function enableBundle(manifestPath) {
  const text = fs.readFileSync(manifestPath, "utf8");
  const manifest = JSON.parse(text);
  manifest.dsh ??= {};
  manifest.dsh.profile ??= {};
  const bundles = Array.isArray(manifest.dsh.profile.bundles) ? manifest.dsh.profile.bundles : [];
  if (!bundles.includes(PACKAGE_NAME)) bundles.push(PACKAGE_NAME);
  manifest.dsh.profile.bundles = bundles;
  fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
}

/** Ask one yes/no question on an interactive terminal. */
export function ask(question) {
  return new Promise(resolve => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question(question, answer => {
      rl.close();
      resolve(/^(y|yes|д|да)$/iu.test(answer.trim()));
    });
  });
}

async function main(argv) {
  const { options, flags } = parseArgs(argv);
  const environment = detectEnvironment({
    repoPath: options["repo-path"],
    dshHome: options["dsh-home"],
    profile: options.profile,
    skipExternal: flags.has("skip-external"),
  });

  if (flags.has("plan")) {
    if (flags.has("json")) {
      process.stdout.write(`${JSON.stringify({ environment, plan: environment.plan }, null, 2)}\n`);
    } else {
      console.log(formatDoctor(environment));
      console.log();
      console.log(formatPlan(environment));
    }
    process.exit(environment.ok ? 0 : 1);
  }

  console.log(formatDoctor(environment));
  console.log();
  console.log(formatPlan(environment));
  console.log();

  if (environment.plan.blocked) {
    console.error("Есть блокеры — исправьте их и запустите снова.");
    process.exit(1);
  }

  const sameVersion = environment.kit.version && environment.profile.installedVersion
    && compareVersions(environment.profile.installedVersion, environment.kit.version) === 0;
  let confirmed;
  if (flags.has("yes")) {
    confirmed = true;
  } else if (process.stdin.isTTY && !flags.has("no-interactive")) {
    confirmed = await ask(
      sameVersion
        ? `Kit ${environment.kit.version} уже установлен. Переустановить из источника? [y/N] `
        : `Установить DSH Desktop Kit ${environment.kit.version ?? ""} в профиль «${environment.profileName}»? [Y/n] `,
    );
  } else {
    console.error("Нет интерактивного ввода: запустите с --yes (установить) или --plan (только план).");
    process.exit(1);
  }
  if (!confirmed) {
    console.log("Отменено. Ничего не изменено.");
    process.exit(0);
  }

  console.log();
  console.log("==> Резервная копия манифеста профиля");
  const backupDir = backupProfile(environment.profile);
  console.log(`Резервная копия: ${backupDir}`);
  try {
    console.log();
    console.log("==> Установка пакета через launcher DSH (pnpm)");
    if (!environment.dsh.path) throw new Error("CLI dsh не найден");
    const add = runStep(environment.dsh.path, ["plugin", "--profile", environment.profileName, "add", environment.kit.repoPath]);
    if (add.status !== 0) {
      throw new Error(`dsh plugin add завершился с кодом ${add.status}. Смотрите вывод выше.`);
    }

    console.log();
    console.log("==> Включение bundle в манифесте профиля");
    enableBundle(environment.profile.manifestPath);

    const after = detectEnvironment({
      repoPath: environment.kit.repoPath,
      dshHome: environment.dshHome,
      profile: environment.profileName,
      skipExternal: true,
    });
    if (!after.profile.manifestExists || after.profile.packageKind === "missing") {
      throw new Error(`пакет не появился в ${environment.profile.dir}/node_modules`);
    }
    console.log(`Пакет на месте: ${PACKAGE_NAME} ${after.profile.installedVersion ?? "версия неизвестна"}`);
  } catch (error) {
    console.error();
    console.error(`Ошибка: ${error instanceof Error ? error.message : String(error)}`);
    if (flags.has("no-rollback") !== true) {
      restoreProfile(environment.profile, backupDir);
      console.error(`Манифест восстановлен из ${backupDir}.`);
    }
    process.exit(1);
  }

  console.log();
  console.log("==> Готово");
  console.log("1. Запустите DeepSeek Harness (перезапустите, если он был открыт).");
  console.log("2. Settings -> Plugins: «dsh-desktop-kit» включён.");
  console.log(`3. При первом старте kit скопирует недостающие навыки в ${path.join(environment.dshHome, "skills")}.`);
  console.log("4. Проверка: /kit doctor, /kit plan, /kit status.");
  console.log();
  console.log(`Откат: node tools/uninstall.mjs, или верните package.json из ${backupDir}.`);
}

const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]).endsWith(path.join("tools", "install.mjs"));
if (invokedDirectly) {
  main(process.argv.slice(2)).catch(error => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
}
