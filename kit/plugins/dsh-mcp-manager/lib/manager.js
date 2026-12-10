/**
 * MCP server manager: connection lifecycle, tool mapping and status.
 */
import { McpClient } from "./client.js";
import { getAccessToken } from "./oauth.js";
import { runSampling } from "./sampling.js";
import { ElicitationQueue } from "./elicitation.js";
import path from "node:path";
import { pathToFileURL } from "node:url";

function sanitize(value) {
  return String(value ?? "").replace(/[^A-Za-z0-9_-]+/gu, "_").replace(/^_+|_+$/gu, "").slice(0, 48);
}

function toolOutput() {
  return {
    schema: { type: "object", additionalProperties: true },
    render(_args, value) {
      const text = typeof value?.text === "string" ? value.text : JSON.stringify(value);
      return [{ type: "text", text: String(text).slice(0, 40_000) }];
    },
  };
}

function textFromContent(content) {
  if (!Array.isArray(content)) return "";
  return content
    .map((block) => {
      if (block?.type === "text" && typeof block.text === "string") return block.text;
      if (block?.type === "image") return `[image ${block.mimeType || "image"}]`;
      if (block?.type === "resource") return `[resource ${block.resource?.uri || ""}]`;
      return "";
    })
    .filter(Boolean)
    .join("\n");
}

export class McpManager {
  constructor(ctx) {
    this.ctx = ctx;
    this.clients = new Map();
    this.tools = new Map();
    this.disposers = [];
    this.closed = false;
    this.elicitations = new ElicitationQueue();
  }

  reopen() {
    this.closed = false;
    if (this.elicitations.closed) this.elicitations = new ElicitationQueue();
  }

  toolName(serverId, toolName) {
    const base = `mcp__${sanitize(serverId)}__${sanitize(toolName)}`;
    if (base.length <= 64 && !this.tools.has(base)) return base;
    let suffix = 2;
    while (`${base.slice(0, 60)}_${suffix}`.length <= 64 && this.tools.has(`${base.slice(0, 60)}_${suffix}`)) suffix += 1;
    return `${base.slice(0, 60)}_${suffix}`;
  }

  async handleServerRequest(server, message) {
    const root = path.resolve(server.cwd || process.cwd());
    if (message.method === "roots/list") {
      return {
        roots: [{
          uri: pathToFileURL(root).href,
          name: path.basename(root) || "workspace",
        }],
      };
    }
    if (message.method === "ping") return {};
    if (message.method === "sampling/createMessage") {
      return runSampling(this.ctx, server, message.params ?? {});
    }
    if (message.method === "elicitation/create") {
      if (server.elicitation !== true) {
        const error = new Error(`MCP ${server.id}: elicitation is disabled for this server`);
        error.code = -32601;
        throw error;
      }
      return this.elicitations.create(server, message.params ?? {});
    }
    const error = new Error(`${message.method}: not supported by DSH; elicitation requires explicit approval`);
    error.code = -32601;
    throw error;
  }

  async connect(server) {
    if (this.closed) throw new Error("MCP manager is closed");
    const existing = this.clients.get(server.id);
    if (existing?.client?.connected) return existing;
    const client = new McpClient({
      ...server,
      tokenProvider: server.url ? () => getAccessToken(server.id, { resource: server.url }).catch(() => null) : undefined,
      onServerRequest: (message) => this.handleServerRequest(server, message),
    }, this.ctx.logger);
    try {
      await client.connect();
      if (this.closed) {
        await client.close().catch(() => {});
        throw new Error("MCP manager is closed");
      }
      const tools = await client.listTools();
      const record = { server, client, tools, resources: [], prompts: [], error: "" };
      this.clients.set(server.id, record);
      for (const tool of tools) {
        const name = this.toolName(server.id, tool.name);
        this.tools.set(name, { serverId: server.id, tool, record });
      }
      return record;
    } catch (error) {
      await client.close().catch(() => {});
      const record = { server, client: null, tools: [], resources: [], prompts: [], error: error instanceof Error ? error.message : String(error) };
      this.clients.set(server.id, record);
      return record;
    }
  }

  async connectAll(servers) {
    const results = await Promise.allSettled(servers.map((server) => this.connect(server)));
    return results;
  }

  registerTools() {
    if (this.closed) return;
    for (const [name, entry] of this.tools) {
      const definition = {
        name,
        description: `MCP ${entry.serverId}/${entry.tool.name}: ${entry.tool.description || "server tool"}`,
        parameters: entry.tool.inputSchema && typeof entry.tool.inputSchema === "object"
          ? entry.tool.inputSchema
          : { type: "object", properties: {} },
        output: toolOutput(),
        async execute(input, exec) {
          const record = entry.record;
          if (!record?.client?.connected) return { ok: false, text: `MCP ${entry.serverId}: server is not connected` };
          try {
            const result = await record.client.callTool(entry.tool.name, input ?? {});
            const text = textFromContent(result?.content) || (result?.structuredContent ? JSON.stringify(result.structuredContent) : "");
            return { ok: result?.isError !== true, text: `MCP ${entry.serverId}/${entry.tool.name}:\n${text}` };
          } catch (error) {
            return { ok: false, text: `MCP ${entry.serverId}/${entry.tool.name}: ${error instanceof Error ? error.message : String(error)}` };
          }
        },
      };
      try {
        const dispose = this.ctx.tools.register(definition);
        if (typeof dispose === "function") this.disposers.push(dispose);
      } catch (error) {
        this.ctx.logger?.warn?.(`[mcp] tool ${name} skipped: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  }

  async call(serverId, toolName, args) {
    const record = this.clients.get(serverId);
    if (!record?.client?.connected) throw new Error(`MCP server not connected: ${serverId}`);
    const result = await record.client.callTool(toolName, args);
    return textFromContent(result?.content) || (result?.structuredContent ? JSON.stringify(result.structuredContent) : "");
  }

  async resources(serverId) {
    const record = this.clients.get(serverId);
    if (!record?.client?.connected) throw new Error(`MCP server not connected: ${serverId}`);
    return record.client.listResources();
  }

  async readResource(serverId, uri) {
    const record = this.clients.get(serverId);
    if (!record?.client?.connected) throw new Error(`MCP server not connected: ${serverId}`);
    return record.client.readResource(uri);
  }

  async prompts(serverId) {
    const record = this.clients.get(serverId);
    if (!record?.client?.connected) throw new Error(`MCP server not connected: ${serverId}`);
    return record.client.listPrompts();
  }

  async prompt(serverId, name, args) {
    const record = this.clients.get(serverId);
    if (!record?.client?.connected) throw new Error(`MCP server not connected: ${serverId}`);
    return record.client.getPrompt(name, args);
  }

  status() {
    return [...this.clients.values()].map((record) => ({
      id: record.server.id,
      scope: record.server.scope,
      trusted: record.server.trusted,
      connected: Boolean(record.client?.connected),
      tools: record.tools.length,
      error: record.error,
      serverInfo: record.client?.serverInfo ?? null,
    }));
  }

  async close() {
    this.closed = true;
    this.elicitations.cancelAll();
    for (const dispose of this.disposers.splice(0)) {
      try { dispose(); } catch { /* best effort */ }
    }
    await Promise.allSettled([...this.clients.values()].map((record) => record.client?.close?.()));
    this.clients.clear();
    this.tools.clear();
  }
}
