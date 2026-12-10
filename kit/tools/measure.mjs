#!/usr/bin/env node
/**
 * Measured facts about the kit, generated from the repository itself.
 *
 *   npm run measure            # write docs/measured.json + docs/MEASURED.md
 *   npm run measure -- --check # verify the stored measurements match package.json
 *   npm run measure -- --json  # print the report, write nothing
 *
 * The point is a number with a method: every metric below is reproducible by
 * the command printed in the table, on the machine in docs/measured.json.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

import { readSkillCost, SKILL_CORE_BUDGET } from "../lib/kit-diagnostics.js";

const root = path.resolve(import.meta.dirname, "..");
const check = process.argv.includes("--check");
const asJson = process.argv.includes("--json");
const packageJson = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const version = packageJson.version;

function countDirectories(relative) {
  try {
    return fs.readdirSync(path.join(root, relative), { withFileTypes: true }).filter((entry) => entry.isDirectory()).length;
  } catch {
    return 0;
  }
}

function countFiles(relative, extension) {
  let count = 0;
  const walk = (directory) => {
    let entries = [];
    try {
      entries = fs.readdirSync(directory, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(directory, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (!extension || entry.name.endsWith(extension)) count += 1;
    }
  };
  walk(path.join(root, relative));
  return count;
}

function sizeOf(relative) {
  try {
    return fs.statSync(path.join(root, relative)).size;
  } catch {
    return 0;
  }
}

function packMetrics() {
  const args = process.platform === "win32" ? ["/d", "/s", "/c", "npm pack --dry-run --json --ignore-scripts"] : ["pack", "--dry-run", "--json", "--ignore-scripts"];
  const command = process.platform === "win32" ? "cmd.exe" : "npm";
  const result = spawnSync(command, args, { cwd: root, encoding: "utf8", timeout: 180000 });
  if (result.status !== 0) return {};
  try {
    const payload = JSON.parse(`${result.stdout ?? ""}`.trim());
    const entry = Array.isArray(payload) ? payload[0] : Object.values(payload ?? {})[0];
    if (!entry) return {};
    return {
      tarballBytes: typeof entry.size === "number" ? entry.size : null,
      unpackedBytes: typeof entry.unpackedSize === "number" ? entry.unpackedSize : null,
      tarballEntries: typeof entry.entryCount === "number" ? entry.entryCount : Array.isArray(entry.files) ? entry.files.length : null,
      tarballName: entry.filename ?? null,
    };
  } catch {
    return {};
  }
}

const reportPath = path.join(root, "docs", "measured.json");
const markdownPath = path.join(root, "docs", "MEASURED.md");

if (check) {
  const stored = (() => {
    try {
      return JSON.parse(fs.readFileSync(reportPath, "utf8"));
    } catch {
      return null;
    }
  })();
  const problems = [];
  if (!stored) problems.push("docs/measured.json отсутствует или не читается");
  if (stored && stored.version !== version) problems.push(`версия ${stored.version} ≠ package.json ${version}`);
  if (stored && (!stored.metrics || Object.keys(stored.metrics).length < 5)) problems.push("в measured.json меньше 5 метрик");
  if (stored && typeof stored.measuredAt !== "string") problems.push("в measured.json нет measuredAt");
  if (problems.length > 0) {
    console.error(`measure: ${problems.join("; ")}. Запустите npm run measure.`);
    process.exit(1);
  }
  console.log(`measure: OK — ${version}, ${Object.keys(stored.metrics).length} метрик, ${stored.measuredAt}`);
  process.exit(0);
}

const cost = readSkillCost(root);
const pack = packMetrics();
const metrics = {
  plugins: countDirectories("plugins"),
  skills: cost.rows.length,
  skillCatalogTokens: cost.totalTokens,
  skillReferenceTokens: cost.totalReferences,
  skillCoreBudget: SKILL_CORE_BUDGET,
  skillCoreMaxTokens: cost.rows[0]?.tokens ?? 0,
  skillCoreMaxName: cost.rows[0]?.name ?? null,
  docsFiles: countFiles("docs", ".md"),
  readmeBytes: sizeOf("README.md"),
  readmeEnBytes: sizeOf("README.en.md"),
  ...pack,
};
const machine = {
  platform: `${process.platform} ${process.arch}`,
  os: `${os.type()} ${os.release()}`,
  cpu: os.cpus()[0]?.model?.trim() ?? "unknown",
  cores: os.cpus().length,
  ramGb: Math.round((os.totalmem() / (1024 * 1024 * 1024)) * 10) / 10,
  node: process.version,
};
const report = {
  schema: 1,
  version,
  measuredAt: new Date().toISOString(),
  command: "npm run measure",
  machine,
  metrics,
};

if (asJson) {
  console.log(JSON.stringify(report, null, 2));
  process.exit(0);
}

fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");

const rows = [
  ["Плагинов", String(metrics.plugins), "tools/measure.mjs → plugins/*"],
  ["Навыков", String(metrics.skills), "tools/measure.mjs → skills/*/SKILL.md"],
  ["Каталог навыков, токенов", String(metrics.skillCatalogTokens), "node tools/skill-cost.mjs"],
  ["references, токенов", String(metrics.skillReferenceTokens), "node tools/skill-cost.mjs"],
  ["Самое тяжёлое ядро", `${metrics.skillCoreMaxTokens} (${metrics.skillCoreMaxName ?? "—"})`, `бюджет ${metrics.skillCoreBudget} токенов`],
  ["Документов в docs/", String(metrics.docsFiles), "tools/measure.mjs → docs/**/*.md"],
  ["README.md, байт", String(metrics.readmeBytes), "stat README.md"],
  ["README.en.md, байт", String(metrics.readmeEnBytes), "stat README.en.md"],
  ["Tarball, байт", String(metrics.tarballBytes ?? "—"), "npm pack --dry-run --json"],
  ["Файлов в tarball", String(metrics.tarballEntries ?? "—"), "npm pack --dry-run --json"],
  ["Распакованный размер, байт", String(metrics.unpackedBytes ?? "—"), "npm pack --dry-run --json"],
];
const table = [
  `<!-- MEASURED:START -->`,
  `Версия **${version}** · замер ${report.measuredAt} · ${report.machine.os} · ${report.machine.cpu} · ${report.machine.cores} потоков · ${report.machine.ramGb} ГБ RAM · Node ${report.machine.node}.`,
  "",
  "| Метрика | Значение | Как измерено |",
  "|---|---:|---|",
  ...rows.map((row) => `| ${row[0]} | ${row[1]} | ${row[2]} |`),
  "<!-- MEASURED:END -->",
].join("\n");

const header = [
  "# Измерения DSH Desktop Kit",
  "",
  "Число без метода — это украшение. Здесь каждая метрика воспроизводится командой из таблицы; машина и дата записаны в [measured.json](measured.json).",
  "",
  "Обновление: `npm run measure`. Проверка: `npm run measure -- --check` (версия и набор полей), `npm run check:release` (версия во всех документах).",
  "",
  "Отрицательный результат тоже результат: если метрика ухудшилась, она остаётся в таблице — с новой датой и честным объяснением, а не удаляется.",
  "",
].join("\n");

let existing = "";
try {
  existing = fs.readFileSync(markdownPath, "utf8");
} catch {
  existing = "";
}
const startMarker = "<!-- MEASURED:START -->";
const endMarker = "<!-- MEASURED:END -->";
let nextMarkdown;
if (existing.includes(startMarker) && existing.includes(endMarker)) {
  const before = existing.slice(0, existing.indexOf(startMarker));
  const after = existing.slice(existing.indexOf(endMarker) + endMarker.length);
  nextMarkdown = `${before}${table}${after}`;
} else {
  nextMarkdown = `${header}${table}\n`;
}
fs.writeFileSync(markdownPath, nextMarkdown.endsWith("\n") ? nextMarkdown : `${nextMarkdown}\n`, "utf8");

console.log(`measure: ${version} — ${metrics.plugins} плагинов, ${metrics.skills} навыков, ${metrics.skillCatalogTokens} токенов каталога`);
console.log(`measure: docs/measured.json и docs/MEASURED.md обновлены (${report.measuredAt})`);
