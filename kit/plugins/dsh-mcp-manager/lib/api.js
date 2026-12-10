/**
 * Authenticated Connection RPC for the MCP Settings section.
 */
import { npxInvocation } from "./catalog.js";
import fs from "node:fs";
import path from "node:path";
import {
  globalConfigPath,
  loadConfig,
  loadSecrets,
  removeGlobalServer,
  saveSecrets,
  setGlobalServerFlags,
  upsertGlobalServer,
} from "./config.js";
import { logoutOAuth, oauthStatus, startOAuth, storeOAuth } from "./oauth.js";

export const RPC_NAMESPACE = "dsh-mcp-manager";
const ROUTE_BASE = "/api/dsh-mcp-manager";

function okEnvelope(rpcId, value) {
  return Response.json({ type: "server-response", rpcId, result: { ok: true, value } });
}

function errorEnvelope(rpcId, code, message) {
  return Response.json({ type: "server-response", rpcId, result: { ok: false, error: { code, message, details: {} } } });
}

async function readEnvelope(request) {
  const body = await request.json();
  if (!body || body.type !== "client-request" || typeof body.rpcId !== "string" || typeof body.method !== "string") {
    throw new Error("bad Connection envelope");
  }
  return { rpcId: body.rpcId, method: body.method, payload: body.payload ?? {} };
}

function promptText(result) {
  const messages = Array.isArray(result?.messages) ? result.messages : [];
  return messages.map((message) => {
    const content = message?.content;
    if (typeof content === "string") return content;
    if (Array.isArray(content)) return content.map((block) => block?.text ?? "").filter(Boolean).join("\n");
    return content?.text ?? "";
  }).filter(Boolean).join("\n\n");
}

function publicServer(server) {  return {
    id: server.id,
    scope: server.scope,
    transport: server.url ? "http" : "stdio",
    command: server.command,
    argsCount: server.args.length,
    url: server.url ? (() => { try { return new URL(server.url).origin; } catch { return "invalid"; } })() : "",
    enabled: server.enabled,
    trusted: server.trusted,
    sampling: server.sampling === true,
    elicitation: server.elicitation === true,
  };
}
function presets() {
  return [
    {
      id: "github",
      title: "GitHub",
      subtitle: "Официальный remote MCP: issues, PR, code search",
      transport: "http",
      url: "https://api.githubcopilot.com/mcp/",
      tokenEnv: "GITHUB_PERSONAL_ACCESS_TOKEN",
      tokenHeader: "Authorization",
      tokenLabel: "GitHub PAT",
      tokenPlaceholder: "github_pat_…",
      trusted: false,
    },
    {
      id: "filesystem",
      title: "Filesystem",
      subtitle: "Доступ к папке проекта; без токена",
      transport: "stdio",
      ...npxInvocation(["-y", "@modelcontextprotocol/server-filesystem", "${cwd}"]),
      trusted: false,
    },
  ];
}

function configSnapshot(manager) {
  const config = loadConfig({ cwd: process.cwd() });
  const status = new Map(manager.status().map((row) => [row.id, row]));
  return {
    globalConfig: globalConfigPath(),
    projectConfig: config.projectConfig,
    secretsFile: path.join(path.dirname(globalConfigPath()), "mcp.secrets.json"),
    servers: config.servers.filter((server) => server.scope === "global").map((server) => {
      const row = status.get(server.id);
      return {
        ...publicServer(server),
        connected: Boolean(row?.connected),
        tools: row?.tools ?? 0,
        error: row?.error ?? "",
        serverInfo: row?.serverInfo ?? null,
        projectTrusted: server.scope !== "project" || Boolean(server.trusted),
        oauth: oauthStatus(server.id),
      };
    }),
  };
}

async function restartGlobal(manager) {
  await manager.close();
  manager.reopen();
  const config = loadConfig({ cwd: process.cwd() });
  await manager.connectAll(config.servers.filter((server) => server.scope === "global" && server.enabled && server.trusted));
  manager.registerTools();
}

function validateServer(payload) {
  const id = String(payload.id ?? "").trim();
  if (!/^[a-z0-9][a-z0-9_-]{0,32}$/u.test(id)) throw new Error("id: строчные латинские буквы, цифры, _ и -");
  const transport = payload.transport === "http" ? "http" : "stdio";
  if (transport === "http") {
    if (!/^https?:\/\//u.test(String(payload.url ?? ""))) throw new Error("URL должен начинаться с http:// или https://");
  } else if (String(payload.command ?? "").trim().length === 0) {
    throw new Error("command обязателен");
  }
  return { id, transport, trusted: payload.trusted === true };
}

export function registerApi(ctx, manager) {
  const operation = (name, handler) => {
    const route = {
      path: `${ROUTE_BASE}/${name}`,
      methods: ["POST"],
      requestBody: "buffered",
      fetch: async (request) => {
        let rpcId = "invalid-request";
        try {
          const envelope = await readEnvelope(request);
          rpcId = envelope.rpcId;
          if (envelope.method !== `${RPC_NAMESPACE}/${name}`) throw new Error("endpoint/method mismatch");
          const value = await handler(envelope.payload);
          return okEnvelope(rpcId, value);
        } catch (error) {
          return errorEnvelope(rpcId, "mcp/bad-request", error instanceof Error ? error.message : String(error));
        }
      },
    };
    ctx.effect(() => {
      const dispose = ctx.connection.fetch.register(route);
      return () => { try { void Promise.resolve(dispose()).catch(() => {}); } catch { /* unloading */ } };
    }, `mcp-manager: ${name}`);
  };

  operation("status", async () => configSnapshot(manager));
  const oauthFlows = new Map();
  operation("oauth-start", async (payload) => {
    const config = loadConfig({ cwd: process.cwd() });
    const server = config.servers.find((item) => item.id === String(payload.id ?? ""));
    if (!server) throw new Error("server not found");
    if (!server.url) throw new Error("OAuth is available only for HTTP servers");
    if (!server.trusted) throw new Error(`MCP ${server.id}: trusted=false; включите доверие`);
    if (oauthFlows.has(server.id)) throw new Error("OAuth уже запущен для этого сервера");
    const flow = await startOAuth(server);
    oauthFlows.set(server.id, { state: flow.state, error: "" });
    flow.completion.then(async (token) => {
      storeOAuth(server.id, token);
      oauthFlows.set(server.id, { state: flow.state, error: "" });
      try { await restartGlobal(manager); } catch { /* server can be retried */ }
    }).catch((error) => {
      oauthFlows.set(server.id, { state: flow.state, error: error instanceof Error ? error.message : String(error) });
    }).finally(() => {
      setTimeout(() => oauthFlows.delete(server.id), 60_000).unref?.();
    });
    return { authorizeUrl: flow.authorizeUrl, state: flow.state, redirectUri: flow.redirectUri };
  });
  operation("oauth-status", async (payload) => {
    const id = String(payload.id ?? "");
    const pending = oauthFlows.get(id);
    return { ...oauthStatus(id), pending: Boolean(pending), error: pending?.error ?? "" };
  });
  operation("oauth-logout", async (payload) => {
    const id = String(payload.id ?? "");
    logoutOAuth(id);
    oauthFlows.delete(id);
    await restartGlobal(manager);
    return { ...oauthStatus(id), pending: false, error: "" };
  });
  operation("elicitations", async () => ({ items: manager.elicitations.list() }));
  operation("elicitation", async (payload) => {
    const id = String(payload.id ?? "");
    const action = String(payload.action ?? "");
    return manager.elicitations.respond(id, action, payload.content);
  });
  operation("presets", async () => ({ presets: presets() }));
  operation("trust-project", async () => {
    const config = loadConfig({ cwd: process.cwd() });
    if (!config.projectConfig) throw new Error("нет .dsh/mcp.json");
    const marker = path.join(path.dirname(config.projectConfig), "mcp.trusted");
    fs.writeFileSync(marker, `${new Date().toISOString()}\n`, "utf8");
    await restartGlobal(manager);
    return configSnapshot(manager);
  });
  operation("save", async (payload) => {
    const { id, transport, trusted } = validateServer(payload);
    const secrets = { ...loadSecrets() };
    if (payload.tokenEnv && !payload.token && !secrets[`${id}.${String(payload.tokenEnv)}`]) {
      throw new Error(`для ${payload.tokenEnv} нужен токен`);
    }
    if (payload.tokenHeader && payload.token && !payload.tokenHeader) throw new Error("tokenHeader обязателен для HTTP-токена");
    const raw = { trusted, enabled: payload.enabled !== false, sampling: payload.sampling === true, elicitation: payload.elicitation === true };
    if (transport === "http") {
      raw.url = String(payload.url).trim();
      const headers = {};
      if (payload.token && payload.tokenHeader) {
        headers[String(payload.tokenHeader)] = `Bearer \${secret:${id}.token}`;
        secrets[`${id}.token`] = String(payload.token);
      }
      if (payload.headers && typeof payload.headers === "object") {
        for (const [key, value] of Object.entries(payload.headers)) {
          if (/^[A-Za-z0-9-]+$/u.test(key)) headers[key] = String(value);
        }
      }
      if (Object.keys(headers).length > 0) raw.headers = headers;
    } else {
      raw.command = String(payload.command).trim();
      raw.args = Array.isArray(payload.args) ? payload.args.map(String) : [];
      const env = {};
      if (payload.token && payload.tokenEnv) {
        env[String(payload.tokenEnv)] = `\${secret:${id}.${String(payload.tokenEnv)}}`;
        secrets[`${id}.${String(payload.tokenEnv)}`] = String(payload.token);
      }
      if (payload.env && typeof payload.env === "object") {
        for (const [key, value] of Object.entries(payload.env)) {
          if (/^[A-Za-z_][A-Za-z0-9_]*$/u.test(key)) env[key] = String(value);
        }
      }
      if (Object.keys(env).length > 0) raw.env = env;
    }
    upsertGlobalServer(id, raw, Object.fromEntries(Object.entries(secrets).filter(([key]) => key.startsWith(`${id}.`))));
    saveSecrets(secrets);
    await restartGlobal(manager);
    return configSnapshot(manager);
  });
  operation("remove", async (payload) => {
    const id = String(payload.id ?? "");
    removeGlobalServer(id);
    await restartGlobal(manager);
    return configSnapshot(manager);
  });
  operation("toggle", async (payload) => {
    const id = String(payload.id ?? "");
    setGlobalServerFlags(id, { enabled: payload.enabled, trusted: payload.trusted });
    await restartGlobal(manager);
    return configSnapshot(manager);
  });
  operation("test", async (payload) => {
    const config = loadConfig({ cwd: process.cwd() });
    const server = config.servers.find((item) => item.id === String(payload.id ?? ""));
    if (!server) throw new Error("server not found");
    const record = await manager.connect(server);
    manager.registerTools();
    return {
      connected: Boolean(record.client?.connected),
      tools: record.tools.length,
      error: record.error,
      serverInfo: record.client?.serverInfo ?? null,
    };
  });
  operation("tools", async (payload) => {
    const config = loadConfig({ cwd: process.cwd() });
    const server = config.servers.find((item) => item.id === String(payload.id ?? ""));
    if (!server) throw new Error("server not found");
    const record = await manager.connect(server);
    return {
      tools: record.tools.map((tool) => ({
        name: tool.name,
        description: tool.description ?? "",
        schema: tool.inputSchema ?? null,
      })),
      error: record.error,
    };
  });
  operation("prompts", async (payload) => {
    const config = loadConfig({ cwd: process.cwd() });
    const server = config.servers.find((item) => item.id === String(payload.id ?? ""));
    if (!server) throw new Error("server not found");
    const record = await manager.connect(server);
    if (!record.client?.connected) return { prompts: [], error: record.error };
    try {
      const prompts = await manager.prompts(server.id);
      record.prompts = prompts;
      return { prompts, error: "" };
    } catch (error) {
      return { prompts: [], error: error instanceof Error ? error.message : String(error) };
    }
  });
  operation("prompt", async (payload) => {
    const config = loadConfig({ cwd: process.cwd() });
    const server = config.servers.find((item) => item.id === String(payload.id ?? ""));
    if (!server) throw new Error("server not found");
    await manager.connect(server);
    const result = await manager.prompt(server.id, String(payload.name ?? ""), payload.arguments ?? {});
    return { text: promptText(result), description: result?.description ?? "" };
  });
  operation("call", async (payload) => {
    const config = loadConfig({ cwd: process.cwd() });
    const server = config.servers.find((item) => item.id === String(payload.id ?? ""));
    if (!server) throw new Error("server not found");
    await manager.connect(server);
    const text = await manager.call(server.id, String(payload.tool ?? ""), payload.arguments ?? {});
    return { text };
  });
}
