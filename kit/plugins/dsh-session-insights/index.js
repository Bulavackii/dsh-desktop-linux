/**
 * dsh-session-insights — local search and digest over DSH session transcripts.
 *
 * Agent memory is per-project; this tool covers the other half: "what did we
 * decide in another chat?", "which errors repeat?", "what did the user correct
 * most often?". Everything is read from `~/.dsh/sessions`, snippets are
 * redacted, home paths are replaced with %DSH_HOME%, and nothing leaves the
 * machine. Requires Node >= 22.15 for zstd.
 */
import { digestSessions, listSessions, searchSessions } from "./lib/sessions.js";

export const inject = ["tools"];

function renderer(value) {
  const text = typeof value?.text === "string" ? value.text : JSON.stringify(value);
  const max = 24_000;
  return [{ type: "text", text: text.length <= max ? text : `${text.slice(0, max)}\n…` }];
}

export function apply(ctx) {
  const tool = {
    name: "session_insights",
    description:
      "Search and summarise all local DSH chat sessions (read-only). search: find a phrase/decision across sessions; digest: counts of turns, tools, real tool errors, allowlist/vision/lossless-JSON signals, top user themes and repeated design corrections; list: recent sessions. Local only, snippets are redacted, home paths become %DSH_HOME%. Requires Node >= 22.15 (zstd).",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        action: { type: "string", enum: ["search", "digest", "list"], description: "search | digest | list" },
        query: { type: "string", description: "search: phrase to find (2+ chars)." },
        days: { type: "integer", description: "Window in days (default 90 for search, 30 for digest/list)." },
        limit: { type: "integer", description: "search/list: max results (default 20/30)." },
        cwd: { type: "string", description: "Optional: only sessions whose cwd starts with this path." },
        includeSubagents: { type: "boolean", description: "search: include subagent sessions (default false)." },
      },
      required: ["action"],
    },
    timeoutMs: 240_000,
    output: {
      schema: { type: "object", additionalProperties: true },
      render: (_args, value) => renderer(value),
    },
    async execute(args, exec) {
      const home = process.env.DSH_HOME || undefined;
      const cwd = String(args?.cwd ?? exec?.agent?.session?.header?.cwd ?? "").trim();
      const action = String(args?.action ?? "").trim().toLowerCase();
      try {
        if (action === "search") {
          const result = searchSessions({
            home,
            query: args?.query,
            limit: Number.isFinite(args?.limit) ? Math.max(1, Math.min(100, Number(args.limit))) : 20,
            days: Number.isFinite(args?.days) ? Math.max(1, Math.min(3650, Number(args.days))) : 90,
            cwd,
            includeSubagents: args?.includeSubagents === true,
          });
          return result;
        }
        if (action === "digest") {
          return digestSessions({
            home,
            days: Number.isFinite(args?.days) ? Math.max(1, Math.min(3650, Number(args.days))) : 30,
            cwd,
          });
        }
        if (action === "list") {
          return listSessions({
            home,
            days: Number.isFinite(args?.days) ? Math.max(1, Math.min(3650, Number(args.days))) : 30,
            limit: Number.isFinite(args?.limit) ? Math.max(1, Math.min(200, Number(args.limit))) : 30,
          });
        }
        return { ok: false, error: "unknown action", text: `session_insights: действия search | digest | list, получено «${action}»` };
      } catch (error) {
        return { ok: false, error: String(error?.message ?? error), text: `session_insights: ${String(error?.message ?? error)}` };
      }
    },
  };
  const register = () => ctx.tools.register(tool);
  if (typeof ctx.effect === "function") ctx.effect(register, "dsh-session-insights: tool");
  else register();
  ctx.logger?.info?.("[session-insights] tool ready");
}
