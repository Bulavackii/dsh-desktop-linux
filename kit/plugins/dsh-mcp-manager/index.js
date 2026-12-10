/**
 * dsh-mcp-manager — MCP servers for DSH, without an SDK dependency.
 *
 * Global config: `~/.dsh/mcp.json`
 * Project config: `<project>/.dsh/mcp.json` (used by `/mcp`, not auto-started)
 *
 * A server runs only when `trusted: true`. Tools appear as
 * `mcp__<server>__<tool>`; project servers can be inspected and called through
 * `/mcp` even when their tools were not part of the current agent toolset.
 */
import path from "node:path";
import fs from "node:fs";
import { loadConfig, writeTemplate, globalConfigPath, removeGlobalServer, upsertGlobalServer } from "./lib/config.js";
import { catalogText, installCatalog, listCatalog } from "./lib/catalog.js";
import { BOOTSTRAP_IDS, bootstrapStatus, runBootstrap, setBootstrap, setBootstrapTrusted } from "./lib/bootstrap.js";
import { McpManager } from "./lib/manager.js";
import { registerApi } from "./lib/api.js";

export const inject = ["tools", "connection"];

/** Add a discovered local MCP server (stdio) without catalog heuristics. */
export function addLocalServer({ id, command, args = [] } = {}) {
  if (typeof id !== "string" || id.trim().length === 0) throw new Error("id is required");
  if (typeof command !== "string" || command.trim().length === 0) throw new Error("command is required");
  upsertGlobalServer(id.trim(), {
    command: command.trim(),
    args: Array.isArray(args) ? args.map((arg) => String(arg)) : [],
    env: {},
    timeoutMs: 600_000,
    enabled: false,
    trusted: false,
  });
  return globalConfigPath();
}

function serverList(config) {
  return config.servers.map((server) => {
    let transport;
    if (server.url) {
      try { transport = `HTTP ${new URL(server.url).origin}`; } catch { transport = "HTTP (invalid url)"; }
    } else {
      transport = `stdio ${server.command} (${server.args.length} args)`;
    }
    return `- ${server.id} [${server.scope}] ${server.enabled ? "enabled" : "disabled"} ${server.trusted ? "trusted" : "UNTRUSTED"} · ${transport}`;
  });
}

function formatStatus(manager) {
  const rows = manager.status();
  if (rows.length === 0) return "MCP: нет подключённых серверов.";
  return rows
    .map((row) => `- ${row.id}: ${row.connected ? `connected, tools ${row.tools}` : `not connected${row.error ? ` — ${row.error}` : ""}`}${row.serverInfo ? ` · ${row.serverInfo.name ?? ""} ${row.serverInfo.version ?? ""}`.trimEnd() : ""}`)
    .join("\n");
}

function commandCwd(ctx) {
  try {
    return ctx.get?.("agents")?.currentInitiator?.()?.session?.header?.cwd || process.cwd();
  } catch {
    return process.cwd();
  }
}

function registerCommand(ctx, manager) {
  ctx.commands.register({
    name: "mcp",
    description: "MCP-серверы: каталог, установка, bootstrap, список, инструменты, prompts, resources, reload",
    input: { hint: "catalog | install <id> [--force] | add <id> <command> [args...] | remove <id> | bootstrap [status|on|off|run] | list | trust | untrust | tools [server] | prompts [server] | prompt <server> <name> [json] | call <server> <tool> [json] | resources <server> | read <server> <uri> | reload | init" },
    recordInput: false,
    async handler({ rawInput }) {
      const input = String(rawInput ?? "").trim();
      const [action = "list", ...rest] = input.split(/\s+/u);
      try {
        if (action === "init") {
          const result = writeTemplate();
          return { kind: "success", text: result.created ? `Создан ${result.file}` : `Уже существует: ${result.file}` };
        }
        if (action === "add") {
          const id = rest[0];
          const command = rest[1];
          if (!id || !command) return { kind: "error", text: "/mcp add: укажите id и command, например /mcp add imagegen C:/AI/imagegen/python.exe C:/AI/imagegen/mcp_server.py" };
          try {
            const file = addLocalServer({ id, command, args: rest.slice(2) });
            return { kind: "success", text: `Сервер ${id} добавлен в ${file}: enabled=false, trusted=false. Проверьте команду и включите доверие в Settings → MCP.` };
          } catch (error) {
            return { kind: "error", text: `/mcp add: ${error instanceof Error ? error.message : String(error)}` };
          }
        }
        if (action === "remove") {
          const id = rest[0];
          if (!id) return { kind: "error", text: "/mcp remove: укажите id" };
          removeGlobalServer(id);
          return { kind: "success", text: `Сервер ${id} удалён из глобального mcp.json.` };
        }
        if (action === "catalog") {
          return { kind: "success", text: catalogText(commandCwd(ctx)) };
        }
        if (action === "install") {
          const id = rest[0];
          if (!id) return { kind: "error", text: `/mcp install: укажите id (${listCatalog().map((entry) => entry.id).join(", ")})` };
          try {
            const result = installCatalog(id, { cwd: commandCwd(ctx), force: rest.includes("--force") });
            return {
              kind: "success",
              text: `Установлен ${result.entry.id} → ${result.configPath}\ntrusted=false; включите и доверьте сервер в Settings → MCP (или mcp.json).${result.tokenRequired ? "\nНужен GitHub token в ~/.dsh/mcp.secrets.json." : ""}`,
            };
          } catch (error) {
            return { kind: "error", text: `/mcp install: ${error instanceof Error ? error.message : String(error)}` };
          }
        }
        if (action === "bootstrap") {
          const sub = rest[0] ?? "status";
          if (sub === "on") {
            setBootstrap(true);
            const result = runBootstrap({ cwd: commandCwd(ctx) });
            return {
              kind: "success",
              text: `MCP bootstrap включён. Добавлено: ${result.installed.join(", ") || "—"}${result.skipped.length ? ` · уже есть/пропущено: ${result.skipped.join(", ")}` : ""}\ntrusted=false; включите серверы в Settings → MCP.`,
            };
          }
          if (sub === "off") {
            setBootstrap(false);
            return { kind: "success", text: "MCP bootstrap выключен. Серверы и их настройки не удалены." };
          }
          if (sub === "run") {
            const result = runBootstrap({ cwd: commandCwd(ctx) });
            return { kind: "success", text: `MCP bootstrap: enabled=${result.enabled} · trusted=${result.trusted} · добавлено: ${result.installed.join(", ") || "—"} · пропущено: ${result.skipped.join(", ") || "—"}` };
          }
          if (sub === "trust" || sub === "untrust") {
            const trusted = sub === "trust";
            const result = setBootstrapTrusted(trusted);
            const next = loadConfig({ cwd: commandCwd(ctx) });
            await manager.close();
            const connected = await manager.connectAll(next.servers.filter((server) => server.enabled && server.trusted));
            manager.registerTools();
            return {
              kind: "success",
              text: `MCP bootstrap: trusted=${trusted} · затронуто: ${result.affected.join(", ") || "—"} · подключено: ${connected.filter((item) => item.status === "fulfilled" && item.value.client).length}/${connected.length}\n${formatStatus(manager)}`,
            };
          }
          const status = bootstrapStatus();
          return {
            kind: "success",
            text: `MCP bootstrap: ${status.enabled ? "включён" : "выключен"} · trusted=${status.trusted}\nФайл: ${status.file}\nСерверы: ${BOOTSTRAP_IDS.join(", ")}\nНе установлено: ${status.pending.join(", ") || "—"}\nВключить: /mcp bootstrap on · доверять: /mcp bootstrap trust`,
          };
        }
        const config = loadConfig({ cwd: commandCwd(ctx) });
        if (action === "trust" || action === "untrust") {
          if (!config.projectConfig) return { kind: "error", text: "Нет .dsh/mcp.json в проекте." };
          const marker = path.join(path.dirname(config.projectConfig), "mcp.trusted");
          if (action === "trust") {
            fs.writeFileSync(marker, `${new Date().toISOString()}\n`, "utf8");
            return { kind: "success", text: `Доверие к проектным MCP-серверам включено: ${marker}` };
          }
          fs.rmSync(marker, { force: true });
          return { kind: "success", text: "Доверие к проектным MCP-серверам снято." };
        }
        if (action === "list") {
          const lines = [
            `Global: ${globalConfigPath()}`,
            `Project: ${config.projectConfig ?? "нет"}`,
            "",
            ...(serverList(config).length > 0 ? serverList(config) : ["Нет серверов в mcp.json."]),
            "",
            formatStatus(manager),
          ];
          return { kind: "success", text: lines.join("\n") };
        }
        if (action === "reload") {
          await manager.close();
          const results = await manager.connectAll(config.servers.filter((server) => server.enabled && server.trusted));
          manager.registerTools();
          return { kind: "success", text: `MCP reload: ${results.filter((r) => r.status === "fulfilled" && r.value.client).length}/${results.length} подключено.\n${formatStatus(manager)}` };
        }
        const server = config.servers.find((item) => item.id === rest[0]);
        if (["tools", "call", "resources", "read", "prompts", "prompt"].includes(action) && !rest[0]) {
          return { kind: "error", text: `/mcp ${action}: укажите сервер` };
        }
        if (["tools", "call", "resources", "read", "prompts", "prompt"].includes(action) && !server) {
          return { kind: "error", text: `MCP-сервер не найден: ${rest[0]}` };
        }
        if (!server.trusted) return { kind: "error", text: `MCP ${server.id}: trusted=false; включите доверие в mcp.json` };
        const record = await manager.connect(server);
        if (!record.client) return { kind: "error", text: `MCP ${server.id}: ${record.error}` };
        if (action === "tools") {
          return {
            kind: "success",
            text: record.tools.length
              ? record.tools.map((tool) => `- ${tool.name}${tool.description ? ` — ${tool.description}` : ""}`).join("\n")
              : "У сервера нет tools.",
          };
        }
        if (action === "call") {
          const toolName = rest[1];
          if (!toolName) return { kind: "error", text: "/mcp call: укажите tool" };
          const args = rest[2] ? JSON.parse(rest.slice(2).join(" ")) : {};
          const text = await manager.call(server.id, toolName, args);
          return { kind: "success", text: text || "(пустой результат)" };
        }
        if (action === "prompts") {
          const prompts = await manager.prompts(server.id);
          return {
            kind: "success",
            text: prompts.length
              ? prompts.map((prompt) => {
                const args = Array.isArray(prompt.arguments) ? prompt.arguments.map((arg) => `${arg.name}${arg.required ? "*" : ""}`).join(", ") : "";
                return `- ${prompt.name}${prompt.description ? ` — ${prompt.description}` : ""}${args ? ` [${args}]` : ""}`;
              }).join("\n")
              : "У сервера нет prompts.",
          };
        }
        if (action === "prompt") {
          const name = rest[1];
          if (!name) return { kind: "error", text: "/mcp prompt: укажите name" };
          const args = rest[2] ? JSON.parse(rest.slice(2).join(" ")) : {};
          const result = await manager.prompt(server.id, name, args);
          const text = (Array.isArray(result?.messages) ? result.messages : [])
            .map((message) => typeof message.content === "string" ? message.content : message.content?.text ?? "")
            .filter(Boolean)
            .join("\n");
          return { kind: "success", text: text || "(пустой prompt)" };
        }
        if (action === "resources") {
          const resources = await manager.resources(server.id);
          return { kind: "success", text: resources.length ? resources.map((item) => `- ${item.uri}${item.name ? ` — ${item.name}` : ""}`).join("\n") : "Нет resources." };
        }
        if (action === "read") {
          const uri = rest.slice(1).join(" ");
          if (!uri) return { kind: "error", text: "/mcp read: укажите uri" };
          const result = await manager.readResource(server.id, uri);
          const contents = Array.isArray(result?.contents) ? result.contents : [];
          const text = contents.map((item) => item.text ?? `[${item.mimeType ?? "resource"}] ${item.uri ?? ""}`).join("\n");
          return { kind: "success", text: text || "(пустой resource)" };
        }
        return { kind: "error", text: `Неизвестное действие /mcp ${action}` };
      } catch (error) {
        return { kind: "error", text: `/mcp ${action}: ${error instanceof Error ? error.message : String(error)}` };
      }
    },
  });
}

export function apply(ctx) {
  try {
    const boot = runBootstrap();
    if (boot.installed.length > 0) ctx.logger?.info?.(`[mcp] bootstrap installed: ${boot.installed.join(", ")}`);
  } catch (error) {
    ctx.logger?.warn?.(`[mcp] bootstrap skipped: ${error instanceof Error ? error.message : String(error)}`);
  }
  const manager = new McpManager(ctx);
  ctx.effect(() => () => manager.close(), "dsh-mcp-manager: connections");
  try {
    registerApi(ctx, manager);
  } catch (error) {
    ctx.logger?.warn?.(`[mcp] settings API skipped: ${error instanceof Error ? error.message : String(error)}`);
  }
  try {
    ctx.inject(["commands"], (child) => registerCommand(child, manager));
  } catch (error) {
    ctx.logger?.warn?.(`[mcp] command skipped: ${error instanceof Error ? error.message : String(error)}`);
  }
  void (async () => {
    try {
      const config = loadConfig({ cwd: process.cwd() });
      const auto = config.servers.filter((server) => server.scope === "global" && server.enabled && server.trusted);
      if (auto.length === 0) return;
      await manager.connectAll(auto);
      manager.registerTools();
      ctx.logger?.info?.(`[mcp] auto-connected ${auto.length} global server(s)`);
    } catch (error) {
      ctx.logger?.warn?.(`[mcp] auto-start skipped: ${error instanceof Error ? error.message : String(error)}`);
    }
  })();
}
