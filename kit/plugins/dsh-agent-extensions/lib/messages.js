/**
 * Live team messages over DSH's subagent seam.
 *
 * DSH allows `sendMessage` only between a direct parent and a direct child.
 * A team is a star of siblings: the lead's members are NOT its children, so a
 * live hop is often impossible. The board is the durable shared channel, so
 * every message is copied there and a failed live send degrades to a board
 * relay instead of failing the turn.
 */
import { listRuns } from "./agents.js";
import { postMessage } from "./board.js";
import { projectFor } from "./project.js";

const MAX_TEXT = 4_000;

function text(value, max = MAX_TEXT) {
  const clean = String(value ?? "").trim();
  if (!clean) throw new Error("team_message: text is required");
  if (clean.length > max) throw new Error("team_message: text is too long");
  return clean;
}

function reason(error) {
  return error instanceof Error ? error.message : String(error);
}

export function resolveTeamTarget(projectRoot, senderId, to) {
  const runs = listRuns(projectRoot);
  const senderRun = runs.find((run) => String(run.childId) === String(senderId));
  if (to === "parent" || to === "lead") {
    const target = senderRun?.parentId ?? "";
    if (!target) throw new Error("team_message: parent id is unknown for this agent");
    return { targetId: target, run: null };
  }
  const run = runs.find((item) => String(item.id) === String(to) || String(item.childId) === String(to));
  if (!run) throw new Error(`team_message: no team run "${to}"`);
  if (String(run.childId) === String(senderId)) throw new Error("team_message: cannot message yourself");
  return { targetId: String(run.childId), run };
}

export async function sendTeamMessage(ctx, exec, { to = "", text: body = "", teamId = "" } = {}) {
  const sender = exec?.agent;
  if (!sender?.id) throw new Error("team_message: active agent is required");
  const root = projectFor(sender?.session?.header?.cwd).root;
  const message = text(body);
  const label = String(to ?? "");

  let target = null;
  let messageId = "";
  let liveError = "";
  try {
    const subagents = ctx.get?.("subagents");
    if (!subagents || typeof subagents.sendMessage !== "function") throw new Error("subagents service is unavailable");
    target = resolveTeamTarget(root, sender.id, label);
    messageId = String(await subagents.sendMessage(sender, target.targetId, [{ type: "text", text: message }], {
      signal: exec?.signal ?? AbortSignal.timeout(15_000),
    }) ?? "");
  } catch (error) {
    liveError = reason(error);
  }

  if (!liveError) {
    /* Delivered live: the board copy is best effort and must not fake a failure. */
    try {
      postMessage(root, { teamId: String(teamId), from: String(sender.id), to: target.targetId, text: message });
      return { targetId: target.targetId, messageId, run: target.run, via: "live" };
    } catch (error) {
      return { targetId: target.targetId, messageId, run: target.run, via: "live", note: `board copy failed: ${reason(error)}` };
    }
  }

  /* Board relay: siblings cannot address each other directly in DSH. */
  const prefix = `[relay → ${target?.targetId ?? (label || "board")}] `;
  const relayText = `${prefix}${message}`.slice(0, MAX_TEXT);
  try {
    postMessage(root, {
      teamId: String(teamId),
      from: String(sender.id),
      to: target?.targetId ?? label,
      text: relayText,
    });
  } catch (error) {
    throw new Error(`team_message: live delivery failed (${liveError}); board relay failed (${reason(error)})`);
  }
  return { targetId: target?.targetId ?? label, messageId: "", run: target?.run ?? null, via: "board", note: liveError };
}
