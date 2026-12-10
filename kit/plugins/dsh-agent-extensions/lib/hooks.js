/**
 * User-defined project hooks.
 *
 * `.dsh/hooks.json` is opt-in: commands run only when `.dsh/hooks.trusted`
 * exists. Events mirror the useful subset of Claude Code hooks:
 * PreToolUse, PostToolUse, Stop, FileChanged, SessionStart, SessionEnd.
 */
import { spawn } from "node:child_process";
import path from "node:path";
import { findDshDir, loadHooks } from "./project.js";

const MAX_OUTPUT = 12_000;
const DEFAULT_TIMEOUT = 30_000;
const MAX_TIMEOUT = 120_000;

function sessionCwd(agent) {
  const cwd = agent?.session?.header?.cwd;
  return typeof cwd === "string" && cwd.length > 0 ? cwd : "";
}

function hookProject(cwd, fallbackFile) {
  const start = cwd || (typeof fallbackFile === "string" ? path.dirname(fallbackFile) : process.cwd());
  return findDshDir(start);
}

function matcherMatches(matcher, value) {
  if (typeof matcher !== "string" || matcher.trim().length === 0) return true;
  try {
    return new RegExp(matcher, "iu").test(String(value ?? ""));
  } catch {
    return false;
  }
}

function runCommand(hook, payload, cwd, sessionId) {
  return new Promise((resolve) => {
    const timeout = Math.max(1_000, Math.min(MAX_TIMEOUT, Number(hook.timeoutMs) || DEFAULT_TIMEOUT));
    let stdout = "";
    let stderr = "";
    let settled = false;
    let child;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };
    const timer = setTimeout(() => {
      try { child?.kill(); } catch { /* best effort */ }
      finish({ code: 124, stdout, stderr: `${stderr}\nhook timed out after ${timeout}ms`.trim(), timedOut: true });
    }, timeout);
    try {
      child = spawn(String(hook.command), {
        cwd,
        shell: true,
        windowsHide: true,
        env: {
          ...process.env,
          DSH_HOOK_EVENT: String(hook.event ?? ""),
          DSH_PROJECT_DIR: cwd,
          DSH_SESSION_ID: sessionId,
        },
      });
    } catch (error) {
      finish({ code: 1, stdout: "", stderr: String(error) });
      return;
    }
    child.stdout?.on("data", (chunk) => {
      if (stdout.length < MAX_OUTPUT) stdout += chunk.toString("utf8");
    });
    child.stderr?.on("data", (chunk) => {
      if (stderr.length < MAX_OUTPUT) stderr += chunk.toString("utf8");
    });
    child.on("error", (error) => finish({ code: 1, stdout, stderr: String(error) }));
    child.on("close", (code) => finish({ code: Number(code) || 0, stdout, stderr }));
    try {
      child.stdin?.end(JSON.stringify(payload));
    } catch {
      /* no stdin */
    }
  });
}

export function registerProjectHooks(ctx) {
  const disposers = [];
  const logger = ctx.logger;

  async function runEvent(event, agent, payload, matchValue) {
    const project = hookProject(sessionCwd(agent), payload?.file ?? payload?.path);
    const loaded = loadHooks(project.root, project.dsh);
    if (!loaded.trusted) return { blocked: false, results: [], untrusted: true };
    const hooks = Array.isArray(loaded.hooks?.[event]) ? loaded.hooks[event] : [];
    if (hooks.length === 0) return { blocked: false, results: [] };
    const results = [];
    for (const hook of hooks) {
      if (!hook || typeof hook.command !== "string" || hook.command.trim().length === 0) continue;
      if (!matcherMatches(hook.matcher, matchValue)) continue;
      const result = await runCommand(hook, { event, ...payload }, project.root, String(agent?.id ?? ""));
      results.push({ ...result, command: hook.command });
      const code = result.code;
      if (code !== 0) {
        logger?.warn?.(`[agent-extensions] ${event} hook exited ${code}: ${(result.stderr || result.stdout).slice(0, 300)}`);
      }
      if (code === 2) return { blocked: true, results, reason: (result.stderr || result.stdout || `${event} hook blocked`).trim() };
    }
    return { blocked: false, results };
  }

  const on = (event, handler) => {
    try {
      const dispose = ctx.on(event, handler);
      if (typeof dispose === "function") disposers.push(dispose);
    } catch (error) {
      logger?.warn?.(`[agent-extensions] ${event} hook skipped: ${error instanceof Error ? error.message : String(error)}`);
    }
  };

  on("tools/pre-execute", async (exec, next) => {
    const result = await runEvent("PreToolUse", exec?.agent, {
      tool: exec?.name,
      arguments: exec?.arguments ?? {},
    }, exec?.name);
    if (result.blocked) return { kind: "deny", reason: `project hook: ${result.reason}` };
    return typeof next === "function" ? next() : { kind: "allow" };
  });

  on("tools/result", async (exec, result) => {
    await runEvent("PostToolUse", exec?.agent, {
      tool: exec?.name,
      arguments: exec?.arguments ?? {},
      ok: result?.isError !== true,
    }, exec?.name);
  });

  on("fs/write-intent", async (target, actor, next) => {
    const file = target?.displayPath ?? target?.path ?? "";
    const result = await runEvent("FileChanged", actor, { file, operation: "write" }, file);
    if (result.blocked) throw new Error(`project hook: ${result.reason}`);
    return typeof next === "function" ? next() : undefined;
  });

  on("fs/edit-intent", async (target, actor, next) => {
    const file = target?.displayPath ?? target?.path ?? "";
    const result = await runEvent("FileChanged", actor, { file, operation: "edit" }, file);
    if (result.blocked) throw new Error(`project hook: ${result.reason}`);
    return typeof next === "function" ? next() : undefined;
  });

  on("agent/turn-stopping", async (payload) => {
    const agent = payload?.agent;
    const result = await runEvent("Stop", agent, { turn: payload?.turn ?? 0 }, "");
    if (result.blocked) {
      try {
        agent?.steer?.({
          id: `hook-${Date.now()}-${Math.random().toString(16).slice(2)}`,
          role: "user",
          content: [{ type: "text", text: `<project-hook-stop>\n${result.reason}\n</project-hook-stop>` }],
          source: { kind: "user" },
        });
      } catch (error) {
        logger?.warn?.(`[agent-extensions] stop steer failed: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  });

  on("agent/created", async (payload) => {
    await runEvent("SessionStart", payload?.agent, { session: String(payload?.agent?.id ?? "") }, "");
  });
  on("agent/disposed", async (payload) => {
    await runEvent("SessionEnd", payload?.agent, { session: String(payload?.agent?.id ?? "") }, "");
  });

  return {
    dispose() {
      for (const dispose of disposers) {
        try { dispose(); } catch { /* best effort */ }
      }
    },
  };
}

export { runCommand, matcherMatches };
