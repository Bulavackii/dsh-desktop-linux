#!/usr/bin/env node
/**
 * Remove dsh-desktop-kit from a DeepSeek Harness profile on Linux, macOS and Windows.
 *
 *   node tools/uninstall.mjs                    # disable the bundle and remove the package
 *   node tools/uninstall.mjs --remove-skills    # also delete the bundled skill folders
 *   node tools/uninstall.mjs --plan             # show what would change
 *
 * The profile manifest is backed up first. Skills are deleted only when --remove-skills is passed,
 * because the kit never overwrites a skill the user edited.
 */
import fs from "node:fs";
import path from "node:path";
import { PACKAGE_NAME, detectEnvironment, formatDoctor } from "./kit-env.mjs";
import { ask, backupProfile, parseArgs, runStep } from "./install.mjs";

/** Remove the kit from dsh.profile.bundles. */
export function disableBundle(manifestPath) {
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  const bundles = manifest?.dsh?.profile?.bundles;
  if (Array.isArray(bundles)) {
    manifest.dsh.profile.bundles = bundles.filter(entry => entry !== PACKAGE_NAME);
  }
  fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
}

/** Delete the skill folders that ship with the kit (only ones present in the package). */
export function removeBundledSkills(dshHome, repoPath) {
  const source = path.join(repoPath, "skills");
  const target = path.join(dshHome, "skills");
  const removed = [];
  let entries = [];
  try {
    entries = fs.readdirSync(source, { withFileTypes: true });
  } catch {
    return removed;
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const folder = path.join(target, entry.name);
    try {
      fs.rmSync(folder, { recursive: true, force: true });
      removed.push(entry.name);
    } catch {
      /* keep going: a locked folder can be removed by hand */
    }
  }
  return removed;
}

async function main(argv) {
  const { options, flags } = parseArgs(argv);
  const environment = detectEnvironment({
    repoPath: options["repo-path"],
    dshHome: options["dsh-home"],
    profile: options.profile,
  });

  if (!environment.profile.manifestExists) {
    console.error(`Профиль не найден: ${environment.profile.manifestPath}`);
    process.exit(1);
  }

  if (flags.has("plan")) {
    console.log(formatDoctor(environment));
    console.log();
    console.log(`Будет удалено: bundle «${PACKAGE_NAME}» из ${environment.profile.manifestPath}` +
      (environment.dsh.path ? `, пакет через ${environment.dsh.path}` : ""));
    if (flags.has("remove-skills")) console.log("Навыки пакета будут удалены из " + path.join(environment.dshHome, "skills"));
    process.exit(0);
  }

  if (process.stdin.isTTY && !flags.has("yes")) {
    const confirmed = await ask(`Удалить DSH Desktop Kit из профиля «${environment.profileName}»? [y/N] `);
    if (!confirmed) {
      console.log("Отменено. Ничего не изменено.");
      process.exit(0);
    }
  }

  const backupDir = backupProfile(environment.profile);
  console.log(`Резервная копия: ${backupDir}`);

  console.log();
  console.log("==> Отключение bundle");
  disableBundle(environment.profile.manifestPath);

  console.log("==> Удаление пакета");
  if (environment.dsh.path) {
    const result = runStep(environment.dsh.path, ["plugin", "--profile", environment.profileName, "remove", PACKAGE_NAME]);
    if (result.status !== 0) {
      console.warn(`pnpm remove завершился с кодом ${result.status}; удалите зависимость вручную, если она осталась.`);
    }
  } else {
    console.warn("CLI dsh не найден; отредактируйте package.json вручную.");
  }

  if (flags.has("remove-skills")) {
    console.log();
    console.log("==> Удаление навыков пакета");
    const removed = removeBundledSkills(environment.dshHome, environment.kit.repoPath);
    console.log(removed.length === 0 ? "Навыки не найдены." : `Удалено: ${removed.join(", ")}`);
  }

  console.log();
  console.log("==> Готово");
  console.log(`Перезапустите DeepSeek Harness. Резервная копия: ${backupDir}`);
}

const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]).endsWith(path.join("tools", "uninstall.mjs"));
if (invokedDirectly) {
  main(process.argv.slice(2)).catch(error => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
}
