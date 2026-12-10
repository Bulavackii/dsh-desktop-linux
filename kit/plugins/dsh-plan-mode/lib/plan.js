import fs from "node:fs";
import path from "node:path";

const PLAN_FILE = ".dsh/PLAN.md";

export function planPath(cwd) {
  return path.join(cwd, PLAN_FILE);
}

export function parsePlan(text) {
  const match = String(text ?? "").match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/u);
  const front = match ? match[1] : "";
  const body = (match ? String(text).slice(match[0].length) : String(text ?? "")).trim();
  const field = (name) => {
    const result = front.match(new RegExp(`^${name}:\\s*(.+)$`, "mu"));
    return result ? result[1].trim().replace(/^"|"$/gu, "") : "";
  };
  const status = field("status") === "approved" ? "approved" : "draft";
  return {
    status,
    createdAt: field("createdAt") || null,
    updatedAt: field("updatedAt") || null,
    approvedAt: field("approvedAt") || null,
    body,
  };
}

export function readPlan(cwd) {
  const file = planPath(cwd);
  try {
    const text = fs.readFileSync(file, "utf8");
    return { exists: true, path: file, ...parsePlan(text) };
  } catch {
    return { exists: false, path: file, status: "draft", body: "" };
  }
}

function serialize(plan) {
  return [
    "---",
    `status: ${plan.status}`,
    `createdAt: ${plan.createdAt ?? new Date().toISOString()}`,
    `updatedAt: ${new Date().toISOString()}`,
    `approvedAt: ${plan.approvedAt ?? ""}`,
    "---",
    "",
    plan.body.trim(),
    "",
  ].join("\n");
}

export function writePlan(cwd, body, { status = "draft", approvedAt = null, force = false } = {}) {
  const file = planPath(cwd);
  if (fs.existsSync(file) && !force) {
    throw new Error("PLAN.md уже существует; используйте update или force");
  }
  const now = new Date().toISOString();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const plan = { status, createdAt: now, updatedAt: now, approvedAt, body: String(body ?? "").trim() };
  fs.writeFileSync(file, serialize(plan), "utf8");
  return { path: file, ...plan };
}

export function updatePlan(cwd, body) {
  const current = readPlan(cwd);
  return writePlan(cwd, body, {
    status: current.status,
    approvedAt: current.approvedAt,
    force: true,
  });
}

/**
 * Approve only with explicit confirmation from the caller. The tool layer must
 * pass `confirm: true` (the model is instructed to ask the user first).
 */
export function approvePlan(cwd, { confirm = false } = {}) {
  if (confirm !== true) throw new Error("approve требует confirm: true после подтверждения пользователем");
  const current = readPlan(cwd);
  if (!current.exists) throw new Error("PLAN.md не найден");
  const plan = writePlan(cwd, current.body, { status: "approved", approvedAt: new Date().toISOString(), force: true });
  return plan;
}

export function planSummary(plan, maxChars = 1200) {
  if (!plan.exists) return "";
  const body = plan.body.length <= maxChars ? plan.body : `${plan.body.slice(0, maxChars)}\n…`;
  return body;
}
