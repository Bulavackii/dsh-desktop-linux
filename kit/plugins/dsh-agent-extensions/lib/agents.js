/**
 * Project-local custom agents: `.dsh/agents/<name>.md`.
 *
 * A child runs through the DSH subagents service with its own context. It can
 * run in the foreground (returns final text), in a git worktree, or in the
 * background with a durable run record under `.dsh/agents/runs.json`.
 */
import crypto from "node:crypto";
import { loadAgents, projectFor } from "./project.js";
import { clearChildPolicy, setChildPolicy } from "./policy.js";
import { loadRuns, runPreview, updateRun, upsertRun } from "./runs.js";
import { saveTranscript } from "./transcripts.js";
import { findingsPrompt, parseFindings, validateFindings } from "./findings.js";
import { agentOptionsFor, chooseAgentRoute } from "./routing.js";
import { acquireLock, releaseLock } from "./locks.js";

const MODEL_ERROR = /(?:model|provider).*(?:not found|unknown|unsupported|unavailable|not available|invalid|no such|does not exist)/iu;
const background = new Map();

export function isModelFallback(error) {
  const message = error instanceof Error ? error.message : String(error);
  return /(?:model|provider).*(?:not found|unknown|unsupported|unavailable|not available|invalid|no such|does not exist)|(?:not found|no such|unknown|unsupported|unavailable|invalid).*(?:model|provider)/iu.test(message);
}

function textFromOutput(output) {
  if (!Array.isArray(output)) return "";
  return output
    .filter((block) => block && block.type === "text" && typeof block.text === "string")
    .map((block) => block.text)
    .join("\n")
    .trim();
}

function finishRun(projectRoot, id, patch) {
  try { updateRun(projectRoot, id, patch); } catch { /* registry is best effort */ }
}

function remember(record, activation, projectRoot, signal, onAbort) {
  background.set(record.id, { record, activation, projectRoot, signal, onAbort });
}

export function rolePrompt(definition = {}) {
  const lines = [];
  if (definition.maxTurns > 0) {
    lines.push(`Turn budget (advisory): ${definition.maxTurns}. Stop when the deliverable is done; if blocked, report the blocker instead of looping.`);
  }
  if (definition.skills) {
    lines.push(`Available skills: ${definition.skills}. Load exactly the ones you need with the skill tool.`);
  }
  return lines.join("\n");
}

export async function runProjectAgent(ctx, exec, definition, task, options = {}) {  const subagents = ctx.get("subagents");
  if (!subagents || typeof subagents.startActivation !== "function") {
    throw new Error("subagents service is unavailable");
  }
  const listed = typeof subagents.list === "function" ? subagents.list() : [];
  /* DSH 0.2.2-rc.3 removed provider enumeration from ctx.subagents; probe known
   * provider names instead of failing every run. */
  const probed = listed.length > 0 || typeof subagents.getProvider !== "function"
    ? []
    : ["spawn", "fork", "subagent-spawn-in-process"].filter((name) => subagents.getProvider(name));
  const providers = listed.length > 0 ? listed : probed;
  const provider = providers.includes("spawn") ? "spawn" : providers[0];
  if (!provider) throw new Error("no subagent provider is registered (spawn/fork not found; DSH 0.2.2-rc.3 hides providers from ctx.subagents.list())");
  const project = projectFor(exec?.agent?.session?.header?.cwd);
  const cwd = options.cwd ?? exec?.agent?.session?.header?.cwd;
  const isBackground = options.background === true;
  const controller = new AbortController();
  const signal = isBackground ? undefined : exec?.signal;
  const abort = () => controller.abort(signal?.reason ?? new Error("parent aborted"));
  if (signal?.aborted) abort();
  else signal?.addEventListener?.("abort", abort, { once: true });
  const reservedId = crypto.randomUUID();
  let activeId = reservedId;
  const route = chooseAgentRoute(definition, task, options.route);
  let routeUsed = route;
  setChildPolicy(reservedId, definition);
  let heldLock = null;
  let activation;
  try {
    if (definition.permission !== "read-only" && options.lock !== false) {
      heldLock = acquireLock({
        cwd: options.worktree?.path ?? project.root,
        owner: reservedId,
        scope: "writer",
      });
      if (!heldLock.ok) {
        const holder = heldLock.holder ?? {};
        throw new Error(`project busy: writer lock held by ${holder.owner ?? "another agent"} since ${holder.createdAt ?? "?"}`);
      }
    }
    const prompt = [
      `<project-agent name="${definition.name}">`,
      definition.body,
      rolePrompt(definition),
      "</project-agent>",
      options.teamId ? `<team id="${options.teamId}">Use team_board action=post/read with teamId=${options.teamId} to share findings; use add-task/claim/done for work items. Use team_message to=\"parent\" for a live message to the lead; sibling live messaging is not available — the board is the shared channel.</team>` : "",
      options.leadContext ? `<team-lead>You coordinate this team. Members: ${options.leadContext}. Read the board first; assign/claim tasks with acceptance criteria and non-overlapping scopes; use team_message to=<run-id> for live directions and team_message to=\"parent\" to report to the parent. Finish with a PASS/FAIL synthesis, blockers and unresolved risks.</team-lead>` : "",
      "<quality>Evidence over confidence: for code claims cite file:line; for test claims quote the command and result; separate facts from assumptions; never invent a test, source or passing result. Findings: severity · location · evidence · impact · fix. If evidence is missing, say unknown. Final report: PASS/FAIL, blockers, uncertain items.</quality>",
      definition.output === "findings" ? findingsPrompt() : "",
      "",
      "Task:",
      String(task ?? ""),
    ].filter((line) => line !== "").join("\n");
    /* DSH 0.2.2-rc.3 flattened the old nested `request` argument into the
     * activation spec (and removed `subagents.list()`); support both shapes. */
    const activationApi = typeof subagents.list === "function" ? "request" : "flat";
    const start = (selectedRoute) => {
      const request = {
        prompt: [{ type: "text", text: prompt }],
        parent: exec.agent,
        signal: controller.signal,
        cwd,
        ...(selectedRoute.model || selectedRoute.reasoningEffort ? { agentOptions: agentOptionsFor(selectedRoute) } : {}),
      };
      const base = {
        provider,
        label: `agent:${definition.name}`,
        childId: reservedId,
        signal: controller.signal,
        delivery: "caller",
      };
      return activationApi === "request"
        ? subagents.startActivation({ ...base, request })
        : subagents.startActivation({ ...base, ...request });
    };
    try {
      activation = await start(route);
    } catch (error) {
      if (route.model === "deepseek-flash" || !isModelFallback(error)) throw error;
      routeUsed = {
        ...route,
        model: "deepseek-flash",
        reasons: [...route.reasons, "model unavailable -> deepseek-flash"],
      };
      activation = await start(routeUsed);
    }
    if (activation.childId && activation.childId !== reservedId) {
      activeId = String(activation.childId);
      setChildPolicy(activeId, definition);
      clearChildPolicy(reservedId);
    }
    if (isBackground) {
      const startedAt = new Date().toISOString();
      const record = {
        id: reservedId,
        childId: activeId,
        name: definition.name,
        task: runPreview(task),
        cwd,
        worktree: options.worktree ?? null,
        parentId: exec?.agent?.session?.id ?? null,
        teamId: options.teamId ?? null,
        startedAt,
        finishedAt: null,
        status: "running",
        stopReason: null,
        result: "",
        error: "",
      };
      upsertRun(project.root, record);
      remember(record, activation, project.root, signal, abort);
      /* DSH disposes the child session at settlement, so hold the live session
       * now: otherwise the transcript save finds nothing and silently skips. */
      let childSession = null;
      try {
        childSession = ctx.get?.("agents")?.get?.(String(activeId))?.session
          ?? ctx.get?.("sessions")?.get?.(String(activeId))
          ?? null;
      } catch { childSession = null; }
      const saveRunTranscript = () => {
        try { saveTranscript(project.root, record.id, childSession ?? ctx.get("sessions")?.get(activeId)); } catch { /* best effort */ }
      };
      activation.result.then(async (result) => {
        saveRunTranscript();
        const currentRecord = loadRuns(project.root).find((item) => item.id === record.id);
        if (currentRecord?.status !== "canceled") {
          const text = textFromOutput(result?.output);
          finishRun(project.root, record.id, {
            status: result?.stopReason === "completed" ? "completed" : "failed",
            stopReason: result?.stopReason ?? "completed",
            finishedAt: new Date().toISOString(),
            result: runPreview(text),
            error: result?.stopReason === "completed" ? "" : (result?.diagnostic ?? "agent failed"),
          });
        }
        try { await activation.dispose?.(); } catch { /* best effort */ }
        clearChildPolicy(activeId);
        releaseLock({ cwd: options.worktree?.path ?? project.root, owner: reservedId });
        background.delete(record.id);
        signal?.removeEventListener?.("abort", abort);
      }).catch((error) => {
        saveRunTranscript();
        const currentRecord = loadRuns(project.root).find((item) => item.id === record.id);
        if (currentRecord?.status !== "canceled") {
          finishRun(project.root, record.id, {
            status: "failed",
            finishedAt: new Date().toISOString(),
            error: error instanceof Error ? error.message : String(error),
          });
        }
        clearChildPolicy(activeId);
        releaseLock({ cwd: options.worktree?.path ?? project.root, owner: reservedId });
        background.delete(record.id);
        signal?.removeEventListener?.("abort", abort);
      });
      return {
        background: true,
        id: record.id,
        childId: activeId,
        name: definition.name,
        worktree: record.worktree,
        text: `Фоновый агент ${definition.name} запущен: ${record.id}${record.worktree ? ` · ${record.worktree.branch}` : ""}`,
      };
    }
    const result = await activation.result;
    const text = textFromOutput(result?.output);
    await activation.dispose?.();
    if (!text) throw new Error(`project agent ${definition.name} returned no text`);
    let findings = null;
    let findingsError = "";
    if (definition.output === "findings") {
      const parsed = parseFindings(text);
      if (!parsed.ok) findingsError = parsed.error;
      else {
        const validated = validateFindings(parsed.value);
        if (validated.ok) findings = validated.value;
        else findingsError = validated.errors.join("; ");
      }
      if (!findings) findingsError = `findings contract violated: ${findingsError}`;
    }
    return {
      text: findingsError ? `${text}\n\n[findings-format] ${findingsError}` : text,
      stopReason: result?.stopReason ?? "completed",
      worktree: options.worktree ?? null,
      ...(definition.output === "findings" ? { findings, findingsValid: Boolean(findings), findingsError } : {}),
      route: routeUsed,
    };
  } catch (error) {
    clearChildPolicy(activeId);
    releaseLock({ cwd: options.worktree?.path ?? project.root, owner: reservedId });
    if (isBackground) {
      const message = error instanceof Error ? error.message : String(error);
      const record = {
        id: reservedId,
        childId: activeId,
        name: definition.name,
        task: runPreview(task),
        cwd,
        worktree: options.worktree ?? null,
        parentId: exec?.agent?.session?.id ?? null,
        teamId: options.teamId ?? null,
        startedAt: new Date().toISOString(),
        finishedAt: new Date().toISOString(),
        status: "failed",
        stopReason: null,
        result: "",
        error: message,
      };
      try { upsertRun(project.root, record); } catch { /* best effort */ }
      return { background: true, id: record.id, name: definition.name, error: message, text: `Фоновый агент ${definition.name} не запустился: ${message}` };
    }
    throw error;
  } finally {
    if (!isBackground) {
      releaseLock({ cwd: options.worktree?.path ?? project.root, owner: reservedId });
      signal?.removeEventListener?.("abort", abort);
    }
  }
}

/**
 * Start a read-only team. Each member gets the same task and its own child
 * context; no member can write, so sharing the project cwd is safe. This is
 * parallel analysis, not inter-agent messaging.
 */
export async function runProjectTeam(ctx, exec, definitions, task, options = {}) {
  const runs = [];
  for (const definition of definitions) {
    try {
      const result = await runProjectAgent(ctx, exec, definition, task, { ...options, background: true });      runs.push({ name: definition.name, ok: !result.error, id: result.id, text: result.text, error: result.error ?? "" });
    } catch (error) {
      runs.push({ name: definition.name, ok: false, id: null, text: "", error: error instanceof Error ? error.message : String(error) });
    }
  }
  return runs;
}

export function listRuns(projectRoot) {  const persisted = loadRuns(projectRoot);
  return persisted.map((run) => {
    const live = background.get(run.id);
    return {
      ...run,
      status: live ? run.status : (run.status === "running" ? "unknown" : run.status),
      live: Boolean(live),
    };
  });
}

export async function cancelRun(ctx, exec, id) {
  const entry = background.get(String(id ?? ""));
  const project = projectFor(exec?.agent?.session?.header?.cwd);
  if (!entry) {
    const run = loadRuns(project.root).find((item) => item.id === id);
    if (!run) throw new Error(`run not found: ${id}`);
    updateRun(project.root, run.id, { status: "canceled", finishedAt: new Date().toISOString(), error: "cancel requested (not live)" });
    return { id: run.id, canceled: true, live: false };
  }
  const subagents = ctx.get("subagents");
  try {
    subagents?.interrupt?.(entry.record.childId, {
      kind: "user",
      parentSessionId: entry.record.parentId ?? exec?.agent?.session?.id,
    });
  } catch { /* disposal below still stops the local activation */ }
  try { saveTranscript(project.root, entry.record.id, ctx.get?.("sessions")?.get?.(entry.record.childId)); } catch { /* best effort */ }
  try { await entry.activation.dispose?.(); } catch { /* best effort */ }
  clearChildPolicy(entry.record.childId);
  background.delete(entry.record.id);
  entry.signal?.removeEventListener?.("abort", entry.onAbort);
  updateRun(project.root, entry.record.id, { status: "canceled", finishedAt: new Date().toISOString(), error: "canceled by user" });
  return { id: entry.record.id, canceled: true, live: true };
}

export function projectAgentSummary(projectDir, dshDir) {
  return loadAgents(projectDir, dshDir).map((agent) => ({
    name: agent.name,
    description: agent.description,
    model: agent.model,
  }));
}
