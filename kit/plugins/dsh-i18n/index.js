/**
 * dsh-i18n — localization as a process, not as 53 chats.
 *
 * Audits a Laravel-style dictionary (`lang/<locale>/*.php|json`), finds keys
 * used in code but missing in dictionaries, prepares translation batches and
 * writes validated translations back (with a `.bak` copy).
 */
import fs from "node:fs";
import path from "node:path";

import {
  applyTranslations,
  diffDictionary,
  flattenDictionary,
  formatDiffRows,
  parsePhpLang,
  placeholdersOf,
  readDictionary,
  samePlaceholders,
  usedKeys,
} from "./lib/lang.js";

export const inject = ["tools"];

const TOOL_NAME = "i18n_sync";
const ACTIONS = ["coverage", "diff", "plan", "apply", "check"];
const BATCH_DEFAULT = 120;

function sessionCwd(exec) {
  const cwd = exec?.agent?.session?.header?.cwd;
  return typeof cwd === "string" && cwd.length > 0 ? cwd : process.cwd();
}

function appendEvidence(cwd, record) {
  try {
    const dir = path.join(cwd, ".dsh", "quality");
    fs.mkdirSync(dir, { recursive: true });
    fs.appendFileSync(
      path.join(dir, "evidence.jsonl"),
      `${JSON.stringify({ at: new Date().toISOString(), kind: record.kind, gate: record.gate ?? "", value: record.value, note: String(record.note ?? "").slice(0, 600) })}\n`,
      "utf8",
    );
  } catch {
    /* evidence is best effort */
  }
}

const fail = (text) => ({ ok: false, text });

function localeDir(cwd, locale) {
  const value = String(locale ?? "").trim();
  if (!value) return null;
  return path.isAbsolute(value) ? value : path.join(cwd, "lang", value);
}

function baseOf(args) {
  return String(args?.base ?? "ru").trim();
}

function extrasOf(args) {
  return String(args?.extra ?? args?.langs ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

/** Keys present in code but absent from the base dictionary, and orphans. */
function coverage(cwd, args) {
  const baseDir = localeDir(cwd, baseOf(args));
  if (!baseDir || !fs.existsSync(baseDir)) return fail(`нет каталога словаря: ${baseDir ?? "(base не задан)"}`);
  const base = readDictionary(baseDir);
  const flat = flattenDictionary(base);
  const used = usedKeys(cwd, { dirs: String(args?.dirs ?? "").split(",").map((item) => item.trim()).filter(Boolean).length > 0 ? String(args.dirs).split(",").map((item) => item.trim()) : undefined });
  const missing = [...used.keys()].filter((key) => !flat.has(key));
  const known = new Set([...used.keys()]);
  const unused = [...flat.keys()].filter((key) => !known.has(key));
  const lines = [
    `i18n coverage · базовый ${baseOf(args)} · файлов ${base.size} · ключей ${flat.size}`,
    `используется в коде ${used.size} · отсутствует в словаре ${missing.length} · не используется ${unused.length}`,
  ];
  for (const key of missing.slice(0, 20)) lines.push(`  missing-in-dict ${key} (${used.get(key)} вызовов)`);
  for (const key of unused.slice(0, 10)) lines.push(`  unused ${key}`);
  lines.push(missing.length === 0 ? "Итог: PASS — все ключи из кода есть в словаре" : "Итог: FAIL — часть строк живёт мимо словаря");
  return { ok: missing.length === 0, missing: missing.length, unused: unused.length, text: lines.join("\n") };
}

function diff(cwd, args) {
  const baseDir = localeDir(cwd, baseOf(args));
  if (!baseDir || !fs.existsSync(baseDir)) return fail(`нет каталога словаря: ${baseDir ?? "(base не задан)"}`);
  const extras = extrasOf(args);
  if (extras.length === 0) return fail("нужно extra=en,zh-CN,ar (или langs=…)");
  const base = readDictionary(baseDir);
  const lines = [];
  let failures = 0;
  for (const locale of extras) {
    const dir = localeDir(cwd, locale);
    if (!dir || !fs.existsSync(dir)) {
      lines.push(`${locale}: каталог не найден (${dir})`);
      failures += 1;
      continue;
    }
    const rows = diffDictionary(base, readDictionary(dir));
    failures += rows.placeholders.length;
    lines.push(formatDiffRows(locale, rows));
  }
  lines.push(failures === 0 ? "Итог: PASS — расхождений по плейсхолдерам нет" : "Итог: FAIL — есть плейсхолдеры, которые поедут в перевод");
  return { ok: failures === 0, text: lines.join("\n") };
}

function plan(cwd, args) {
  const baseDir = localeDir(cwd, baseOf(args));
  const lang = String(args?.lang ?? "").trim();
  if (!baseDir || !fs.existsSync(baseDir)) return fail(`нет каталога словаря: ${baseDir ?? "(base не задан)"}`);
  if (!lang) return fail("нужен lang=en (язык, который переводим)");
  const dir = localeDir(cwd, lang);
  if (!dir) return fail("не удалось разобрать lang");
  fs.mkdirSync(dir, { recursive: true });
  const base = readDictionary(baseDir);
  const rows = diffDictionary(base, readDictionary(dir));
  const pending = rows.missing.filter((item) => item.reason !== "empty");
  const batchSize = Math.max(10, Math.min(300, Number(args?.batchSize) || BATCH_DEFAULT));
  const batches = [];
  for (let index = 0; index < pending.length; index += batchSize) batches.push(pending.slice(index, index + batchSize));
  const wanted = Number(args?.batch);
  if (!Number.isFinite(wanted)) {
    const lines = [
      `i18n plan · ${baseOf(args)} → ${lang}: к переводу ${pending.length} ключей, порций ${batches.length} по ${batchSize}`,
      ...batches.map((batch, index) => `  batch ${index + 1}: ${batch.length} ключей, с ${batch[0].key}`),
      "Следующий шаг: action=plan lang=" + lang + " batch=1 — получите JSON для перевода.",
    ];
    return { ok: true, batches: batches.length, pending: pending.length, text: lines.join("\n") };
  }
  const batch = batches[Math.max(0, Math.min(batches.length - 1, Math.floor(wanted) - 1))] ?? [];
  if (batch.length === 0) return { ok: true, text: `i18n plan: порция ${wanted} пуста — переводить нечего.` };
  const payload = Object.fromEntries(batch.map((item) => [item.key, item.value]));
  const file = path.join(cwd, ".dsh", `i18n-${lang}-batch-${Math.floor(wanted)}.json`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  return {
    ok: true,
    file,
    keys: batch.length,
    payload,
    text: `i18n plan: порция ${wanted} · ${batch.length} ключей → ${file}\n` + batch.slice(0, 5).map((item) => `  ${item.key} = ${item.value.slice(0, 60)}`).join("\n"),
  };
}

function check(cwd, args) {
  const baseDir = localeDir(cwd, baseOf(args));
  const lang = String(args?.lang ?? "").trim();
  if (!baseDir || !fs.existsSync(baseDir)) return fail(`нет каталога словаря: ${baseDir ?? "(base не задан)"}`);
  if (!lang) return fail("нужен lang=ar (какой язык проверяем)");
  const dir = localeDir(cwd, lang);
  if (!dir || !fs.existsSync(dir)) return fail(`нет каталога ${dir}`);
  const base = readDictionary(baseDir);
  const rows = diffDictionary(base, readDictionary(dir));
  const lines = [formatDiffRows(lang, rows)];
  if (lang.startsWith("ar")) {
    const arabic = /[\u0600-\u06FF]/u;
    const latinOnly = [];
    for (const [file, pairs] of readDictionary(dir).entries()) {
      for (const [key, value] of Object.entries(pairs)) {
        if (value.trim().length > 3 && !arabic.test(value) && !/^[\d\s:./%-]+$/u.test(value)) latinOnly.push(`${file}.${key}`);
      }
    }
    lines.push(`RTL-проверка: ${latinOnly.length} значений без арабских символов${latinOnly.length > 0 ? ` (например ${latinOnly.slice(0, 5).join(", ")})` : ""}`);
  }
  const ok = rows.placeholders.length === 0 && rows.missing.length === 0;
  lines.push(ok ? "Итог: PASS — плейсхолдеры и ключи на месте" : "Итог: FAIL — есть пропуски или расхождения плейсхолдеров");
  return { ok, text: lines.join("\n") };
}

function applyAction(cwd, args) {
  const baseDir = localeDir(cwd, baseOf(args));
  const lang = String(args?.lang ?? "").trim();
  if (!baseDir || !fs.existsSync(baseDir)) return fail(`нет каталога словаря: ${baseDir ?? "(base не задан)"}`);
  if (!lang) return fail("нужен lang=zh-CN");
  const dir = localeDir(cwd, lang);
  fs.mkdirSync(dir, { recursive: true });
  let payload = null;
  if (typeof args?.file === "string" && args.file.trim().length > 0) {
    const file = path.isAbsolute(args.file) ? args.file : path.join(cwd, args.file);
    try {
      payload = JSON.parse(fs.readFileSync(file, "utf8"));
    } catch (error) {
      return fail(`не читается ${file}: ${error instanceof Error ? error.message : String(error)}`);
    }
  } else if (args?.translations && typeof args.translations === "object") {
    payload = args.translations;
  }
  if (!payload || typeof payload !== "object") return fail("нужен file=<json> или translations=<object> вида {\"admin.title\": \"…\"}");

  const base = flattenDictionary(readDictionary(baseDir));
  const grouped = new Map();
  const rejected = [];
  for (const [key, value] of Object.entries(payload)) {
    const baseValue = base.get(key);
    if (baseValue === undefined) {
      rejected.push(`${key}: нет такого ключа в ${baseOf(args)}`);
      continue;
    }
    if (typeof value !== "string" || value.trim().length === 0) {
      rejected.push(`${key}: пустой перевод`);
      continue;
    }
    if (!samePlaceholders(baseValue, value)) {
      rejected.push(`${key}: плейсхолдеры ${placeholdersOf(baseValue).join(",") || "—"} ↔ ${placeholdersOf(value).join(",") || "—"}`);
      continue;
    }
    const at = key.indexOf(".");
    const file = key.slice(0, at);
    const inner = key.slice(at + 1);
    if (!grouped.has(file)) grouped.set(file, {});
    grouped.get(file)[inner] = value;
  }
  const written = [];
  for (const [file, translations] of grouped.entries()) {
    const result = applyTranslations(dir, file, translations, { baseDir });
    if (result.ok) written.push(`${file}: +${result.added} (${result.total} всего${result.backup ? `, бэкап ${path.basename(result.backup)}` : ", создан"})`);
    else rejected.push(`${file}: ${result.error}`);
  }
  appendEvidence(cwd, { kind: "i18n:apply", value: `${lang}: ${written.length} файлов`, note: `отклонено ${rejected.length}` });
  const ok = written.length > 0 && rejected.length === 0;
  return {
    ok,
    text: [
      `i18n apply · ${baseOf(args)} → ${lang}`,
      ...written.map((line) => `  записано ${line}`),
      ...rejected.slice(0, 10).map((line) => `  отклонено ${line}`),
      ok ? "Итог: PASS — переводы записаны, бэкап рядом" : rejected.length > 0 ? "Итог: FAIL — часть ключей отклонена (плейсхолдеры/пустые)" : "Итог: нечего записывать",
    ].join("\n"),
  };
}

function makeToolDefinition() {
  return {
    name: TOOL_NAME,
    description:
      "Localization pipeline for a Laravel-style dictionary (lang/<locale>/*.php|json). coverage: keys used in code (__(), @lang, trans) but missing in the base locale, plus unused keys. diff: per-file missing/extra/untranslated and placeholder mismatches for several locales. plan: split pending keys into batches and emit a JSON payload for translation. apply: write validated translations back (placeholder check, .bak backup) from a JSON file or an object. check: verify one locale including an RTL heuristic for Arabic.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        action: { type: "string", enum: ACTIONS, description: "coverage | diff | plan | apply | check" },
        base: { type: "string", description: "base locale or path (default lang/ru)" },
        extra: { type: "string", description: "diff: comma-separated locales, e.g. en,zh-CN,ar" },
        lang: { type: "string", description: "plan/apply/check: target locale" },
        batch: { type: "integer", description: "plan: batch number (omit for the batch list)" },
        batchSize: { type: "integer", description: "plan: keys per batch (default 120)" },
        file: { type: "string", description: "apply: JSON file with {full.key: translation}" },
        translations: { type: "object", description: "apply: inline {full.key: translation}" },
        dirs: { type: "string", description: "coverage: comma-separated source folders" },
      },
      required: ["action"],
    },
    timeoutMs: 120_000,
    output: {
      schema: { type: "object", additionalProperties: true },
      render(_args, value) {
        const text = value && typeof value === "object" && typeof value.text === "string" ? value.text : JSON.stringify(value);
        return [{ type: "text", text }];
      },
    },
    async execute(args, exec) {
      const cwd = sessionCwd(exec);
      const action = String(args?.action ?? "").trim().toLowerCase();
      try {
        if (!ACTIONS.includes(action)) return fail(`i18n_sync: неизвестное действие «${action}». Доступно: ${ACTIONS.join(", ")}`);
        if (action === "coverage") return coverage(cwd, args);
        if (action === "diff") return diff(cwd, args);
        if (action === "plan") return plan(cwd, args);
        if (action === "apply") return applyAction(cwd, args);
        if (action === "check") return check(cwd, args);
        return fail(`i18n_sync: действие ${action} не реализовано`);
      } catch (error) {
        return fail(`i18n_sync: ${error instanceof Error ? error.message : String(error)}`);
      }
    },
  };
}

export function apply(ctx) {
  try {
    const tool = makeToolDefinition();
    const register = () => ctx.tools.register(tool);
    if (typeof ctx.effect === "function") ctx.effect(register, "i18n: tool");
    else register();
  } catch (error) {
    ctx.logger?.warn?.(`[i18n] tool registration failed: ${error instanceof Error ? error.message : String(error)}`);
  }
  ctx.logger?.info?.("[i18n] ready");
}

export { makeToolDefinition, parsePhpLang };
