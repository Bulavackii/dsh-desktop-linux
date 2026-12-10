/**
 * Language dictionary helpers: Laravel PHP arrays and flat JSON.
 *
 * A dictionary is `Map<file, Record<key, value>>`, where the full translation
 * key is `${file}.${key}` — exactly how Laravel resolves `__('admin.title')`.
 */
import fs from "node:fs";
import path from "node:path";

const PHP_PAIR = /(['"])((?:\\.|(?!\1).)*)\1\s*=>\s*(['"])((?:\\.|(?!\3).)*)\3/gu;
const PLACEHOLDER = /:\w+|\{\w+\}|%\d*\$?[sd@]|%[sd@]/gu;

function unescapePhp(value) {
  return value.replace(/\\(['"\\])/gu, "$1").replace(/\\n/gu, "\n");
}

function phpQuote(value) {
  return `'${String(value).replace(/\\/gu, "\\\\").replace(/'/gu, "\\'")}'`;
}

export function parsePhpLang(text) {
  const pairs = {};
  for (const match of String(text ?? "").matchAll(PHP_PAIR)) {
    const key = unescapePhp(match[2]);
    const value = unescapePhp(match[4]);
    if (key) pairs[key] = value;
  }
  return { pairs, nested: /=>\s*\[/u.test(text) };
}

export function serializePhpLang(pairs) {
  const entries = Object.entries(pairs).map(([key, value]) => `    ${phpQuote(key)} => ${phpQuote(value)},`);
  return `<?php\n\nreturn [\n${entries.join("\n")}\n];\n`;
}

export function parseJsonLang(text) {
  const parsed = JSON.parse(String(text ?? "{}"));
  const flat = {};
  const walk = (value, prefix) => {
    for (const [key, item] of Object.entries(value ?? {})) {
      const full = prefix ? `${prefix}.${key}` : key;
      if (item && typeof item === "object" && !Array.isArray(item)) walk(item, full);
      else flat[full] = String(item ?? "");
    }
  };
  walk(parsed, "");
  return { pairs: flat, nested: true };
}

export function serializeJsonLang(pairs) {
  return `${JSON.stringify(pairs, null, 2)}\n`;
}

/** Read a locale directory into `Map<file, pairs>`. */
export function readDictionary(dir) {
  const dictionary = new Map();
  if (!fs.existsSync(dir)) return dictionary;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const file = path.join(dir, entry.name);
    const ext = path.extname(entry.name).toLowerCase();
    if (![".php", ".json"].includes(ext)) continue;
    const text = fs.readFileSync(file, "utf8");
    try {
      const parsed = ext === ".json" ? parseJsonLang(text) : parsePhpLang(text);
      dictionary.set(entry.name.replace(/\.(?:php|json)$/u, ""), parsed.pairs);
    } catch {
      /* a broken file must not stop the whole audit */
    }
  }
  return dictionary;
}

export function flattenDictionary(dictionary) {
  const flat = new Map();
  for (const [file, pairs] of dictionary.entries()) {
    for (const [key, value] of Object.entries(pairs)) flat.set(`${file}.${key}`, value);
  }
  return flat;
}

export function placeholdersOf(value) {
  return [...new Set(String(value ?? "").match(PLACEHOLDER) ?? [])].sort();
}

export function samePlaceholders(left, right) {
  const a = placeholdersOf(left);
  const b = placeholdersOf(right);
  return a.length === b.length && a.every((item, index) => item === b[index]);
}

/** Per-file diff between the base locale and one target locale. */
export function diffDictionary(base, target) {
  const rows = { missing: [], extra: [], changed: [], placeholders: [] };
  for (const [file, pairs] of base.entries()) {
    const other = target.get(file) ?? {};
    for (const [key, value] of Object.entries(pairs)) {
      const full = `${file}.${key}`;
      if (!(key in other)) {
        rows.missing.push({ key: full, value });
        continue;
      }
      const translated = other[key];
      if (!samePlaceholders(value, translated)) rows.placeholders.push({ key: full, base: value, target: translated });
      else if (translated !== value || translated.trim().length === 0) {
        if (translated.trim().length === 0) rows.missing.push({ key: full, value, reason: "empty" });
        else if (translated === value) rows.changed.push({ key: full, base: value, target: translated, reason: "untranslated" });
      }
    }
    for (const key of Object.keys(other)) if (!(key in pairs)) rows.extra.push({ key: `${file}.${key}` });
  }
  for (const [file, pairs] of target.entries()) {
    if (base.has(file)) continue;
    for (const key of Object.keys(pairs)) rows.extra.push({ key: `${file}.${key}` });
  }
  return rows;
}

export function formatDiffRows(name, rows) {
  const lines = [
    `${name}: missing ${rows.missing.length} · extra ${rows.extra.length} · untranslated ${rows.changed.length} · placeholder-mismatch ${rows.placeholders.length}`,
  ];
  for (const item of rows.missing.slice(0, 8)) lines.push(`  missing ${item.key}`);
  for (const item of rows.changed.slice(0, 8)) lines.push(`  untranslated ${item.key}`);
  for (const item of rows.placeholders.slice(0, 8)) lines.push(`  placeholder ${item.key}: ${placeholdersOf(item.base).join(",")} ↔ ${placeholdersOf(item.target).join(",")}`);
  return lines.join("\n");
}

/** Write one batch of translations back into a locale file (PHP or JSON). */
export function applyTranslations(dir, file, translations, options = {}) {
  const phpFile = path.join(dir, `${file}.php`);
  const jsonFile = path.join(dir, `${file}.json`);
  const existing = fs.existsSync(phpFile) ? phpFile : fs.existsSync(jsonFile) ? jsonFile : null;
  /* A new locale starts from the base file's format, not from a guess. */
  const baseFile = options.baseDir ? path.join(options.baseDir, `${file}.php`) : "";
  const baseJson = options.baseDir ? path.join(options.baseDir, `${file}.json`) : "";
  const isPhp = existing ? existing.endsWith(".php") : fs.existsSync(baseFile) || !fs.existsSync(baseJson);
  const target = existing ?? path.join(dir, isPhp ? `${file}.php` : `${file}.json`);
  const currentText = existing && fs.existsSync(existing) ? fs.readFileSync(existing, "utf8") : "";
  const parsed = isPhp ? parsePhpLang(currentText) : parseJsonLang(currentText || "{}");
  const next = { ...parsed.pairs, ...translations };
  fs.mkdirSync(dir, { recursive: true });
  if (existing) fs.writeFileSync(`${target}.bak`, currentText, "utf8");
  fs.writeFileSync(target, isPhp ? serializePhpLang(next) : serializeJsonLang(next), "utf8");
  return {
    ok: true,
    file: target,
    total: Object.keys(next).length,
    added: Object.keys(translations).length,
    backup: existing ? `${target}.bak` : "",
    created: !existing,
  };
}

/** Translation calls used in source files, as full keys. */
export function usedKeys(root, options = {}) {
  const dirs = options.dirs ?? ["resources/views", "resources/js", "app", "src", "templates"];
  const exts = new Set([".php", ".blade.php", ".js", ".ts", ".vue", ".twig", ".html"]);
  const call = /(?:__|@lang|trans|Lang::get)\(\s*['"]([\w.-]+)['"]/gu;
  const found = new Map();
  const walk = (dir) => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === "node_modules" || entry.name === ".git" || entry.name === "vendor") continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if ([...exts].some((ext) => full.endsWith(ext))) {
        const text = fs.readFileSync(full, "utf8");
        for (const match of text.matchAll(call)) {
          const key = match[1];
          if (!key.includes(".")) continue;
          found.set(key, (found.get(key) ?? 0) + 1);
        }
      }
    }
  };
  for (const dir of dirs) walk(path.join(root, dir));
  return found;
}
