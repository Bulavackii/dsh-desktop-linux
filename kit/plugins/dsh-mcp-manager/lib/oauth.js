/**
 * MCP OAuth 2.1 for HTTP servers.
 *
 * Public client + authorization code + PKCE S256 + loopback redirect.
 * Discovery: RFC 9728 protected-resource metadata, then RFC 8414/OIDC
 * authorization-server metadata. Registration: RFC 7591 dynamic client
 * registration. Tokens are stored outside mcp.json in `mcp.oauth.json` (0600).
 */
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import { mcpHome } from "./config.js";

const TIMEOUT_MS = 5 * 60_000;
const CLIENT_NAME = "DSH Desktop Kit";

export function oauthTokenPath(home = mcpHome()) {
  return `${home.replace(/[\\/]+$/u, "")}/mcp.oauth.json`;
}

export function loadOAuthTokens(home = mcpHome()) {
  try {
    const parsed = JSON.parse(fs.readFileSync(oauthTokenPath(home), "utf8"));
    return parsed && typeof parsed === "object" && parsed.servers && typeof parsed.servers === "object" ? parsed : { version: 1, servers: {} };
  } catch {
    return { version: 1, servers: {} };
  }
}

export function saveOAuthTokens(data, home = mcpHome()) {
  const file = oauthTokenPath(home);
  fs.mkdirSync(home, { recursive: true, mode: 0o700 });
  const temp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temp, `${JSON.stringify(data, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
  fs.renameSync(temp, file);
  return file;
}

export function oauthStatus(serverId, home = mcpHome()) {
  const token = loadOAuthTokens(home).servers?.[serverId];
  if (!token) return { hasToken: false, expiresAt: null, scope: "", resource: "" };
  return {
    hasToken: true,
    expiresAt: token.expiresAt ?? null,
    scope: token.scope ?? "",
    resource: token.resource ?? "",
  };
}

export function logoutOAuth(serverId, home = mcpHome()) {
  const data = loadOAuthTokens(home);
  if (data.servers?.[serverId]) {
    delete data.servers[serverId];
    saveOAuthTokens(data, home);
  }
  return { removed: true };
}

function base64url(buffer) {
  return buffer.toString("base64").replace(/\+/gu, "-").replace(/\//gu, "_").replace(/=+$/gu, "");
}

function pkce() {
  const verifier = base64url(crypto.randomBytes(48));
  const challenge = base64url(crypto.createHash("sha256").update(verifier).digest());
  return { verifier, challenge };
}

function stateValue() {
  return base64url(crypto.randomBytes(24));
}

function sameState(left, right) {
  const a = Buffer.from(String(left));
  const b = Buffer.from(String(right));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

async function json(url, init = {}, fetchImpl = fetch) {
  const response = await fetchImpl(url, {
    ...init,
    headers: { accept: "application/json", ...(init.headers ?? {}) },
    signal: init.signal ?? AbortSignal.timeout(15_000),
  });
  const text = await response.text();
  let body;
  try { body = text ? JSON.parse(text) : null; } catch { body = null; }
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}${text ? ` — ${text.slice(0, 300)}` : ""}`);
  if (!body || typeof body !== "object") throw new Error(`${url}: invalid JSON`);
  return body;
}

function normalizeResource(serverUrl) {
  const url = new URL(serverUrl);
  if (url.protocol !== "https:" && !["127.0.0.1", "localhost", "::1"].includes(url.hostname)) {
    throw new Error("MCP OAuth requires https (http is allowed only for localhost)");
  }
  url.hash = "";
  return url.href;
}

async function discover(serverUrl, fetchImpl) {
  const resource = normalizeResource(serverUrl);
  const base = new URL(resource);
  const candidates = [
    `${base.origin}/.well-known/oauth-protected-resource${base.pathname}`,
    `${base.origin}/.well-known/oauth-protected-resource`,
  ];
  let prm = null;
  for (const candidate of [...new Set(candidates)]) {
    try { prm = await json(candidate, {}, fetchImpl); break; } catch { /* try next */ }
  }
  if (!prm) throw new Error("OAuth: protected resource metadata not found (/.well-known/oauth-protected-resource)");
  const issuer = Array.isArray(prm.authorization_servers) && prm.authorization_servers[0]
    ? String(prm.authorization_servers[0])
    : base.origin;
  const issuerUrl = new URL(issuer);
  const metadataUrls = [
    `${issuerUrl.origin}/.well-known/oauth-authorization-server${issuerUrl.pathname}`,
    `${issuerUrl.origin}/.well-known/oauth-authorization-server`,
    `${issuerUrl.origin}/.well-known/openid-configuration${issuerUrl.pathname}`,
    `${issuerUrl.origin}/.well-known/openid-configuration`,
  ];
  let metadata = null;
  for (const candidate of [...new Set(metadataUrls)]) {
    try { metadata = await json(candidate, {}, fetchImpl); break; } catch { /* try next */ }
  }
  if (!metadata?.authorization_endpoint || !metadata?.token_endpoint) {
    throw new Error("OAuth: authorization-server metadata is missing authorization_endpoint/token_endpoint");
  }
  if (metadata.issuer && new URL(String(metadata.issuer)).origin !== issuerUrl.origin) {
    throw new Error("OAuth: authorization-server metadata issuer does not match the advertised issuer");
  }
  return {
    resource,
    issuer,
    authorizationEndpoint: String(metadata.authorization_endpoint),
    tokenEndpoint: String(metadata.token_endpoint),
    registrationEndpoint: typeof metadata.registration_endpoint === "string" ? metadata.registration_endpoint : "",
    revocationEndpoint: typeof metadata.revocation_endpoint === "string" ? metadata.revocation_endpoint : "",
    scopes: Array.isArray(prm.scopes_supported) ? prm.scopes_supported.map(String) : [],
    tokenEndpointAuthMethods: Array.isArray(metadata.token_endpoint_auth_methods_supported)
      ? metadata.token_endpoint_auth_methods_supported.map(String)
      : ["none"],
  };
}

async function registerClient(meta, redirectUri, fetchImpl) {
  if (!meta.registrationEndpoint) throw new Error("OAuth: server does not expose dynamic client registration; register the client manually");
  const body = await json(meta.registrationEndpoint, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      client_name: CLIENT_NAME,
      redirect_uris: [redirectUri],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: meta.tokenEndpointAuthMethods.includes("none") ? "none" : meta.tokenEndpointAuthMethods[0],
    }),
  }, fetchImpl);
  if (!body.client_id) throw new Error("OAuth: registration response has no client_id");
  return {
    clientId: String(body.client_id),
    clientSecret: typeof body.client_secret === "string" ? body.client_secret : "",
    authMethod: typeof body.token_endpoint_auth_method === "string" ? body.token_endpoint_auth_method : "none",
  };
}

function authorizationUrl(meta, client, redirectUri, state, challenge) {
  const url = new URL(meta.authorizationEndpoint);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", client.clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("state", state);
  url.searchParams.set("code_challenge", challenge);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("resource", meta.resource);
  if (meta.scopes.length > 0) url.searchParams.set("scope", meta.scopes.join(" "));
  return url.href;
}

function listen(server) {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve(server.address().port));
  });
}

function close(server) {
  return new Promise((resolve) => server.close(() => resolve()));
}

async function exchangeCode(meta, client, code, verifier, redirectUri, fetchImpl) {
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri,
    client_id: client.clientId,
    code_verifier: verifier,
    resource: meta.resource,
  });
  if (client.clientSecret && client.authMethod !== "none") body.set("client_secret", client.clientSecret);
  return tokenRequest(meta.tokenEndpoint, body, fetchImpl, client);
}

async function tokenRequest(tokenEndpoint, body, fetchImpl, client = null) {
  const headers = { "content-type": "application/x-www-form-urlencoded", accept: "application/json" };
  if (client?.clientSecret && client.authMethod === "client_secret_basic") {
    headers.authorization = `Basic ${Buffer.from(`${client.clientId}:${client.clientSecret}`).toString("base64")}`;
    body.delete("client_secret");
  }
  const response = await fetchImpl(tokenEndpoint, {
    method: "POST",
    headers,
    body: body.toString(),
    signal: AbortSignal.timeout(20_000),
  });
  const text = await response.text();
  let parsed = null;
  try { parsed = text ? JSON.parse(text) : null; } catch { parsed = null; }
  if (!response.ok) throw new Error(`OAuth token endpoint: HTTP ${response.status}${text ? ` — ${text.slice(0, 300)}` : ""}`);
  if (!parsed || typeof parsed.access_token !== "string") throw new Error("OAuth token endpoint: no access_token");
  return parsed;
}

function expiry(seconds) {
  const value = Number(seconds);
  return new Date(Date.now() + (Number.isFinite(value) && value > 0 ? value : 3600) * 1000).toISOString();
}

/**
 * Start an OAuth flow. The returned completion resolves after the loopback
 * callback and token exchange; callers should persist it.
 */
export async function startOAuth(server, { fetchImpl = fetch, timeoutMs = TIMEOUT_MS } = {}) {
  if (!server?.url) throw new Error("OAuth is available only for HTTP MCP servers");
  const meta = await discover(server.url, fetchImpl);
  const verifier = pkce();
  const state = stateValue();
  let settle;
  const completion = new Promise((resolve, reject) => {
    settle = { resolve, reject };
  });
  let serverHandle;
  let timer;
  const finish = async (fn, value) => {
    if (timer) clearTimeout(timer);
    try { if (serverHandle) await close(serverHandle); } catch { /* best effort */ }
    fn(value);
  };
  const handler = async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      if (url.pathname !== "/callback") {
        res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
        res.end("Not found");
        return;
      }
      const error = url.searchParams.get("error");
      if (error) {
        res.writeHead(400, { "content-type": "text/html; charset=utf-8" });
        res.end("<h1>OAuth отклонён</h1><p>Можно закрыть окно и вернуться в DSH.</p>");
        await finish(settle.reject, new Error(`OAuth: ${error}${url.searchParams.get("error_description") ? ` — ${url.searchParams.get("error_description")}` : ""}`));
        return;
      }
      if (!sameState(url.searchParams.get("state"), state)) {
        res.writeHead(400, { "content-type": "text/html; charset=utf-8" });
        res.end("<h1>Неверный state</h1>");
        await finish(settle.reject, new Error("OAuth: state mismatch"));
        return;
      }
      const code = url.searchParams.get("code");
      if (!code) throw new Error("OAuth: callback has no code");
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end("<h1>DSH подключён</h1><p>Можно закрыть окно и вернуться в DSH.</p>");
      const tokens = await exchangeCode(meta, client, code, verifier.verifier, redirectUri, fetchImpl);
      await finish(settle.resolve, { tokens, meta, client, redirectUri });
    } catch (error) {
      try { res.writeHead(500, { "content-type": "text/plain; charset=utf-8" }); res.end("OAuth failed"); } catch { /* already sent */ }
      await finish(settle.reject, error);
    }
  };
  serverHandle = http.createServer((req, res) => { void handler(req, res); });
  const port = await listen(serverHandle);
  const redirectUri = `http://127.0.0.1:${port}/callback`;
  let client;
  try {
    client = await registerClient(meta, redirectUri, fetchImpl);
  } catch (error) {
    await close(serverHandle);
    throw error;
  }
  const authorizeUrl = authorizationUrl(meta, client, redirectUri, state, verifier.challenge);
  timer = setTimeout(() => {
    void finish(settle.reject, new Error("OAuth: timed out (5 minutes)"));
  }, timeoutMs);
  timer.unref?.();
  return {
    authorizeUrl,
    state,
    redirectUri,
    completion: completion.then(({ tokens, meta: metadata, client: clientInfo }) => ({
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token ?? "",
      tokenType: tokens.token_type ?? "Bearer",
      scope: tokens.scope ?? metadata.scopes.join(" "),
      expiresAt: expiry(tokens.expires_in),
      tokenEndpoint: metadata.tokenEndpoint,
      clientId: clientInfo.clientId,
      clientSecret: clientInfo.clientSecret,
      authMethod: clientInfo.authMethod,
      resource: metadata.resource,
    })),
  };
}

export function storeOAuth(serverId, token, home = mcpHome()) {
  const data = loadOAuthTokens(home);
  data.servers[serverId] = token;
  saveOAuthTokens(data, home);
  return token;
}

/**
 * Return a usable access token, refreshing when it expires within 60 seconds.
 * Returns null when the server was never authorized.
 */
export async function getAccessToken(serverId, { fetchImpl = fetch, home = mcpHome(), resource = "" } = {}) {
  const data = loadOAuthTokens(home);
  const token = data.servers?.[serverId];
  if (!token?.accessToken) return null;
  if (resource && token.resource) {
    try {
      const requested = new URL(resource);
      requested.hash = "";
      const bound = new URL(token.resource);
      bound.hash = "";
      if (requested.href !== bound.href) throw new Error(`OAuth token audience mismatch for ${serverId}; sign in again`);
    } catch (error) {
      if (error instanceof Error && error.message.includes("audience mismatch")) throw error;
      throw new Error(`OAuth token has an invalid resource for ${serverId}; sign in again`);
    }
  }
  const expires = Date.parse(token.expiresAt ?? "");
  if (!Number.isFinite(expires) || expires > Date.now() + 60_000) return token.accessToken;
  if (!token.refreshToken) throw new Error(`OAuth token expired for ${serverId}; sign in again`);
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: token.refreshToken,
    client_id: token.clientId,
    resource: token.resource,
  });
  if (token.clientSecret && token.authMethod !== "none") body.set("client_secret", token.clientSecret);
  const refreshed = await tokenRequest(token.tokenEndpoint, body, fetchImpl, {
    clientId: token.clientId,
    clientSecret: token.clientSecret,
    authMethod: token.authMethod,
  });
  const next = {
    ...token,
    accessToken: refreshed.access_token,
    refreshToken: refreshed.refresh_token ?? token.refreshToken,
    expiresAt: expiry(refreshed.expires_in),
    scope: refreshed.scope ?? token.scope,
  };
  storeOAuth(serverId, next, home);
  return next.accessToken;
}
