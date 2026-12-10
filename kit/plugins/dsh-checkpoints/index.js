/**
 * dsh-checkpoints — safe workspace snapshots via git objects.
 */
import path from "node:path";

import { createCheckpoint, deleteCheckpoint, listCheckpoints, restoreCheckpoint } from "./lib/checkpoints.js";

export const inject = ["tools"];

function rootOf(args, exec) {
  const explicit = typeof args?.root === "string" ? args.root.trim() : "";
  const cwd = exec?.agent?.session?.header?.cwd;
  return path.resolve(explicit || cwd || process.cwd());
}

function home() {
  return process.env.DSH_HOME || path.join(process.env.USERPROFILE || process.env.HOME || "", ".dsh");
}

function truncate(text, max = 20_000) {
  return text.length <= max ? text : `${text.slice(0, max)}\n…`;
}

export function apply(ctx) {
  ctx.tools.register({
    name: "checkpoint",
    description:
      "Create, list, restore or delete a safe git-backed workspace checkpoint. Use create before risky edits and restore to roll back. Snapshots are local objects under refs/dsh-checkpoints; restore never deletes files created after the snapshot.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        action: { type: "string", enum: ["create", "list", "restore", "delete"], description: "create | list | restore | delete" },
        label: { type: "string", description: "Human label for create." },
        id: { type: "string", description: "Checkpoint id (or prefix) for restore/delete." },
        root: { type: "string", description: "Project root; defaults to Session cwd." },
      },
      required: ["action"],
    },
    timeoutMs: 30_000,
    output: {
      schema: { type: "object", additionalProperties: true },
      render(_args, value) {
        const text = typeof value?.text === "string" ? value.text : JSON.stringify(value);
        return [{ type: "text", text: truncate(text) }];
      },
    },
    async execute(args, exec) {
      const cwd = rootOf(args, exec);
      const action = String(args?.action ?? "list");
      if (action === "create") {
        const meta = createCheckpoint({ cwd, label: args?.label, home: home() });
        return { ok: true, checkpoint: meta, text: `Создан checkpoint ${meta.id} · файлов ${meta.files}${meta.label ? ` · ${meta.label}` : ""}` };
      }
      if (action === "restore") {
        if (typeof args?.id !== "string" || args.id.trim().length === 0) return { ok: false, text: "checkpoint restore: нужен id" };
        const result = restoreCheckpoint({ cwd, id: args.id.trim(), home: home() });
        return {
          ok: true,
          ...result,
          text: `Восстановлен ${result.restored.id} (${result.restored.label || "без метки"}). Перед откатом создан ${result.safety?.id ?? "—"}.`,
        };
      }
      if (action === "delete") {
        if (typeof args?.id !== "string" || args.id.trim().length === 0) return { ok: false, text: "checkpoint delete: нужен id" };
        const meta = deleteCheckpoint({ cwd, id: args.id.trim(), home: home() });
        return { ok: true, checkpoint: meta, text: `Удалён checkpoint ${meta.id}` };
      }
      const list = listCheckpoints({ cwd, home: home() });
      return {
        ok: true,
        checkpoints: list,
        text: list.length === 0
          ? "Checkpoints нет. Создать: checkpoint action=create label=... "
          : ["Checkpoints:", ...list.map((item) => `- ${item.id} · ${item.createdAt} · ${item.files} файлов${item.label ? ` · ${item.label}` : ""}`)].join("\n"),
      };
    },
  });
  ctx.logger?.info?.("[checkpoints] tool ready");
}
