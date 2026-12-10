/**
 * dsh-integrations: marketplace, IDE bridge, sandbox audit.
 *
 * Honest scope: the marketplace installs checksummed skills (local or HTTPS
 * archive); the bridge is a localhost protocol endpoint; sandbox_run is Windows
 * Job Object process containment, not filesystem/network isolation.
 */
import { inspectCatalog, installFromCatalog } from "./lib/catalog.js";
import { IdeBridge } from "./lib/bridge.js";
import { registerIntegrationApi } from "./lib/api.js";
import { runJobSandbox } from "./lib/job-sandbox.js";
import path from "node:path";

export const inject = ["tools", "connection"];

function projectFrom(agent) {
  return agent?.session?.header?.cwd ?? process.cwd();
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

function toolDefinition(ctx, bridge) {
  return {
    name: "integration_status",
    description:
      "Reports the marketplace catalog, IDE bridge status, and sandbox capabilities. Marketplace supports local and HTTPS checksummed archives; sandbox_run enforces Job Object memory/process/time limits, not filesystem or network isolation.",
    parameters: { type: "object", additionalProperties: false, properties: {} },
    output: toolOutput(),
    async execute(_input, exec) {
      const root = projectFrom(exec?.agent);
      const status = bridge.status();
      return {
        ok: true,
        text: `integrations:\n- marketplace: ${inspectCatalog(root).length} entries\n- ide bridge: ${status.running ? status.url : "stopped"}\n- sandbox: Windows Job Objects (process/memory/time), no FS/network isolation`,
        marketplace: inspectCatalog(root),
        bridge: { running: status.running, url: status.url },
        sandbox: { enforcement: false, jobObjects: process.platform === "win32", optInTool: "sandbox_run", note: "Job Objects limit memory/processes/time; filesystem and network are not isolated" },
      };
    },
  };
}

function sandboxTool() {
  return {
    name: "sandbox_run",
    description:
      "Runs a command inside a Windows Job Object with memory, process and timeout limits (kill-on-close). This is process containment only, not filesystem or network sandboxing. cwd must be inside the project.",
    parameters: {
      type: "object",
      additionalProperties: false,
      required: ["command"],
      properties: {
        command: { type: "string" },
        args: { type: "array", items: { type: "string" } },
        cwd: { type: "string" },
        timeoutMs: { type: "number" },
        memoryMb: { type: "number" },
        processLimit: { type: "number" },
      },
    },
    output: toolOutput(),
    async execute(input, exec) {
      const root = projectFrom(exec?.agent);
      const cwd = path.resolve(input?.cwd || root);
      if (cwd !== path.resolve(root) && !cwd.startsWith(`${path.resolve(root)}${path.sep}`)) throw new Error("sandbox: cwd must be inside the project");
      return runJobSandbox({ ...input, cwd });
    },
  };
}

export function apply(ctx) {
  const bridge = new IdeBridge();
  ctx.effect(() => () => { void bridge.stop(); }, "integrations: cleanup");
  try {
    ctx.effect(() => ctx.tools.register(toolDefinition(ctx, bridge)), "integrations: status tool");
    ctx.effect(() => ctx.tools.register(sandboxTool()), "integrations: sandbox tool");
  } catch (error) {
    ctx.logger?.warn?.(`[integrations] tool registration failed: ${error instanceof Error ? error.message : String(error)}`);
  }
  try {
    registerIntegrationApi(ctx, bridge);
  } catch (error) {
    ctx.logger?.warn?.(`[integrations] api registration failed: ${error instanceof Error ? error.message : String(error)}`);
  }
}
