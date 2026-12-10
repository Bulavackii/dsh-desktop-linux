import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { getAccessToken, loadOAuthTokens, oauthStatus, startOAuth, storeOAuth } from "../plugins/dsh-mcp-manager/lib/oauth.js";

const home = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-oauth-"));
let base = "";
let codeVerifier = "";
const seen = { register: 0, authorize: 0, token: 0 };
const server = http.createServer((req, res) => {
  const url = new URL(req.url ?? "/", base);
  const send = (status, body, headers = {}) => {
    res.writeHead(status, { "content-type": "application/json", ...headers });
    res.end(JSON.stringify(body));
  };
  if (url.pathname.endsWith("/.well-known/oauth-protected-resource") || url.pathname === "/.well-known/oauth-protected-resource/mcp") {
    return send(200, { resource: `${base}/mcp`, authorization_servers: [base], scopes_supported: ["read"] });
  }
  if (url.pathname === "/.well-known/oauth-authorization-server") {
    return send(200, {
      issuer: base,
      authorization_endpoint: `${base}/authorize`,
      token_endpoint: `${base}/token`,
      registration_endpoint: `${base}/register`,
      token_endpoint_auth_methods_supported: ["none"],
    });
  }
  if (url.pathname === "/register") {
    seen.register += 1;
    return send(200, { client_id: "test-client", token_endpoint_auth_method: "none" });
  }
  if (url.pathname === "/authorize") {
    seen.authorize += 1;
    codeVerifier = url.searchParams.get("code_challenge") ?? "";
    const redirect = url.searchParams.get("redirect_uri");
    const state = url.searchParams.get("state");
    res.writeHead(302, { location: `${redirect}?code=test-code&state=${encodeURIComponent(state)}` });
    return res.end();
  }
  if (url.pathname === "/token") {
    seen.token += 1;
    let body = "";
    req.on("data", (chunk) => { body += chunk; });
    req.on("end", () => {
      const params = new URLSearchParams(body);
      if (params.get("grant_type") === "refresh_token") {
        return send(200, { access_token: "access-refreshed", refresh_token: "refresh-2", expires_in: 3600, token_type: "Bearer" });
      }
      if (params.get("code") !== "test-code" || !params.get("code_verifier") || !codeVerifier) return send(400, { error: "invalid_grant" });
      return send(200, { access_token: "access-1", refresh_token: "refresh-1", expires_in: 3600, token_type: "Bearer", scope: "read" });
    });
    return;
  }
  return send(404, { error: "not_found" });
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
base = `http://127.0.0.1:${server.address().port}`;

const flow = await startOAuth({ id: "srv", url: `${base}/mcp` });
assert.equal(seen.register, 1);
assert.ok(flow.authorizeUrl.includes("code_challenge_method=S256"));
assert.ok(flow.authorizeUrl.includes("resource="));
const redirect = await fetch(flow.authorizeUrl, { redirect: "manual" });
assert.equal(redirect.status, 302);
await fetch(redirect.headers.get("location"));
const token = await flow.completion;
assert.equal(token.accessToken, "access-1");
assert.equal(token.refreshToken, "refresh-1");
assert.equal(token.resource, `${base}/mcp`);
storeOAuth("srv", token, home);
assert.equal(oauthStatus("srv", home).hasToken, true);
assert.equal(await getAccessToken("srv", { home }), "access-1");

const stored = loadOAuthTokens(home);
stored.servers.srv.expiresAt = new Date(Date.now() - 1000).toISOString();
fs.writeFileSync(`${home}/mcp.oauth.json`, JSON.stringify(stored), { encoding: "utf8", mode: 0o600 });
fs.chmodSync(`${home}/mcp.oauth.json`, 0o600);
assert.equal(await getAccessToken("srv", { home }), "access-refreshed");
assert.equal(loadOAuthTokens(home).servers.srv.refreshToken, "refresh-2");
if (process.platform !== "win32") {
  assert.equal((fs.statSync(`${home}/mcp.oauth.json`).mode & 0o777).toString(8), "600");
}

server.close();
fs.rmSync(home, { recursive: true, force: true });
console.log("mcp oauth tests: OK");
