/**
 * Minimal MCP client: JSON-RPC 2.0 over stdio or streamable HTTP.
 *
 * No SDK dependency: the kit stays installable as one package. Supports the
 * primitives the manager needs today: initialize, tools/list, tools/call,
 * resources/list, resources/read, resources/templates/list.
 */
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";

const PROTOCOL_VERSION = "2025-06-18";

function makeId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function parseJsonRpc(line) {
  try {
    return JSON.parse(line);
  } catch {
    return null;
  }
}

class StdioTransport {
  constructor(config) {
    this.config = config;
    this.pending = new Map();
    this.child = null;
    this.closed = false;
    this.stderr = "";
    this.requestHandler = null;
  }

  setRequestHandler(handler) {
    this.requestHandler = handler;
  }

  async start() {
    this.child = spawn(this.config.command, this.config.args, {
      cwd: this.config.cwd || process.cwd(),
      env: { ...process.env, ...this.config.env },
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    });
    const reader = createInterface({ input: this.child.stdout });
    reader.on("line", (line) => {
      const message = parseJsonRpc(line);
      if (!message) return;
      if (message.method !== undefined && message.id !== undefined) {
        const handler = this.requestHandler;
        Promise.resolve()
          .then(() => handler ? handler(message) : Promise.reject(Object.assign(new Error("method not supported"), { code: -32601 })))
          .then((result) => {
            this.child?.stdin?.write(`${JSON.stringify({ jsonrpc: "2.0", id: message.id, result: result ?? {} })}\n`);
          })
          .catch((error) => {
            this.child?.stdin?.write(`${JSON.stringify({ jsonrpc: "2.0", id: message.id, error: { code: error?.code ?? -32603, message: error instanceof Error ? error.message : String(error) } })}\n`);
          });
        return;
      }
      if (message.id !== undefined && this.pending.has(String(message.id))) {
        const waiter = this.pending.get(String(message.id));
        this.pending.delete(String(message.id));
        clearTimeout(waiter.timer);
        if (message.error) waiter.reject(new Error(message.error.message || "MCP error"));
        else waiter.resolve(message.result);
      }
    });
    this.child.stderr.on("data", (chunk) => {
      this.stderr = `${this.stderr}${chunk.toString("utf8")}`.slice(-4_000);
    });
    this.child.on("exit", (code) => {
      for (const waiter of this.pending.values()) {
        clearTimeout(waiter.timer);
        waiter.reject(new Error(`MCP server exited (${code ?? "?"}): ${this.stderr.trim().slice(-500)}`));
      }
      this.pending.clear();
      this.closed = true;
    });
  }

  async request(method, params, timeoutMs) {
    if (this.closed || !this.child?.stdin?.writable) throw new Error("MCP server is not running");
    const id = makeId();
    const payload = { jsonrpc: "2.0", id, method, params: params ?? {} };
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`MCP ${method} timed out after ${timeoutMs}ms`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      this.child.stdin.write(`${JSON.stringify(payload)}\n`, (error) => {
        if (!error) return;
        clearTimeout(timer);
        this.pending.delete(id);
        reject(error);
      });
    });
  }

  notify(method, params) {
    if (this.closed || !this.child?.stdin?.writable) return;
    this.child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", method, params: params ?? {} })}\n`);
  }

  async close() {
    this.closed = true;
    for (const waiter of this.pending.values()) {
      clearTimeout(waiter.timer);
      waiter.reject(new Error("MCP server closed"));
    }
    this.pending.clear();
    try { this.child?.stdin?.end(); } catch { /* best effort */ }
    try { this.child?.kill(); } catch { /* best effort */ }
  }
}

class HttpTransport {
  constructor(config) {
    this.config = config;
    this.sessionId = "";
    this.pending = new Map();
    this.requestHandler = null;
  }

  setRequestHandler(handler) {
    this.requestHandler = handler;
  }

  async respond(id, payload) {
    const token = typeof this.config.tokenProvider === "function" ? await this.config.tokenProvider() : "";
    await fetch(this.config.url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        ...(this.sessionId ? { "mcp-session-id": this.sessionId } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...this.config.headers,
      },
      body: JSON.stringify({ jsonrpc: "2.0", id, ...payload }),
    }).catch(() => {});
  }

  async handleServerRequest(message) {
    try {
      const handler = this.requestHandler;
      const result = handler ? await handler(message) : await Promise.reject(Object.assign(new Error("method not supported"), { code: -32601 }));
      await this.respond(message.id, { result: result ?? {} });
    } catch (error) {
      await this.respond(message.id, { error: { code: error?.code ?? -32603, message: error instanceof Error ? error.message : String(error) } });
    }
  }

  async readSse(response) {
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    const consume = async (event) => {
      for (const line of event.split(/\r?\n/u)) {
        if (!line.startsWith("data:")) continue;
        const message = parseJsonRpc(line.slice(5).trim());
        if (!message) continue;
        if (message.method !== undefined && message.id !== undefined) {
          void this.handleServerRequest(message);
          continue;
        }
        if (message.id === undefined) continue;
        if (message.error) throw new Error(message.error.message || "MCP error");
        if (message.result !== undefined) return { found: true, value: message.result };
      }
      return { found: false };
    };
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let boundary;
      while ((boundary = buffer.search(/\r?\n\r?\n/u)) >= 0) {
        const event = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary).replace(/^\r?\n\r?\n/u, "");
        const result = await consume(event);
        if (result.found) {
          try { await reader.cancel(); } catch { /* best effort */ }
          return result.value;
        }
      }
    }
    if (buffer.trim()) {
      const result = await consume(buffer);
      if (result.found) return result.value;
    }
    throw new Error("MCP HTTP: no JSON-RPC response in event stream");
  }

  async request(method, params, timeoutMs) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error("timeout")), timeoutMs);
    try {
      const token = typeof this.config.tokenProvider === "function" ? await this.config.tokenProvider() : "";
      const response = await fetch(this.config.url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          ...(this.sessionId ? { "mcp-session-id": this.sessionId } : {}),
          ...(token ? { authorization: `Bearer ${token}` } : {}),
          ...this.config.headers,
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: makeId(), method, params: params ?? {} }),
        signal: controller.signal,
      });
      const sessionId = response.headers.get("mcp-session-id");
      if (sessionId) this.sessionId = sessionId;
      if (!response.ok) throw new Error(`MCP HTTP ${response.status}: ${(await response.text()).slice(0, 500)}`);
      const contentType = response.headers.get("content-type") || "";
      if (contentType.includes("text/event-stream")) return await this.readSse(response);
      const text = await response.text();
      if (text.trim() === "") return undefined;
      const message = parseJsonRpc(text);
      if (!message) throw new Error("MCP HTTP: invalid JSON response");
      if (message.method !== undefined && message.id !== undefined) {
        void this.handleServerRequest(message);
        throw new Error("MCP HTTP: server request without a tool result");
      }
      if (message.error) throw new Error(message.error.message || "MCP error");
      return message.result;
    } finally {
      clearTimeout(timer);
    }
  }

  notify() {
    /* MCP streamable HTTP notifications are optional for our read-only tools. */
  }

  async close() {
    /* stateless: nothing to close */
  }
}

export class McpClient {
  constructor(config, logger) {
    this.config = config;
    this.logger = logger;
    this.transport = config.url ? new HttpTransport(config) : new StdioTransport(config);
    this.connected = false;
    this.serverInfo = null;
    this.capabilities = {};
    this.tools = [];
    this.resources = [];
    this.prompts = [];
  }

  async connect() {
    await this.transport.start?.();
    const canHandle = typeof this.transport.setRequestHandler === "function" && typeof this.config.onServerRequest === "function";
    if (canHandle) this.transport.setRequestHandler(this.config.onServerRequest);
    const result = await this.transport.request(
      "initialize",
      {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: canHandle
          ? {
            roots: { listChanged: false },
            ...(this.config.sampling === true ? { sampling: {} } : {}),
            ...(this.config.elicitation === true ? { elicitation: {} } : {}),
          }
          : {},
        clientInfo: { name: "dsh-mcp-manager", version: "1.0.0" },
      },
      this.config.timeoutMs,
    );
    this.serverInfo = result?.serverInfo ?? null;
    this.capabilities = result?.capabilities ?? {};
    this.transport.notify("notifications/initialized");
    this.connected = true;
    return this;
  }

  async listTools() {
    const tools = [];
    let cursor;
    do {
      const result = await this.transport.request("tools/list", cursor ? { cursor } : {}, this.config.timeoutMs);
      if (Array.isArray(result?.tools)) tools.push(...result.tools);
      cursor = result?.nextCursor;
    } while (cursor);
    this.tools = tools;
    return tools;
  }

  async callTool(name, args = {}) {
    return this.transport.request("tools/call", { name, arguments: args }, this.config.timeoutMs);
  }

  async listResources() {
    if (!this.capabilities.resources) return [];
    const result = await this.transport.request("resources/list", {}, this.config.timeoutMs);
    this.resources = Array.isArray(result?.resources) ? result.resources : [];
    return this.resources;
  }

  async readResource(uri) {
    return this.transport.request("resources/read", { uri }, this.config.timeoutMs);
  }

  async listPrompts() {
    if (!this.capabilities.prompts) return [];
    const prompts = [];
    let cursor;
    do {
      const result = await this.transport.request("prompts/list", cursor ? { cursor } : {}, this.config.timeoutMs);
      if (Array.isArray(result?.prompts)) prompts.push(...result.prompts);
      cursor = result?.nextCursor;
    } while (cursor);
    this.prompts = prompts;
    return prompts;
  }

  async getPrompt(name, args = {}) {
    return this.transport.request("prompts/get", { name, arguments: args }, this.config.timeoutMs);
  }

  async close() {
    await this.transport.close?.();
    this.connected = false;
  }
}
