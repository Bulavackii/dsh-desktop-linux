/**
 * IDE bridge: a localhost-only JSON endpoint an editor extension can poll.
 *
 * It is deliberately a protocol bridge, not an editor extension. The token is
 * generated per start, never logged, and every request must present it.
 */
import crypto from "node:crypto";
import http from "node:http";

export class IdeBridge {
  constructor() {
    this.server = null;
    this.token = "";
    this.port = 0;
    this.startedAt = null;
  }

  async start(handler) {
    if (this.server) return this.status();
    this.token = crypto.randomBytes(24).toString("hex");
    this.server = http.createServer(async (request, response) => {
      const url = new URL(request.url ?? "/", "http://127.0.0.1");
      if (url.searchParams.get("token") !== this.token && request.headers.authorization !== `Bearer ${this.token}`) {
        response.writeHead(401, { "content-type": "application/json" });
        response.end(JSON.stringify({ error: "unauthorized" }));
        return;
      }
      try {
        if (request.method !== "GET") throw Object.assign(new Error("method not allowed"), { status: 405 });
        if (url.pathname === "/health") {
          response.writeHead(200, { "content-type": "application/json" });
          response.end(JSON.stringify({ ok: true, service: "dsh-ide-bridge", version: "1.0.0" }));
          return;
        }
        if (url.pathname === "/context") {
          const value = await handler?.();
          response.writeHead(200, { "content-type": "application/json" });
          response.end(JSON.stringify(value ?? {}));
          return;
        }
        response.writeHead(404, { "content-type": "application/json" });
        response.end(JSON.stringify({ error: "not found" }));
      } catch (error) {
        response.writeHead(error?.status ?? 500, { "content-type": "application/json" });
        response.end(JSON.stringify({ error: error instanceof Error ? error.message : String(error) }));
      }
    });
    await new Promise((resolve, reject) => {
      this.server.once("error", reject);
      this.server.listen(0, "127.0.0.1", resolve);
    });
    this.port = this.server.address().port;
    this.startedAt = new Date().toISOString();
    return this.status();
  }

  status() {
    return {
      running: Boolean(this.server),
      port: this.port,
      url: this.server ? `http://127.0.0.1:${this.port}` : "",
      token: this.server ? this.token : "",
      startedAt: this.startedAt,
    };
  }

  async stop() {
    if (!this.server) return { running: false };
    await new Promise((resolve) => this.server.close(resolve));
    this.server = null;
    this.port = 0;
    this.token = "";
    this.startedAt = null;
    return { running: false };
  }
}
