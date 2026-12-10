/**
 * Local, pinned MCP marketplace.
 *
 * A catalog entry is a reviewed stdio server, not an arbitrary command. Install
 * writes it to the global config with `trusted:false`; starting it remains an
 * explicit user decision in Settings → MCP.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { globalConfigPath, readGlobalConfig, upsertGlobalServer } from "./config.js";

export const CATALOG_SCHEMA = 1;

/**
 * How to start `npx` on this platform.
 *
 * Windows ships npx as `npx.cmd`, which Node cannot execute without a shell; the standard way to
 * run it from a stdio MCP server entry is `cmd.exe /d /s /c npx …`. On POSIX npx is a real
 * executable. Hard-coding `cmd /c npx` used to make every catalog entry fail with `spawn cmd ENOENT`
 * on Linux and macOS.
 */
export function npxInvocation(args) {
  if (process.platform === "win32") {
    return { command: process.env.ComSpec || "cmd.exe", args: ["/d", "/s", "/c", "npx", ...args] };
  }
  return { command: "npx", args };
}

export const CATALOG = [
  {
    id: "filesystem",
    title: "Filesystem",
    description: "Secure file operations for one workspace directory.",
    package: "@modelcontextprotocol/server-filesystem@2.3.0",
    ...npxInvocation(["-y", "@modelcontextprotocol/server-filesystem@2.3.0", "{cwd}"]),
    env: {},
    docs: "https://github.com/modelcontextprotocol/servers/tree/main/src/filesystem",
    risk: "read/write in the selected workspace",
    needsToken: false,
  },
  {
    id: "memory",
    title: "Memory",
    description: "Knowledge graph stored locally at ~/.dsh/mcp-memory.json.",
    package: "@modelcontextprotocol/server-memory@2.1.1",
    ...npxInvocation(["-y", "@modelcontextprotocol/server-memory@2.1.1"]),
    env: { MEMORY_FILE_PATH: "{home}/mcp-memory.json" },
    docs: "https://github.com/modelcontextprotocol/servers/tree/main/src/memory",
    risk: "local graph file",
    needsToken: false,
  },
  {
    id: "sequential-thinking",
    title: "Sequential Thinking",
    description: "Step-by-step reasoning scratchpad.",
    package: "@modelcontextprotocol/server-sequential-thinking@2.1.1",
    ...npxInvocation(["-y", "@modelcontextprotocol/server-sequential-thinking@2.1.1"]),
    env: {},
    docs: "https://github.com/modelcontextprotocol/servers/tree/main/src/sequentialthinking",
    risk: "no filesystem access",
    needsToken: false,
  },
  {
    id: "github",
    title: "GitHub",
    description: "GitHub API tools: repositories, issues and pull requests.",
    package: "@modelcontextprotocol/server-github@2025.4.8",
    ...npxInvocation(["-y", "@modelcontextprotocol/server-github@2025.4.8"]),
    env: {
      GITHUB_PERSONAL_ACCESS_TOKEN: "${secret:github.token}",
      GITHUB_TOKEN: "${secret:github.token}",
    },
    docs: "https://github.com/modelcontextprotocol/servers-archived/tree/main/src/github",
    risk: "uses a GitHub token; grant minimum scopes",
    needsToken: true,
  },
];

function homeDir() {
  return process.env.DSH_HOME || path.join(os.homedir(), ".dsh");
}

export function listCatalog() {
  return CATALOG.map((entry) => ({
    id: entry.id,
    title: entry.title,
    description: entry.description,
    package: entry.package,
    risk: entry.risk,
    needsToken: entry.needsToken,
    docs: entry.docs,
  }));
}

function resolve(value, cwd) {
  return String(value)
    .replaceAll("{cwd}", path.resolve(cwd))
    .replaceAll("{home}", homeDir().replaceAll("\\", "/"));
}

export function catalogText(cwd = process.cwd()) {
  return [
    `MCP marketplace (${CATALOG.length} pinned servers):`,
    ...listCatalog().map((entry) => `- ${entry.id} · ${entry.title}${entry.needsToken ? " · token" : ""} — ${entry.description}\n  ${entry.risk} · ${entry.docs}`),
    "",
    "Установить: /mcp install <id> [--force]",
    "После установки: Settings → MCP → включить/доверить (trusted=false по умолчанию).",
  ].join("\n");
}

export function installCatalog(id, { cwd = process.cwd(), force = false, trusted = false } = {}) {
  const entry = CATALOG.find((item) => item.id === String(id));
  if (!entry) throw new Error(`MCP catalog: unknown id "${id}"`);
  const current = readGlobalConfig();
  if (current.mcpServers?.[entry.id] && !force) throw new Error(`MCP ${entry.id} уже установлен; используйте --force`);
  const env = Object.fromEntries(Object.entries(entry.env).map(([key, value]) => [key, resolve(value, cwd)]));
  const server = {
    command: entry.command,
    args: entry.args.map((arg) => resolve(arg, cwd)),
    ...(Object.keys(env).length > 0 ? { env } : {}),
    trusted: trusted === true,
    enabled: true,
    timeoutMs: 30_000,
  };
  const config = upsertGlobalServer(entry.id, server);
  return {
    entry,
    configPath: globalConfigPath(),
    server: config.mcpServers[entry.id],
    tokenRequired: entry.needsToken,
    file: globalConfigPath(),
  };
}

export function catalogEntry(id) {
  return CATALOG.find((item) => item.id === String(id)) ?? null;
}
