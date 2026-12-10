import fs from "node:fs";
import path from "node:path";

const SKIP_DIRS = new Set([
  "node_modules", ".git", ".svn", ".hg", "dist", "build", "out", "coverage",
  ".next", ".nuxt", ".cache", "vendor", "pgruntime", "tmp", ".dsh",
]);
const TEXT_EXT = new Map([
  [".js", "javascript"], [".mjs", "javascript"], [".cjs", "javascript"],
  [".ts", "typescript"], [".tsx", "typescript"], [".jsx", "javascript"],
  [".vue", "vue"], [".svelte", "svelte"], [".php", "php"], [".py", "python"],
  [".go", "go"], [".rs", "rust"], [".rb", "ruby"], [".java", "java"],
  [".cs", "csharp"], [".kt", "kotlin"], [".swift", "swift"], [".json", "json"],
  [".md", "markdown"], [".yml", "yaml"], [".yaml", "yaml"], [".toml", "toml"],
  [".sql", "sql"], [".sh", "shell"], [".ps1", "powershell"],
]);
const MAX_FILE_BYTES = 160 * 1024;

function safeRead(file) {
  try {
    const stat = fs.statSync(file);
    if (!stat.isFile() || stat.size > MAX_FILE_BYTES) return "";
    return fs.readFileSync(file, "utf8");
  } catch {
    return "";
  }
}

export function walkProject(root, { maxFiles = 2500 } = {}) {
  const files = [];
  const walk = (directory) => {
    if (files.length >= maxFiles) return;
    let entries;
    try {
      entries = fs.readdirSync(directory, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (files.length >= maxFiles) break;
      if (entry.name.startsWith(".")) continue;
      const absolute = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) walk(absolute);
        continue;
      }
      if (!entry.isFile()) continue;
      const ext = path.extname(entry.name).toLowerCase();
      if (!TEXT_EXT.has(ext)) continue;
      files.push({ absolute, relative: path.relative(root, absolute).replaceAll("\\", "/"), ext, language: TEXT_EXT.get(ext) });
    }
  };
  walk(root);
  return files;
}

function symbolsOf(text, language) {
  const symbols = new Set();
  const patterns = [
    /(?:^|\n)\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?class\s+([A-Za-z_$][\w$]*)/gu,
    /(?:^|\n)\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/gu,
    /(?:^|\n)\s*(?:export\s+)?(?:const|let|var|interface|type|enum)\s+([A-Za-z_$][\w$]*)/gu,
    /(?:^|\n)\s*def\s+([A-Za-z_][\w]*)/gu,
    /(?:^|\n)\s*class\s+([A-Za-z_][\w]*)/gu,
    /(?:^|\n)\s*function\s+([A-Za-z_][\w]*)/gu,
    /(?:^|\n)\s*(?:public|private|protected|static|final|\s)*function\s+([A-Za-z_][\w]*)/gu,
  ];
  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern)) {
      if (match[1] && !["if", "for", "while", "switch", "catch"].includes(match[1])) symbols.add(match[1]);
    }
  }
  return [...symbols].slice(0, 40);
}

function importsOf(text) {
  const imports = new Set();
  const patterns = [
    /\bfrom\s+["']([^"']+)["']/gu,
    /\brequire\s*\(\s*["']([^"']+)["']\s*\)/gu,
    /\bimport\s+["']([^"']+)["']/gu,
    /\buse\s+([A-Za-z_\\][\w\\]*)/gu,
  ];
  for (const pattern of patterns) for (const match of text.matchAll(pattern)) if (match[1]) imports.add(match[1]);
  return [...imports].slice(0, 60);
}

function resolveImport(fromFile, spec, fileSet) {
  if (!spec.startsWith(".")) return null;
  const base = path.posix.normalize(path.posix.join(path.posix.dirname(fromFile), spec));
  const candidates = [base, `${base}.js`, `${base}.mjs`, `${base}.cjs`, `${base}.ts`, `${base}.tsx`, `${base}.jsx`, `${base}.php`, `${base}.py`, `${base}/index.js`, `${base}/index.ts`];
  return candidates.find((candidate) => fileSet.has(candidate)) ?? null;
}

/**
 * Build a compact, deterministic repository map. No network, no model calls.
 * @returns {Promise<{root:string, files:number, languages:Record<string,number>, entries:Array, mapText:string}>}
 */
export async function buildRepoMap(root, options = {}) {
  const resolved = path.resolve(root);
  const files = walkProject(resolved, options);
  const fileSet = new Set(files.map((file) => file.relative));
  const entries = [];
  for (const file of files) {
    const text = safeRead(file.absolute);
    const symbols = symbolsOf(text, file.language);
    const imports = importsOf(text);
    const links = imports.map((spec) => resolveImport(file.relative, spec, fileSet)).filter(Boolean);
    entries.push({
      path: file.relative,
      language: file.language,
      bytes: Buffer.byteLength(text, "utf8"),
      lines: text.split(/\r?\n/u).length,
      symbols,
      imports,
      links,
      score: 1 + links.length + symbols.length * 0.35 + Math.max(0, 4 - file.relative.split("/").length) * 0.4,
    });
  }
  const byPath = new Map(entries.map((entry) => [entry.path, entry]));
  for (let round = 0; round < 12; round += 1) {
    const next = new Map(entries.map((entry) => [entry.path, entry.score * 0.65]));
    for (const entry of entries) {
      for (const link of entry.links) {
        const target = byPath.get(link);
        if (target) next.set(link, (next.get(link) ?? 0) + entry.score * 0.35 / Math.max(1, entry.links.length));
      }
    }
    for (const entry of entries) entry.score = next.get(entry.path) ?? entry.score;
  }
  entries.sort((left, right) => right.score - left.score || left.path.localeCompare(right.path));
  const languages = {};
  for (const entry of entries) languages[entry.language] = (languages[entry.language] ?? 0) + 1;
  const top = entries.slice(0, Math.max(10, Math.min(60, Number(options.top) || 40)));
  const mapText = [
    `Repository: ${path.basename(resolved)} · ${entries.length} files`,
    `Languages: ${Object.entries(languages).map(([name, count]) => `${name} ${count}`).join(", ")}`,
    "",
    ...top.map((entry) => {
      const symbols = entry.symbols.slice(0, 6).join(", ");
      return `- ${entry.path}${symbols ? ` — ${symbols}` : ""}`;
    }),
  ].join("\n");
  return { root: resolved, files: entries.length, languages, entries, mapText };
}

function tokens(value) {
  return String(value ?? "")
    .toLowerCase()
    .split(/[^a-zа-я0-9_$]+/u)
    .filter((part) => part.length >= 2);
}

/** Rank files for a query using path, symbols, imports and content-free heuristics. */
export async function findRelevant(root, query, options = {}) {
  const map = options.map ?? (await buildRepoMap(root, options));
  const queryTokens = tokens(query);
  const limit = Math.max(1, Math.min(50, Number(options.limit) || 12));
  const scored = map.entries.map((entry) => {
    const haystack = `${entry.path} ${entry.symbols.join(" ")} ${entry.imports.join(" ")}`.toLowerCase();
    let score = 0;
    for (const token of queryTokens) {
      if (entry.path.toLowerCase().includes(token)) score += 4;
      if (entry.symbols.some((symbol) => symbol.toLowerCase().includes(token))) score += 5;
      if (haystack.includes(token)) score += 1;
    }
    return { ...entry, queryScore: score > 0 ? score + entry.score * 0.01 : 0 };
  });
  return scored.filter((entry) => entry.queryScore > 0).sort((a, b) => b.queryScore - a.queryScore).slice(0, limit);
}
