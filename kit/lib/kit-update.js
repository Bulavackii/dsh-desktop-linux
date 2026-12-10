/**
 * Safe plan for updating the kit in a profile.
 *
 * The dangerous case is a `link:` dependency: pnpm replaces the junction and
 * on Windows a recursive delete can walk into the linked repository (it once
 * removed `.git/HEAD`, `config` and `index`). This module only plans; the
 * actual apply is `tools/update.mjs`, which detaches the junction first and
 * backs everything up.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

export function dshHome(explicit) {
  return explicit || process.env.DSH_HOME || path.join(os.homedir(), ".dsh");
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

export function dshIsRunning() {
  try {
    if (process.platform === "win32") {
      const result = spawnSync("tasklist", ["/FI", "IMAGENAME eq DeepSeek Harness.exe", "/NH"], {
        timeout: 4000,
        windowsHide: true,
        encoding: "utf8",
      });
      return `${result.stdout ?? ""}`.includes("DeepSeek Harness");
    }
    return spawnSync("pgrep", ["-f", "DeepSeek Harness"], { timeout: 4000 }).status === 0;
  } catch {
    return false;
  }
}

export function readProfileKit({ home, profile = "desktop" } = {}) {
  const profileDir = path.join(dshHome(home), "profiles", profile);
  const manifestFile = path.join(profileDir, "package.json");
  const manifest = readJson(manifestFile);
  const dependency = manifest?.dependencies?.["dsh-desktop-kit"] ?? null;
  const installedFile = path.join(profileDir, "node_modules", "dsh-desktop-kit", "package.json");
  const installed = readJson(installedFile);
  let linked = false;
  try {
    linked = fs.lstatSync(path.join(profileDir, "node_modules", "dsh-desktop-kit")).isSymbolicLink();
  } catch {
    linked = false;
  }
  return { profile, profileDir, manifestFile, dependency, installedVersion: installed?.version ?? null, linked };
}

export function planKitUpdate({ home, profile = "desktop", repoPath = "", target = "latest", running = dshIsRunning() } = {}) {
  const kit = readProfileKit({ home, profile });
  const sourcePackage = repoPath ? readJson(path.join(repoPath, "package.json")) : null;
  const localVersion = sourcePackage?.version ?? null;
  const linked = typeof kit.dependency === "string" && kit.dependency.startsWith("link:");
  const steps = [
    { id: "backup", title: "Бэкап манифеста и lock профиля", status: "todo", command: `copy package.json + pnpm-lock.yaml` },
    {
      id: "detach",
      title: linked ? "Отцепить junction (link → npm)" : "Источник уже npm",
      status: linked ? "todo" : "skip",
      command: linked ? `rename node_modules/dsh-desktop-kit → .preupdate-kit` : "—",
    },
    {
      id: "install",
      title: `Установить dsh-desktop-kit@${target}`,
      status: "todo",
      command: `dsh plugin --profile ${profile} add dsh-desktop-kit@${target}`,
    },
    { id: "verify", title: "Проверить версию и client.js", status: "todo", command: "node tools/update.mjs --verify (или /kit doctor)" },
    { id: "restart", title: "Перезапустить DSH", status: running ? "blocked" : "todo", note: running ? "DSH запущен: закройте окно перед apply" : "окно можно открыть после установки" },
  ];
  const warnings = [];
  if (linked) warnings.push("Источник — link: обновление заменит junction; tools/update.mjs отцепит его без рекурсивного удаления.");
  if (kit.linked) warnings.push("node_modules/dsh-desktop-kit сейчас junction — pnpm prune может пройти внутрь репозитория.");
  if (running) warnings.push("DSH запущен: apply заблокирован, пока окно не закрыто.");
  if (target === "latest" && localVersion) warnings.push(`В источнике ${localVersion}; при публикации npm latest может отличаться.`);
  return {
    ok: true,
    home: dshHome(home),
    profile,
    dependency: kit.dependency,
    installedVersion: kit.installedVersion,
    localVersion,
    linked,
    running,
    target,
    warnings,
    steps,
    text: [
      `DSH Desktop Kit — план обновления (${profile})`,
      `зависимость: ${kit.dependency ?? "нет"} · установлено: ${kit.installedVersion ?? "нет"} · в источнике: ${localVersion ?? "—"}`,
      ...steps.map((step) => `[${step.status}] ${step.title}${step.note ? ` — ${step.note}` : ""}\n       ${step.command}`),
      ...(warnings.length > 0 ? ["", "Предупреждения:", ...warnings.map((item) => `- ${item}`)] : []),
      "",
      "Применить: закройте DSH и запустите `node tools/update.mjs --apply` (или `--apply --profile <имя>`).",
    ].join("\n"),
  };
}

export function backupProfile({ home, profile = "desktop" } = {}) {
  const kit = readProfileKit({ home, profile });
  const stamp = new Date().toISOString().replace(/[-:T.Z]/gu, "").slice(0, 14);
  const backupDir = path.join(kit.profileDir, `backup-kit-update-${stamp}`);
  fs.mkdirSync(backupDir, { recursive: true });
  for (const file of ["package.json", "pnpm-lock.yaml", "cordis.patch.yml"]) {
    const source = path.join(kit.profileDir, file);
    if (fs.existsSync(source)) fs.copyFileSync(source, path.join(backupDir, file));
  }
  return { backupDir, kit };
}
