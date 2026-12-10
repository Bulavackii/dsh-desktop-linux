/**
 * Read-only Permissions RPC.
 *
 * DSH owns the permission picker and the approval card. This endpoint only
 * reports the effective preset plus the kit's independent hard rules, so the
 * Settings page never becomes a second source of truth.
 */
import { loadPolicy } from "./policy.js";

export const RPC_NAMESPACE = "dsh-guardrails";
const ROUTE_BASE = "/api/dsh-guardrails";

function ok(rpcId, value) {
  return Response.json({ type: "server-response", rpcId, result: { ok: true, value } });
}

function fail(rpcId, message) {
  return Response.json({ type: "server-response", rpcId, result: { ok: false, error: { code: "guardrails/bad-request", message, details: {} } } });
}

async function envelope(request) {
  const body = await request.json();
  if (!body || body.type !== "client-request" || typeof body.rpcId !== "string" || typeof body.method !== "string") {
    throw new Error("bad Connection envelope");
  }
  return { rpcId: body.rpcId, method: body.method, payload: body.payload ?? {} };
}

function liveSession(ctx, payload) {
  const sessions = ctx.get?.("sessions");
  if (payload?.sessionId) {
    const direct = sessions?.get?.(payload.sessionId);
    if (direct) return direct;
  }
  const live = typeof sessions?.list === "function" ? sessions.list() : [];
  return live.length > 0 ? live[live.length - 1] : undefined;
}

function presetSnapshot(ctx, session) {
  const service = ctx.get?.("permissionPresets");
  if (!service) return { available: false, current: null, spec: null, option: null, catalog: { options: [], defaultPreset: null } };
  let catalog = { options: [], defaultPreset: null };
  try { catalog = service.catalog(); } catch { /* optional service */ }
  let name = null;
  try { name = session ? service.current(session) : null; } catch { name = null; }
  let spec = null;
  let option = null;
  if (name) {
    try { spec = service.resolve(name); } catch { spec = null; }
    try { option = service.optionOf(name); } catch { option = null; }
  }
  return { available: true, current: name, spec, option, catalog };
}

function guardSnapshot(env) {
  const loaded = loadPolicy({ env });
  const rules = loaded.policy.rules
    .filter((rule) => rule.enabled !== false)
    .map((rule) => ({ id: rule.id, severity: rule.severity, description: rule.description }));
  const protectedPaths = loaded.policy.protectedPaths
    .filter((entry) => entry.enabled !== false)
    .map((entry) => ({ id: entry.id, match: entry.match, pattern: entry.pattern, description: entry.description }));
  return {
    enabled: loaded.enabled,
    killSwitch: loaded.killSwitch,
    policyPath: loaded.path,
    loadedFromFile: loaded.loadedFromFile,
    error: loaded.error,
    warnings: loaded.warnings,
    rules,
    protectedPaths,
    hooks: loaded.policy.hooks,
  };
}

export function registerPermissionsApi(ctx) {
  const route = {
    path: `${ROUTE_BASE}/permissions`,
    methods: ["POST"],
    requestBody: "buffered",
    fetch: async (request) => {
      let rpcId = "invalid-request";
      try {
        const value = await envelope(request);
        rpcId = value.rpcId;
        if (value.method !== `${RPC_NAMESPACE}/permissions`) throw new Error("endpoint/method mismatch");
        const session = liveSession(ctx, value.payload);
        const preset = presetSnapshot(ctx, session);
        return ok(rpcId, {
          project: session?.header?.cwd ?? null,
          preset,
          guard: guardSnapshot(process.env),
        });
      } catch (error) {
        return fail(rpcId, error instanceof Error ? error.message : String(error));
      }
    },
  };
  ctx.effect(() => {
    const dispose = ctx.connection.fetch.register(route);
    return () => { try { void Promise.resolve(dispose()).catch(() => {}); } catch { /* unloading */ } };
  }, "guardrails: permissions route");
}
