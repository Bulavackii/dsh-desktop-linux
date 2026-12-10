#!/usr/bin/env node
/**
 * Safe update for dsh-desktop-kit in a DSH profile.
 *
 *   node tools/update.mjs                 # print the plan (default)
 *   node tools/update.mjs --apply         # require DSH closed, then install
 *   node tools/update.mjs --profile desktop --target latest
 *   node tools/update.mjs --verify        # read installed version
 *
 * The link→npm transition is the risky part: the old junction is renamed (not
 * recursively deleted), the profile manifest/lock is backed up, and the
 * original junction is restored if pnpm fails.
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { backupProfile, dshIsRunning, planKitUpdate, readProfileKit } from "../lib/kit-update.js";

const args = process.argv.slice(2);
const has = (flag) => args.includes(flag);
const valueOf = (flag) => {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : undefined;
};
const profile = valueOf("--profile") || "desktop";
const target = valueOf("--target") || "latest";

function dshCommand() {
  const command = spawnSync("where", ["dsh"], { encoding: "utf8", windowsHide: true });
  if (command.status === 0) return command.stdout.trim().split(/\r?\n/u)[0];
  const fallback = path.join(process.env.LOCALAPPDATA || "", "Programs", "DeepSeek Harness", "resources", "runtime", "cli", "bin", "dsh.cmd");
  return fs.existsSync(fallback) ? fallback : "dsh";
}

if (has("--verify")) {
  const kit = readProfileKit({ profile });
  console.log(JSON.stringify({ profile, dependency: kit.dependency, installedVersion: kit.installedVersion, linked: kit.linked }, null, 2));
  process.exit(kit.installedVersion ? 0 : 1);
}

const plan = planKitUpdate({ profile, target, running: dshIsRunning() });
console.log(plan.text);
if (!has("--apply")) process.exit(0);

if (plan.running && !has("--force")) {
  console.error("\nupdate: DSH запущен. Закройте окно и повторите (или --force, на свой риск).");
  process.exit(2);
}
if (target === "latest" && plan.linked && !has("--force")) {
  console.error("\nupdate: link→npm без точной версии опасен. Укажите --target <версия> (или --force).");
  process.exit(2);
}

const { backupDir, kit } = backupProfile({ profile });
console.log(`update: backup ${backupDir}`);
const nodeModules = path.join(kit.profileDir, "node_modules");
const kitPath = path.join(nodeModules, "dsh-desktop-kit");
const junctionBackup = path.join(nodeModules, `dsh-desktop-kit.preupdate-${Date.now()}`);
let detached = false;
try {
  if (kit.linked) {
    fs.renameSync(kitPath, junctionBackup);
    detached = true;
    console.log(`update: junction отцеплен → ${junctionBackup}`);
  }
  const dsh = dshCommand();
  const install = spawnSync(dsh, ["plugin", "--profile", profile, "add", `dsh-desktop-kit@${target}`], {
    stdio: "inherit",
    shell: false,
    windowsHide: true,
  });
  if (install.status !== 0) throw new Error(`dsh plugin add exited with ${install.status}`);
  const after = readProfileKit({ profile });
  console.log(`update: установлено ${after.installedVersion ?? "?"} (${after.dependency ?? "?"})`);
  if (detached) fs.rmSync(junctionBackup, { recursive: false, force: true });
  process.exit(0);
} catch (error) {
  console.error(`update: ${error instanceof Error ? error.message : String(error)}`);
  if (detached) {
    try {
      fs.renameSync(junctionBackup, kitPath);
      console.error("update: оригинальный junction восстановлен");
    } catch {
      console.error(`update: восстановите вручную: ${junctionBackup} → ${kitPath}`);
    }
  }
  process.exit(1);
}
