/**
 * dsh-agent-extensions — Claude-Code-like project extensions for DSH.
 *
 * Adds four project-local surfaces:
 *   - `.dsh/hooks.json` — trusted lifecycle hooks;
 *   - `.dsh/agents/*.md` — custom subagents via the `project_agent` tool;
 *   - `.dsh/commands/*.md` — project slash commands;
 *   - safe git checkpoints + `/rewind`.
 */
import fs from "node:fs";
import path from "node:path";
import { registerProjectHooks } from "./lib/hooks.js";
import { createCheckpoint } from "./lib/checkpoints.js";
import { runProjectAgent, runProjectTeam } from "./lib/agents.js";
import { cancelRun, listRuns } from "./lib/agents.js";
import { createWorktree, mergeWorktree, removeWorktree, worktreeSummary } from "./lib/worktrees.js";
import { registerChildPolicyHook } from "./lib/policy.js";
import { registerCommands } from "./lib/commands.js";
import { registerAgentApi } from "./lib/api.js";
import { renderProjectInstructions } from "./lib/instructions.js";
import { addTask, postMessage, readBoard, updateTask } from "./lib/board.js";
import { sendTeamMessage } from "./lib/messages.js";
import { ensureGlobalScaffold, ensureProjectScaffold } from "./lib/scaffold.js";
import { findDshDir, loadAgents, projectFor } from "./lib/project.js";
import { findTeam, loadTeams } from "./lib/teams.js";
import { chooseSwarm, loadSwarmOptions } from "./lib/swarm.js";

export const inject = ["tools", "systemPrompt"];

const TOOL = "project_agent";
const WORKTREE_TOOL = "project_worktree";
const AUTO_CHECKPOINT_MS = 10 * 60_000;

function toolOutput() {
  return {
    schema: { type: "object", additionalProperties: true },
    render(_args, value) {
      const text = typeof value?.text === "string" ? value.text : JSON.stringify(value);
      return [{ type: "text", text: String(text).slice(0, 40_000) }];
    },
  };
}

function safeSlug(name) {
  return String(name ?? "agent").toLowerCase().replace(/[^a-z0-9-]+/gu, "-").replace(/^-+|-+$/gu, "").slice(0, 30) || "agent";
}

function projectFromAgent(agent) {
  const cwd = agent?.session?.header?.cwd;
  return projectFor(cwd);
}

function toolDefinition(ctx) {
  return {
    name: TOOL,
    description:
      "Run or list project-local custom agents from `.dsh/agents/*.md`. `run` starts a child agent; `background=true` returns immediately with a run id; `worktree=true|slug` runs the child in an isolated git worktree. `team` starts 2–6 read-only agents on the same task in parallel (analysis, not messaging). `status` lists runs, `cancel` stops one. Use for repeated specialised work (reviewer, researcher, SEO, migration).",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        action: { type: "string", enum: ["list", "run", "team", "auto", "status", "cancel"], description: "list agents, run one, start a team, auto-decide whether a swarm is warranted, list runs, or cancel" },
        name: { type: "string", description: "Agent name from `.dsh/agents/<name>.md`" },
        names: { type: "array", items: { type: "string" }, maxItems: 6, description: "For team: 2–6 read-only agent names" },
        lead: { type: "string", description: "Optional read-only coordinator agent; receives member run ids and can message them" },
        preset: { type: "string", description: "Team preset from `.dsh/teams/<name>.json` (members + lead)" },
        task: { type: "string", description: "Task/prompt for the child agent (required for run)" },
        model: { type: "string", description: "Optional model override for run (for example deepseek-v4-pro or deepseek-flash)" },
        effort: { type: "string", enum: ["off", "low", "high", "max"], description: "Optional reasoning effort override for run" },
        background: { type: "boolean", description: "Return immediately with a durable run id instead of waiting for the child" },
        worktree: { type: "string", description: "Run in a git worktree: `auto` picks a name, or pass a lowercase slug" },
        worktrees: { type: "boolean", description: "For team: give every writer its own worktree/branch (required for non-read-only agents)" },
        id: { type: "string", description: "Run id for status/cancel" },
      },
      required: ["action"],
    },
    output: toolOutput(),
    async execute(input, exec) {
      const project = projectFromAgent(exec?.agent);
      const agents = loadAgents(project.root, project.dsh ?? path.join(project.root, ".dsh"));
      if (input?.action === "list") {
        const text = agents.length
          ? agents.map((agent) => `- ${agent.name}${agent.model ? ` · ${agent.model}` : ""}${agent.effort ? `/${agent.effort}` : ""}${agent.description ? ` — ${agent.description}` : ""}`).join("\n")
          : "Нет проектных агентов. Создайте `.dsh/agents/<name>.md`.";
        return { ok: true, text: `project_agent list:\n${text}` };
      }
      if (input?.action === "status") {
        const runs = listRuns(project.root);
        const text = runs.length
          ? runs.map((run) => `- ${run.id} · ${run.name} · ${run.status}${run.worktree ? ` · ${run.worktree.branch}` : ""}${run.error ? ` — ${run.error}` : ""}`).join("\n")
          : "Фоновых запусков нет.";
        return { ok: true, text: `project_agent status:\n${text}` };
      }
      if (input?.action === "cancel") {
        const id = String(input?.id ?? "").trim();
        if (!id) return { ok: false, text: "project_agent cancel: id is required" };
        try {
          const result = await cancelRun(ctx, exec, id);
          return { ok: true, text: `project_agent cancel: ${id} (${result.live ? "live" : "already finished"})` };
        } catch (error) {
          return { ok: false, text: `project_agent cancel ${id}: ${error instanceof Error ? error.message : String(error)}` };
        }
      }
      if (input?.action !== "run" && input?.action !== "team" && input?.action !== "auto") return { ok: false, text: "project_agent: action must be list, run, team, auto, status or cancel" };
      let task = String(input?.task ?? "").trim();
      if (!task) return { ok: false, text: `project_agent: task is required for ${input.action}` };
      if (input.action === "auto") {
        const decision = chooseSwarm(task, loadTeams(project.root, project.dsh ?? path.join(project.root, ".dsh")), agents, loadSwarmOptions(project.root));
        if (!decision.swarm) return { ok: true, swarm: false, score: decision.score, text: `project_agent auto: swarm not needed (${decision.reason})` };
        const members = decision.members.filter((name) => name !== decision.lead);
        if (members.length < 2) return { ok: true, swarm: false, score: decision.score, text: "project_agent auto: not enough members after removing the lead" };
        task = decision.research ? `${task}\n\nResearch requirement: use web_search/web_fetch, prefer official docs, and cite at least two sources with dates before conclusions.` : task;
        input = { ...input, action: "team", names: members, lead: decision.lead, preset: "" };
      }
      if (input.action === "team") {
        const preset = input?.preset ? findTeam(project.root, project.dsh ?? path.join(project.root, ".dsh"), input.preset) : null;
        if (input?.preset && !preset) return { ok: false, text: `project_agent team: unknown preset "${input.preset}"` };
        const names = preset ? preset.members : (Array.isArray(input?.names) ? [...new Set(input.names.map((item) => String(item).trim()).filter(Boolean))] : []);
        if (names.length < 2 || names.length > 6) return { ok: false, text: "project_agent team: names must contain 2–6 unique agents" };
        const definitions = [];
        for (const name of names) {
          const definition = agents.find((agent) => agent.name === name);
          if (!definition) return { ok: false, text: `project_agent team: unknown agent "${name}"` };
          if (definition.permission !== "read-only" && input?.worktrees !== true) {
            return { ok: false, text: `project_agent team: "${name}" is not read-only; pass worktrees=true to isolate writers` };
          }
          definitions.push(definition);
        }
        const leadName = String(preset?.lead || input?.lead || "").trim();
        let leadDefinition = null;
        if (leadName) {
          if (names.includes(leadName)) return { ok: false, text: "project_agent team: lead cannot also be a member" };
          leadDefinition = agents.find((agent) => agent.name === leadName);
          if (!leadDefinition) return { ok: false, text: `project_agent team: unknown lead "${leadName}"` };
          if (leadDefinition.permission !== "read-only") return { ok: false, text: "project_agent team: lead must be read-only" };
        }
        const teamId = `team-${Date.now().toString(36)}`;
        const startLead = async (results) => {
          if (!leadDefinition) return null;
          const members = results.filter((result) => result.id).map((result) => `${result.name}=${result.id}`).join(", ");
          const result = await runProjectAgent(ctx, exec, leadDefinition, task, {
            background: true,
            teamId,
            leadContext: members || "none",
          });
          return { name: leadName, id: result.id, error: result.error ?? "", ok: !result.error };
        };
        if (input?.worktrees === true) {
          postMessage(project.root, { teamId, from: "lead", text: `Task: ${task}` });
          const results = [];
          for (const definition of definitions) {
            let worktree = null;
            try {
              worktree = createWorktree({ cwd: project.root, slug: `${safeSlug(definition.name)}-${Date.now().toString(36).slice(-5)}` });
              const result = await runProjectAgent(ctx, exec, definition, task, { background: true, worktree, cwd: worktree.path, teamId });
              results.push({ name: definition.name, ok: !result.error, id: result.id, error: result.error ?? "", worktree, teamId });
            } catch (error) {
              results.push({ name: definition.name, ok: false, id: null, error: error instanceof Error ? error.message : String(error), worktree, teamId });
            }
          }
          const lead = await startLead(results);
          const text = results.map((result) => `${result.ok ? "✓" : "✗"} ${result.name}${result.id ? ` · ${result.id}` : ""}${result.worktree ? ` · ${result.worktree.branch}` : ""}${result.error ? ` — ${result.error}` : ""}`).join("\n");
          return { ok: results.every((result) => result.ok), text: `project_agent team (isolated worktrees, board ${teamId}${lead ? `, lead ${lead.id}` : ""}):\n${text}`, runs: results, teamId, lead };
        }
        postMessage(project.root, { teamId, from: "lead", text: `Task: ${task}` });
        const results = await runProjectTeam(ctx, exec, definitions, task, { teamId });
        const lead = await startLead(results);
        const text = results.map((result) => `${result.ok ? "✓" : "✗"} ${result.name}${result.id ? ` · ${result.id}` : ""}${result.error ? ` — ${result.error}` : ""}`).join("\n");
        return { ok: results.every((result) => result.ok), text: `project_agent team (board ${teamId}${lead ? `, lead ${lead.id}` : ""}):\n${text}`, runs: results, teamId, lead };
      }
      const name = String(input?.name ?? "").trim();
      if (!name) return { ok: false, text: "project_agent: name is required for run" };
      const definition = agents.find((agent) => agent.name === name);
      if (!definition) return { ok: false, text: `project_agent: unknown agent "${name}"` };
      let worktree = null;
      try {
        const requested = input?.worktree ?? (definition.isolation === "worktree" ? "auto" : false);
        if (requested) {
          const auto = requested === true || String(requested).toLowerCase() === "auto";
          const slug = auto ? `${safeSlug(name)}-${Date.now().toString(36).slice(-4)}` : String(requested);
          worktree = createWorktree({ cwd: project.root, slug });
        }
        const result = await runProjectAgent(ctx, exec, definition, task, {
          background: input?.background === true,
          worktree,
          cwd: worktree?.path,
          route: { model: input?.model, effort: input?.effort },
        });
        if (result.background) {
          if (result.error) return { ok: false, text: result.text, background: true, id: result.id };
          return { ok: true, text: result.text, background: true, id: result.id, worktree };
        }
        const suffix = worktree ? `\nworktree: ${worktree.branch} → ${worktree.path}` : "";
        return { ok: true, text: `project_agent ${name} (${result.stopReason}) · ${result.route?.model ?? "default"}/${result.route?.reasoningEffort ?? "default"}:\n${result.text}${suffix}`, worktree, route: result.route };
      } catch (error) {
        const suffix = worktree ? ` (worktree ${worktree.branch} сохранён для разбора)` : "";
        return { ok: false, text: `project_agent ${name}: ${error instanceof Error ? error.message : String(error)}${suffix}` };
      }
    },
  };
}

function worktreeToolDefinition() {
  return {
    name: WORKTREE_TOOL,
    description:
      "Manage isolated git worktrees for project agents. `list` shows branches, paths, dirty state; `create` adds `.dsh/worktrees/<slug>` on branch `dsh/<slug>`; `merge` merges a clean managed branch into the main worktree and aborts on conflict; `remove` refuses a dirty worktree unless force=true. The branch is kept after removal.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        action: { type: "string", enum: ["list", "create", "merge", "remove"], description: "list, create, merge or remove a worktree" },
        slug: { type: "string", description: "Worktree id: lowercase letters, digits, hyphen" },
        base: { type: "string", description: "Base ref for create; default HEAD" },
        force: { type: "boolean", description: "Remove a dirty/locked worktree (data loss risk)" },
      },
      required: ["action"],
    },
    output: toolOutput(),
    async execute(input, exec) {
      const project = projectFromAgent(exec?.agent);
      try {
        if (input?.action === "list") {
          const summary = worktreeSummary({ cwd: project.root });
          const lines = summary.worktrees.map((item) => `- ${item.id} · ${item.branch ?? "detached"} · ${item.path}${item.dirty ? " · dirty" : ""}${item.locked ? " · locked" : ""}`);
          return { ok: true, text: `project_worktree list (${summary.repo}):\n${lines.length ? lines.join("\n") : "Рабочих worktree нет."}` };
        }
        if (input?.action === "create") {
          const slug = String(input?.slug ?? "").trim();
          if (!slug) return { ok: false, text: "project_worktree create: slug is required" };
          const created = createWorktree({ cwd: project.root, slug, base: input?.base });
          return { ok: true, text: `project_worktree create: ${created.branch} → ${created.path}`, worktree: created };
        }
        if (input?.action === "merge") {
          const slug = String(input?.slug ?? "").trim();
          if (!slug) return { ok: false, text: "project_worktree merge: slug is required" };
          const merged = mergeWorktree({ cwd: project.root, id: slug });
          return { ok: true, text: `project_worktree merge: ${merged.branch} → ${merged.commit.slice(0, 12)}`, worktree: merged };
        }
        if (input?.action === "remove") {
          const slug = String(input?.slug ?? "").trim();
          if (!slug) return { ok: false, text: "project_worktree remove: slug is required" };
          const removed = removeWorktree({ cwd: project.root, id: slug, force: input?.force === true });
          return { ok: true, text: `project_worktree remove: ${slug} (branch ${removed.branchKept ?? "kept"})`, worktree: removed };
        }
        return { ok: false, text: "project_worktree: action must be list, create or remove" };
      } catch (error) {
        return { ok: false, text: `project_worktree ${input?.action}: ${error instanceof Error ? error.message : String(error)}` };
      }
    },
  };
}

function boardToolDefinition() {
  return {
    name: "team_board",
    description:
      "Shared task board and message log for project-agent teams, stored in `.dsh/agents/board.json` (0600, redacted, bounded). Use `post/read` to exchange findings asynchronously (the durable sibling channel), and `add-task/claim-task/done-task` for work items.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        action: { type: "string", enum: ["post", "read", "add-task", "claim-task", "done-task"], description: "board operation" },
        teamId: { type: "string", description: "team identifier shared by the swarm" },
        text: { type: "string", description: "message text for post" },
        to: { type: "string", description: "optional recipient label" },
        title: { type: "string", description: "task title for add-task" },
        id: { type: "string", description: "task id for claim-task/done-task" },
        dependsOn: { type: "array", items: { type: "string" }, description: "task ids that must be done first" },
        acceptance: { type: "string", description: "acceptance criteria for add-task; enables evidence gate" },
        evidence: { type: "string", description: "evidence for done-task (file:line, command/result or URL/date)" },
      },
      required: ["action"],
    },
    output: toolOutput(),
    async execute(input, exec) {
      const cwd = exec?.agent?.session?.header?.cwd;
      const teamId = String(input?.teamId ?? "");
      const from = String(exec?.agent?.session?.id ?? "");
      try {
        if (input?.action === "post") {
          const result = postMessage(cwd, { teamId, from, to: input?.to, text: input?.text });
          return { ok: true, text: `team_board post: ${result.message.id}` };
        }
        if (input?.action === "read") {
          const board = readBoard(cwd, { teamId });
          const messages = board.messages.slice(-20).map((message) => `- ${message.from}${message.to ? ` → ${message.to}` : ""}: ${message.text}`);
          const tasks = board.tasks.map((task) => `- [${task.status}${task.ready ? "" : " · blocked"}] ${task.id} ${task.title}${task.owner ? ` (${task.owner})` : ""}${task.blockedBy?.length ? ` ← ${task.blockedBy.join(", ")}` : ""}`);
          return { ok: true, text: `team_board ${teamId || "all"}:\n${messages.join("\n") || "messages: none"}\n${tasks.join("\n") || "tasks: none"}`, messages: board.messages, tasks: board.tasks };
        }
        if (input?.action === "add-task") {
          const result = addTask(cwd, { teamId, title: input?.title, owner: from, dependsOn: input?.dependsOn, priority: input?.priority, acceptance: input?.acceptance });
          return { ok: true, text: `team_board task: ${result.task.id} · ${result.task.title}${result.task.requiresEvidence ? " · evidence required" : ""}`, task: result.task };
        }
        if (input?.action === "claim-task" || input?.action === "done-task") {
          const result = updateTask(cwd, { id: input?.id, status: input.action === "claim-task" ? "claimed" : "done", owner: from, evidence: input?.evidence });
          return { ok: true, text: `team_board task: ${result.task.id} · ${result.task.status}`, task: result.task };
        }
        return { ok: false, text: "team_board: unsupported action" };
      } catch (error) {
        return { ok: false, text: `team_board ${input?.action}: ${error instanceof Error ? error.message : String(error)}` };
      }
    },
  };
}

export function teamMessageToolDefinition(ctx) {
  return {
    name: "team_message",
    description:
      "Send a live text message inside a project team. The lead may target any run id; a member may use to=\"parent\" to message the lead. Sibling messaging is not supported by DSH — post to team_board for siblings. Every message is also copied to the board.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        action: { type: "string", enum: ["send"], description: "send a message" },
        to: { type: "string", description: "Run id, child session id, or `parent`/`lead`" },
        text: { type: "string", description: "Message text" },
        teamId: { type: "string", description: "Team id for the board copy" },
      },
      required: ["action", "to", "text"],
    },
    output: toolOutput(),
    async execute(input, exec) {
      try {
        const result = await sendTeamMessage(ctx, exec, { to: input?.to, text: input?.text, teamId: input?.teamId });
        const where = result.via === "board" ? "board" : result.targetId;
        const note = result.via === "board" ? ` · live unavailable: ${result.note}` : "";
        return { ok: true, text: `team_message → ${where}${note}`, targetId: result.targetId, via: result.via };
      } catch (error) {
        return { ok: false, text: `team_message: ${error instanceof Error ? error.message : String(error)}` };
      }
    },
  };
}

export function apply(ctx) {
  try {
    const scaffold = ensureGlobalScaffold();
    if (scaffold.created.length > 0) ctx.logger?.info?.(`[agent-extensions] scaffolded global: ${scaffold.created.join(", ")}`);
  } catch (error) {
    ctx.logger?.warn?.(`[agent-extensions] global scaffold skipped: ${error instanceof Error ? error.message : String(error)}`);
  }
  const hooks = registerProjectHooks(ctx);
  ctx.effect(() => () => hooks.dispose(), "agent-extensions: project hooks");
  const childPolicy = registerChildPolicyHook(ctx);
  ctx.effect(() => () => childPolicy.dispose(), "agent-extensions: child policy");

  try {
    ctx.effect(
      () =>
        ctx.on("agent/created", (payload) => {
          try {
            const cwd = payload?.agent?.session?.header?.cwd;
            const result = ensureProjectScaffold(cwd);
            if (!result.skipped && result.created.length > 0) {
              ctx.logger?.info?.(`[agent-extensions] scaffolded project ${cwd}: ${result.created.length} paths`);
            }
          } catch (error) {
            ctx.logger?.warn?.(`[agent-extensions] project scaffold skipped: ${error instanceof Error ? error.message : String(error)}`);
          }
        }),
      "agent-extensions: project scaffold",
    );
  } catch (error) {
    ctx.logger?.warn?.(`[agent-extensions] project scaffold hook skipped: ${error instanceof Error ? error.message : String(error)}`);
  }

  try {
    ctx.effect(() => ctx.tools.register(toolDefinition(ctx)), "agent-extensions: project_agent tool");
    ctx.effect(() => ctx.tools.register(worktreeToolDefinition()), "agent-extensions: project_worktree tool");
    ctx.effect(() => ctx.tools.register(boardToolDefinition()), "agent-extensions: team_board tool");
    ctx.effect(() => ctx.tools.register(teamMessageToolDefinition(ctx)), "agent-extensions: team_message tool");
  } catch (error) {
    ctx.logger?.warn?.(`[agent-extensions] tool registration failed: ${error instanceof Error ? error.message : String(error)}`);
  }

  try {
    ctx.systemPrompt.context({
      name: "dsh-agent-extensions: project agents",
      order: 134,
      interpolate: false,
      required: false,
      text: (assemblyContext) => {
        try {
          const session = assemblyContext?.agent?.session;
          if (!session) return "";
          const project = projectFromAgent(assemblyContext.agent);
          const agents = loadAgents(project.root, project.dsh ?? path.join(project.root, ".dsh"));
          if (agents.length === 0) return "";
          const lines = agents.slice(0, 20).map((agent) => `- ${agent.name}: ${agent.description || "project agent"}${agent.model ? ` (${agent.model})` : ""}`);
          return `<project-agents>\n${lines.join("\n")}\nЗапускай через tool project_agent action=run name=<name> task=<...>.\n</project-agents>`;
        } catch {
          return "";
        }
      },
    });
  } catch (error) {
    ctx.logger?.warn?.(`[agent-extensions] system prompt registration failed: ${error instanceof Error ? error.message : String(error)}`);
  }

  try {
    ctx.systemPrompt.context({
      name: "dsh-agent-extensions: research and swarm policy",
      order: 136,
      interpolate: false,
      required: false,
      text: () => "<research-policy>For external facts, versions, prices, standards, best practices, or UI references: call web_search and open at least two sources; cite URLs and dates before recommending. For broad, multi-area, security, architecture, audit or research tasks: call project_agent action=auto first; it decides whether to start a read-only swarm.</research-policy>",
    });
  } catch (error) {
    ctx.logger?.warn?.(`[agent-extensions] research policy skipped: ${error instanceof Error ? error.message : String(error)}`);
  }

  try {
    ctx.systemPrompt.context({
      name: "dsh-agent-extensions: project instructions",
      order: 135,
      interpolate: false,
      required: false,
      text: (assemblyContext) => {
        try {
          const cwd = assemblyContext?.agent?.session?.header?.cwd;
          if (cwd) ensureProjectScaffold(cwd);
          return renderProjectInstructions(cwd);
        } catch {
          return "";
        }
      },
    });
  } catch (error) {
    ctx.logger?.warn?.(`[agent-extensions] instruction prompt skipped: ${error instanceof Error ? error.message : String(error)}`);
  }

  try {
    ctx.inject(["commands"], (child) => registerCommands(child));
  } catch (error) {
    ctx.logger?.warn?.(`[agent-extensions] commands registration failed: ${error instanceof Error ? error.message : String(error)}`);
  }

  try {
    ctx.inject(["connection"], (child) => registerAgentApi(child));
  } catch (error) {
    ctx.logger?.warn?.(`[agent-extensions] agents api skipped: ${error instanceof Error ? error.message : String(error)}`);
  }

  /* Auto-checkpoint before the first write in a session (at most once per 10 min). */
  const lastAuto = new Map();
  try {
    ctx.effect(
      () =>
        ctx.on("fs/write-intent", async (target, actor, next) => {
          const file = target?.displayPath ?? target?.path ?? "";
          const sessionId = String(actor?.id ?? ctx.get("agents")?.currentInitiator?.()?.id ?? "");
          if (!sessionId || !/\.(?:js|mjs|cjs|ts|tsx|jsx|css|scss|html|vue|svelte|astro|md|json|yml|yaml)$/iu.test(file)) return next();
          if (/(?:^|[\\/])(?:node_modules|\.git|\.dsh|dist|build|coverage)(?:[\\/]|$)/iu.test(file)) return next();
          const now = Date.now();
          if (now - (lastAuto.get(sessionId) ?? 0) < AUTO_CHECKPOINT_MS) return next();
          lastAuto.set(sessionId, now);
          try {
            const project = findDshDir(path.dirname(file));
            const meta = createCheckpoint({ cwd: project.root, label: "auto before write" });
            ctx.logger?.debug?.(`[agent-extensions] auto checkpoint ${meta.id}`);
          } catch (error) {
            ctx.logger?.debug?.(`[agent-extensions] auto checkpoint skipped: ${error instanceof Error ? error.message : String(error)}`);
          }
          return next();
        }),
      "agent-extensions: auto checkpoint",
    );
  } catch (error) {
    ctx.logger?.warn?.(`[agent-extensions] auto checkpoint hook skipped: ${error instanceof Error ? error.message : String(error)}`);
  }

  ctx.logger?.info?.("[agent-extensions] ready");
}
