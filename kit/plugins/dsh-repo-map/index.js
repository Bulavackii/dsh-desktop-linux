/**
 * dsh-repo-map — compact local repository map for coding tasks.
 *
 * The model gets a structural "table of contents" (files, symbols, imports,
 * ranked relevance) instead of reading the whole tree. No network, no LLM.
 */
import path from "node:path";

import { buildRepoMap, findRelevant } from "./lib/repo-map.js";

export const inject = ["tools"];

const CACHE_MS = 60_000;
const cache = new Map();

function rootOf(args, exec) {
  const explicit = typeof args?.root === "string" ? args.root.trim() : "";
  const cwd = exec?.agent?.session?.header?.cwd;
  return path.resolve(explicit || cwd || process.cwd());
}

function indexPath(root, extra = {}) {
  const now = Date.now();
  const cached = cache.get(root);
  if (cached && now - cached.at < CACHE_MS && !extra.refresh) return cached.promise;
  const promise = buildRepoMap(root, extra).catch((error) => {
    cache.delete(root);
    throw error;
  });
  cache.set(root, { at: now, promise });
  return promise;
}

function toolResult(value) {
  return value;
}

function truncate(text, max = 24_000) {
  return text.length <= max ? text : `${text.slice(0, max)}\n…`;
}

export function apply(ctx) {
  const tool = {
    name: "repo_map",
    description:
      "Local structural map of the current repository: top files, languages, symbols and imports, plus relevance search. Use before broad code exploration; then read only the relevant files. No network, no LLM.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        action: { type: "string", enum: ["map", "find", "stats", "refresh"], description: "map | find | stats | refresh" },
        query: { type: "string", description: "Task/query for find: names, routes, errors, domain words." },
        root: { type: "string", description: "Absolute project root; defaults to the current Session cwd." },
        limit: { type: "integer", description: "Max files for find (1..50, default 12)." },
        top: { type: "integer", description: "How many files to include in map (10..60)." },
      },
      required: ["action"],
    },
    timeoutMs: 25_000,
    output: {
      schema: { type: "object", additionalProperties: true },
      render(_args, value) {
        const text = typeof value?.text === "string" ? value.text : JSON.stringify(value);
        return [{ type: "text", text: truncate(text) }];
      },
    },
    async execute(args, exec) {
      const root = rootOf(args, exec);
      const action = String(args?.action ?? "map");
      if (action === "find") {
        const query = String(args?.query ?? "").trim();
        if (query.length === 0) return toolResult({ ok: false, text: "repo_map find: укажите query" });
        const map = await indexPath(root);
        const relevant = await findRelevant(root, query, { map, limit: args?.limit });
        const text = relevant.length === 0
          ? `В ${path.basename(root)} ничего не найдено по запросу «${query}».`
          : [
            `Релевантные файлы для «${query}» (${relevant.length}):`,
            ...relevant.map((entry) => `- ${entry.path}${entry.symbols.length > 0 ? ` — ${entry.symbols.slice(0, 6).join(", ")}` : ""}`),
          ].join("\n");
        return toolResult({ ok: true, root, query, files: relevant.map((entry) => entry.path), text });
      }
      if (action === "stats") {
        const map = await indexPath(root, { refresh: args?.action === "refresh" });
        return toolResult({
          ok: true,
          root,
          files: map.files,
          languages: map.languages,
          text: `Файлов: ${map.files}\nЯзыки: ${Object.entries(map.languages).map(([name, count]) => `${name} ${count}`).join(", ")}`,
        });
      }
      const map = await indexPath(root);
      return toolResult({ ok: true, root, files: map.files, languages: map.languages, text: map.mapText });
    },
  };
  ctx.tools.register(tool);
  ctx.logger?.info?.(`[repo-map] tool ready`);
}
