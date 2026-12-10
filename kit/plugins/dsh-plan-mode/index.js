/**
 * dsh-plan-mode — PLAN.md with an explicit draft/approved gate.
 */
import path from "node:path";

import { approvePlan, readPlan, updatePlan, writePlan } from "./lib/plan.js";

export const inject = ["tools", "systemPrompt"];

function cwdOf(exec) {
  const cwd = exec?.agent?.session?.header?.cwd;
  return path.resolve(typeof cwd === "string" && cwd.length > 0 ? cwd : process.cwd());
}

function truncate(text, max = 24_000) {
  return text.length <= max ? text : `${text.slice(0, max)}\n…`;
}

export function apply(ctx) {
  ctx.tools.register({
    name: "plan",
    description:
      "Project plan in .dsh/PLAN.md. Create/read/update a plan, then approve it ONLY after the user explicitly agrees. While a plan is draft, do not edit code: propose steps and wait for approval.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        action: { type: "string", enum: ["status", "read", "create", "update", "approve"], description: "status | read | create | update | approve" },
        content: { type: "string", description: "Plan markdown for create/update." },
        confirm: { type: "boolean", description: "Required for approve: true only after explicit user approval." },
        force: { type: "boolean", description: "Overwrite an existing plan on create." },
      },
      required: ["action"],
    },
    timeoutMs: 15_000,
    output: {
      schema: { type: "object", additionalProperties: true },
      render(_args, value) {
        const text = typeof value?.text === "string" ? value.text : JSON.stringify(value);
        return [{ type: "text", text: truncate(text) }];
      },
    },
    async execute(args, exec) {
      const cwd = cwdOf(exec);
      const action = String(args?.action ?? "status");
      if (action === "create") {
        if (typeof args?.content !== "string" || args.content.trim().length === 0) return { ok: false, text: "plan create: нужен content" };
        const plan = writePlan(cwd, args.content, { force: args?.force === true });
        return { ok: true, plan, text: `План создан: ${plan.path}\nСтатус: draft. Жду подтверждения пользователя перед кодом.` };
      }
      if (action === "update") {
        if (typeof args?.content !== "string" || args.content.trim().length === 0) return { ok: false, text: "plan update: нужен content" };
        const plan = updatePlan(cwd, args.content);
        return { ok: true, plan, text: `План обновлён: ${plan.path}` };
      }
      if (action === "approve") {
        try {
          const plan = approvePlan(cwd, { confirm: args?.confirm === true });
          return { ok: true, plan, text: `План одобрен: ${plan.path}` };
        } catch (error) {
          return { ok: false, text: String(error.message ?? error) };
        }
      }
      const plan = readPlan(cwd);
      if (!plan.exists) return { ok: true, exists: false, text: "PLAN.md нет. Создайте plan action=create content=..." };
      if (action === "read") return { ok: true, ...plan, text: plan.body };
      return {
        ok: true,
        exists: true,
        status: plan.status,
        path: plan.path,
        createdAt: plan.createdAt,
        updatedAt: plan.updatedAt,
        approvedAt: plan.approvedAt,
        text: `План: ${plan.path}\nСтатус: ${plan.status}\nОбновлён: ${plan.updatedAt ?? "—"}`,
      };
    },
  });

  ctx.systemPrompt.context({
    name: "dsh-desktop-kit:plan-mode",
    order: 133,
    interpolate: false,
    required: false,
    text: (assemblyContext) => {
      try {
        const session = assemblyContext?.agent?.session;
        const cwd = session?.header?.cwd;
        if (typeof cwd !== "string" || cwd.length === 0) return "";
        const plan = readPlan(cwd);
        if (!plan.exists) return "";
        const body = plan.body.length <= 1600 ? plan.body : `${plan.body.slice(0, 1600)}\n…`;
        if (plan.status === "approved") {
          return `<plan-mode status="approved">\nПлан одобрен: ${plan.path}. Следуйте шагам, отмечайте прогресс, не расширяйте scope без согласования.\n\n${body}\n</plan-mode>`;
        }
        return `<plan-mode status="draft">\nПлан в ${plan.path} ещё НЕ одобрен. Не редактируйте код и не запускайте изменяющие команды: уточните требования, обновите план и попросите пользователя одобрить (plan action=approve confirm=true только после явного согласия).\n\n${body}\n</plan-mode>`;
      } catch {
        return "";
      }
    },
  });
  ctx.logger?.info?.("[plan-mode] tool + prompt gate ready");
}
