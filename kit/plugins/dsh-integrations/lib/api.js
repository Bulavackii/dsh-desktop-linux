import { inspectCatalog, installFromCatalog, syncCatalog } from "./catalog.js";

export const RPC_NAMESPACE = "dsh-integrations";
const ROUTE_BASE = "/api/dsh-integrations";

function ok(rpcId, value) {
  return Response.json({ type: "server-response", rpcId, result: { ok: true, value } });
}

function fail(rpcId, message) {
  return Response.json({ type: "server-response", rpcId, result: { ok: false, error: { code: "integrations/bad-request", message, details: {} } } });
}

async function envelope(request) {
  const body = await request.json();
  if (!body || body.type !== "client-request" || typeof body.rpcId !== "string" || typeof body.method !== "string") throw new Error("bad Connection envelope");
  return { rpcId: body.rpcId, method: body.method, payload: body.payload ?? {} };
}

export function registerIntegrationApi(ctx, bridge) {
  const connection = ctx.connection ?? ctx.get?.("connection");
  const registry = connection?.fetch ?? connection?.rpc;
  if (!registry?.register) throw new Error("connection.fetch.rpc service is unavailable");
  const projectRoot = (payload) => payload?.cwd || ctx.get?.("sessions")?.list?.().at(-1)?.header?.cwd || process.cwd();
  const sandbox = () => ({
    enforcement: false,
    note: "DSH permission presets and kit guardrails are policy, not an OS sandbox. AppContainer/Job Objects require DSH core or a native helper.",
  });

  const operation = (name, handler) => ({
    path: `${ROUTE_BASE}/${name}`,
    methods: ["POST"],
    requestBody: "buffered",
    fetch: async (request) => {
      let rpcId = "invalid-request";
      try {
        const value = await envelope(request);
        rpcId = value.rpcId;
        if (value.method !== `${RPC_NAMESPACE}/${name}`) throw new Error("endpoint/method mismatch");
        return ok(rpcId, await handler(value.payload ?? {}, projectRoot(value.payload)));
      } catch (error) {
        return fail(rpcId, error instanceof Error ? error.message : String(error));
      }
    },
  });

  const routes = [
    operation("status", (payload, root) => ({ catalog: inspectCatalog(root), bridge: bridge.status(), sandbox: sandbox(), project: root })),
    operation("install", (payload, root) => installFromCatalog(root, payload.id)),
    operation("bridge-start", async (payload, root) => bridge.start(async () => ({ project: root, pid: process.pid, time: new Date().toISOString() }))),
    operation("bridge-stop", () => bridge.stop()),
    operation("sync", async (payload, root) => syncCatalog(payload.url, payload.sha256, { projectRoot: root })),
  ];
  return routes.map((route) => registry.register(route));
}
