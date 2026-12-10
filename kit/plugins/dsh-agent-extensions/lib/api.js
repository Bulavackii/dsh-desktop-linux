/**
 * Authenticated RPC for the Agents settings page.
 */
import { loadAgents, projectFor } from "./project.js";
import { cancelRun, listRuns } from "./agents.js";
import { worktreeSummary } from "./worktrees.js";
import { readBoard } from "./board.js";
import { extractTranscript, loadTranscript } from "./transcripts.js";
import { loadTeams } from "./teams.js";
import { applyMcpBootstrap, bootstrapState, readSettings, updateSettings } from "./settings.js";

export const RPC_NAMESPACE = "dsh-agent-extensions";
const ROUTE_BASE = "/api/dsh-agent-extensions";

function ok(rpcId, value) {
  return Response.json({ type: "server-response", rpcId, result: { ok: true, value } });
}

function fail(rpcId, message) {
  return Response.json({ type: "server-response", rpcId, result: { ok: false, error: { code: "agents/bad-request", message, details: {} } } });
}

async function envelope(request) {
  const body = await request.json();
  if (!body || body.type !== "client-request" || typeof body.rpcId !== "string" || typeof body.method !== "string") throw new Error("bad Connection envelope");
  return { rpcId: body.rpcId, method: body.method, payload: body.payload ?? {} };
}

function textOf(content) {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return String(content?.text ?? "");
  return content.map((block) => {
    if (block?.type === "text") return block.text ?? "";
    if (block?.type === "tool-call") return `→ ${block.name}(${block.arguments ?? ""})`;
    if (block?.type === "image") return "[image]";
    return "";
  }).filter(Boolean).join("\n");
}

function transcriptOf(session, run) {
  const events = typeof session.ownEvents === "function" ? session.ownEvents() : [];
  const entries = [];
  for (const event of events) {
    const data = event?.data ?? {};
    if (event.type === "user/message") {
      const text = textOf(data.message?.content ?? data.content).trim();
      if (text) entries.push({ role: "user", text: text.slice(0, 4_000) });
    } else if (event.type === "assistant/message") {
      const text = textOf(data.message?.content ?? data.content).trim();
      if (text) entries.push({ role: "assistant", text: text.slice(0, 4_000) });
    } else if (event.type === "tool/call") {
      entries.push({ role: "tool", text: `${data.name}(${String(data.arguments ?? "").slice(0, 500)})` });
    } else if (event.type === "tool/result") {
      const text = textOf(data.message?.content ?? data.content).trim();
      if (text) entries.push({ role: data.error ? "error" : "tool-result", text: text.slice(0, 2_000) });
    }
  }
  return { run, entries: entries.slice(-80) };
}

export function registerAgentApi(ctx) {
  const sessionFrom = (payload) => {
    const sessions = ctx.get?.("sessions");
    let session = payload?.sessionId ? sessions?.get?.(payload.sessionId) : undefined;
    if (!session && typeof sessions?.list === "function") {
      const live = sessions.list();
      session = live.length > 0 ? live[live.length - 1] : undefined;
    }
    return session;
  };

  const listRoute = {
    path: `${ROUTE_BASE}/list`,
    methods: ["POST"],
    requestBody: "buffered",
    fetch: async (request) => {
      let rpcId = "invalid-request";
      try {
        const value = await envelope(request);
        rpcId = value.rpcId;
        if (value.method !== `${RPC_NAMESPACE}/list`) throw new Error("endpoint/method mismatch");
        const session = sessionFrom(value.payload);
        const project = projectFor(value.payload?.cwd || session?.header?.cwd || process.cwd());
        const agents = loadAgents(project.root, project.dsh).map((agent) => ({
          name: agent.name,
          description: agent.description,
          model: agent.model,
          tools: agent.tools,
          permission: agent.permission,
        }));
        let worktrees = [];
        let worktreeError = "";
        try {
          worktrees = worktreeSummary({ cwd: project.root }).worktrees;
        } catch (error) {
          worktreeError = error instanceof Error ? error.message : String(error);
        }
        return ok(rpcId, {
          project: project.root,
          agents,
          worktrees,
          worktreeError,
          runs: listRuns(project.root),
          board: readBoard(project.root),
          teams: loadTeams(project.root, project.dsh),
        });
      } catch (error) {
        return fail(rpcId, error instanceof Error ? error.message : String(error));
      }
    },
  };

  const transcriptRoute = {
    path: `${ROUTE_BASE}/transcript`,
    methods: ["POST"],
    requestBody: "buffered",
    fetch: async (request) => {
      let rpcId = "invalid-request";
      try {
        const value = await envelope(request);
        rpcId = value.rpcId;
        if (value.method !== `${RPC_NAMESPACE}/transcript`) throw new Error("endpoint/method mismatch");
        const session = sessionFrom(value.payload);
        const project = projectFor(value.payload?.cwd || session?.header?.cwd || process.cwd());
        const run = listRuns(project.root).find((item) => String(item.id) === String(value.payload?.runId));
        if (!run) throw new Error(`run not found: ${value.payload?.runId}`);
        const sessions = ctx.get?.("sessions");
        const child = sessions?.get?.(run.childId);
        if (child) return ok(rpcId, { run, entries: extractTranscript(child), persisted: false });
        const saved = loadTranscript(project.root, run.id);
        if (!saved) throw new Error("transcript is unavailable: child session is gone and no saved snapshot exists");
        return ok(rpcId, { run, entries: saved.entries, persisted: true, savedAt: saved.savedAt });
      } catch (error) {
        return fail(rpcId, error instanceof Error ? error.message : String(error));
      }
    },
  };

  const cancelRoute = {
    path: `${ROUTE_BASE}/cancel`,
    methods: ["POST"],
    requestBody: "buffered",
    fetch: async (request) => {
      let rpcId = "invalid-request";
      try {
        const value = await envelope(request);
        rpcId = value.rpcId;
        if (value.method !== `${RPC_NAMESPACE}/cancel`) throw new Error("endpoint/method mismatch");
        const session = sessionFrom(value.payload);
        const project = projectFor(value.payload?.cwd || session?.header?.cwd || process.cwd());
        const result = await cancelRun(ctx, { agent: { session } }, String(value.payload?.id ?? ""));
        return ok(rpcId, { ...result, project: project.root });
      } catch (error) {
        return fail(rpcId, error instanceof Error ? error.message : String(error));
      }
    },
  };

  const settingsRoute = {
    path: `${ROUTE_BASE}/settings`,
    methods: ["POST"],
    requestBody: "buffered",
    fetch: async (request) => {
      let rpcId = "invalid-request";
      try {
        const value = await envelope(request);
        rpcId = value.rpcId;
        if (value.method === `${RPC_NAMESPACE}/settings`) {
          return ok(rpcId, { settings: readSettings(), mcpBootstrap: bootstrapState() });
        }
        if (value.method === `${RPC_NAMESPACE}/settings.update`) {
          const payload = value.payload ?? {};
          const settings = updateSettings(payload.settings ?? {});
          if (payload.mcpBootstrap) {
            const state = payload.mcpBootstrap;
            applyMcpBootstrap(state.enabled === true, state.trusted === true);
          }
          return ok(rpcId, { settings, mcpBootstrap: bootstrapState() });
        }
        throw new Error("endpoint/method mismatch");
      } catch (error) {
        return fail(rpcId, error instanceof Error ? error.message : String(error));
      }
    },
  };

  const settingsUpdateRoute = {
    path: `${ROUTE_BASE}/settings.update`,
    methods: ["POST"],
    requestBody: "buffered",
    fetch: async (request) => {
      let rpcId = "invalid-request";
      try {
        const value = await envelope(request);
        rpcId = value.rpcId;
        if (value.method !== `${RPC_NAMESPACE}/settings.update`) throw new Error("endpoint/method mismatch");
        const payload = value.payload ?? {};
        const settings = updateSettings({
          ...(payload.settings ?? {}),
          ...(payload.mcpBootstrap ? { mcpBootstrap: payload.mcpBootstrap } : {}),
        });
        if (payload.mcpBootstrap) {
          applyMcpBootstrap(payload.mcpBootstrap.enabled === true, payload.mcpBootstrap.trusted === true);
        }
        return ok(rpcId, { settings, mcpBootstrap: bootstrapState() });
      } catch (error) {
        return fail(rpcId, error instanceof Error ? error.message : String(error));
      }
    },
  };

  for (const route of [listRoute, cancelRoute, settingsRoute, settingsUpdateRoute]) {
    ctx.effect(() => {
      const dispose = ctx.connection.fetch.register(route);
      return () => { try { void Promise.resolve(dispose()).catch(() => {}); } catch { /* unloading */ } };
    }, `agent-extensions: ${route.path}`);
  }
}
