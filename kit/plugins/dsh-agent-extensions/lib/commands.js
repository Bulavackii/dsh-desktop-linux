/**
 * Project commands and the small built-in command set:
 * /init, /doctor, /verify, /hooks, /checkpoint, /rewind.
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { createCheckpoint, listCheckpoints, restoreCheckpoint } from "./checkpoints.js";
import { loadAgents, loadCommands, loadHooks, loadVerify, projectFor } from "./project.js";
import { validateProjectInstructions } from "./instructions.js";
import { listLocks } from "./locks.js";

function sessionProject(ctx) {
  try {
    const agent = ctx.get("agents")?.currentInitiator?.();
    const cwd = agent?.session?.header?.cwd;
    return projectFor(cwd);
  } catch {
    return projectFor(process.cwd());
  }
}

function listLine(items, empty) {
  return items.length > 0 ? items.map((item) => `- ${item}`).join("\n") : empty;
}

function initProject(projectDir, dshDir, force) {
  fs.mkdirSync(dshDir, { recursive: true });
  const projectFile = path.join(dshDir, "PROJECT.md");
  if (fs.existsSync(projectFile) && !force) return `Уже существует: ${projectFile}. Передайте --force для перезаписи.`;
  let pkg = {};
  try { pkg = JSON.parse(fs.readFileSync(path.join(projectDir, "package.json"), "utf8")); } catch { /* optional */ }
  const dirs = [];
  try {
    for (const entry of fs.readdirSync(projectDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      if (["node_modules", ".git", ".dsh", "dist", "build", "coverage"].includes(entry.name)) continue;
      dirs.push(entry.name);
    }
  } catch { /* ignore */ }
  const lines = [
    "# Project",
    "",
    `Root: ${projectDir}`,
    pkg.name ? `Package: ${pkg.name}${pkg.version ? ` ${pkg.version}` : ""}` : "",
    pkg.scripts?.test ? `Tests: ${pkg.scripts.test}` : "",
    dirs.length > 0 ? `Directories: ${dirs.slice(0, 20).join(", ")}` : "",
    "",
    "## Commands",
    "```",
    pkg.scripts?.test ? `npm test` : "# tests not detected",
    pkg.scripts?.build ? `npm run build` : "",
    "```",
    "",
    "## Agent notes",
    "- Проверяй изменения тестами и browser_qa для UI.",
    "- Не коммить секреты и локальные данные.",
  ].filter((line) => line !== "");
  fs.writeFileSync(projectFile, `${lines.join("\n")}\n`, "utf8");
  const rulesDir = path.join(dshDir, "rules");
  fs.mkdirSync(rulesDir, { recursive: true });
  const ruleFile = path.join(rulesDir, "project.md");
  if (!fs.existsSync(ruleFile) || force) {
    fs.writeFileSync(ruleFile, `---\nalways: true\n---\n# Правила проекта\n\n- Источник истины: ${path.basename(projectFile)}.\n- Перед сдачей — тесты и проверка UI.\n`, "utf8");
  }
  return `Создано: ${projectFile} и ${ruleFile}.`;
}

function runVerify(projectDir, dshDir) {
  const configured = loadVerify(projectDir, dshDir);
  let commands = configured.commands;
  if (commands.length === 0) {
    try {
      const pkg = JSON.parse(fs.readFileSync(path.join(projectDir, "package.json"), "utf8"));
      if (typeof pkg.scripts?.test === "string") commands = ["npm test"];
    } catch { /* optional */ }
  }
  if (commands.length === 0) return { text: "Нет .dsh/verify.json и не найден npm test." };
  const lines = [];
  for (const command of commands) {
    const result = spawnSync(command, {
      cwd: projectDir,
      shell: true,
      encoding: "utf8",
      timeout: 120_000,
      windowsHide: true,
    });
    const output = `${result.stdout ?? ""}\n${result.stderr ?? ""}`.trim().split(/\r?\n/u).slice(-12).join("\n");
    lines.push(`$ ${command}\nexit ${result.status ?? "?"}${output ? `\n${output}` : ""}`);
    if (result.status !== 0) break;
  }
  return { text: lines.join("\n\n") };
}

function statusText(ctx) {
  const project = sessionProject(ctx);
  const dshDir = project.dsh ?? path.join(project.root, ".dsh");
  const agents = loadAgents(project.root, dshDir);
  const commands = loadCommands(project.root, dshDir);
  const hooks = loadHooks(project.root, dshDir);
  let checkpoints = [];
  if (project.dsh) {
    try { checkpoints = listCheckpoints({ cwd: project.root }); } catch { checkpoints = []; }
  }
  let instructions = { bytes: 0, files: [], findings: [] };
  try { instructions = validateProjectInstructions(project.root); } catch { /* best effort */ }
  let locks = [];
  try { locks = listLocks(); } catch { locks = []; }
  let quality = null;
  try {
    quality = JSON.parse(fs.readFileSync(path.join(project.root, ".dsh", "quality", "mission.json"), "utf8"));
  } catch { quality = null; }
  return [
    `Project: ${project.root}`,
    `.dsh: ${project.dsh ?? "нет"}`,
    `Agents: ${agents.map((agent) => agent.name).join(", ") || "нет"}`,
    `Commands: ${commands.map((command) => `/${command.name}`).join(", ") || "нет"}`,
    `Hooks: ${hooks.trusted ? "trusted" : "не доверены"} · событий: ${Object.keys(hooks.hooks ?? {}).length}`,
    `Checkpoints: ${checkpoints.length}`,
    `Instructions: ${instructions.files.length} файлов · ${instructions.bytes} байт · предупреждений ${instructions.findings.length}`,
    ...instructions.findings.slice(0, 5).map((item) => `  ! ${item.code}: ${item.message}`),
    `Locks: ${locks.length}${locks.length ? ` · ${locks.slice(0, 5).map((lock) => `${lock.root} (${lock.owner})`).join("; ")}${locks.length > 5 ? " …" : ""}` : ""}`,
    `Quality: ${quality ? `${quality.profile} · ${quality.phase} · гейтов ${Object.values(quality.gates ?? {}).filter((gate) => gate.status === "passed").length}/${Object.keys(quality.gates ?? {}).length}` : "миссии нет (/quality start)"}`,
  ].join("\n");
}

export function registerCommands(ctx) {
  const register = (definition) => {
    try {
      return ctx.commands.register(definition);
    } catch (error) {
      ctx.logger?.warn?.(`[agent-extensions] command /${definition.name} skipped: ${error instanceof Error ? error.message : String(error)}`);
      return undefined;
    }
  };

  register({
    name: "init",
    description: "Создать .dsh/PROJECT.md и .dsh/rules/project.md",
    input: { hint: "[--force]" },
    recordInput: false,
    handler: ({ rawInput }) => {
      const project = sessionProject(ctx);
      const dshDir = project.dsh ?? path.join(project.root, ".dsh");
      return { kind: "success", text: initProject(project.root, dshDir, /--force/u.test(String(rawInput ?? ""))) };
    },
  });

  register({
    name: "doctor",
    description: "Проверить hooks, agents, commands, инструкции, locks, quality и checkpoints",
    input: { hint: "" },
    recordInput: false,
    handler: () => ({ kind: "success", text: statusText(ctx) }),
  });

  register({
    name: "instructions",
    description: "Проверить AGENTS.md/CLAUDE.md: битые @import, устаревшие навыки, дубли, размер",
    input: { hint: "check" },
    recordInput: false,
    handler: () => {
      const project = sessionProject(ctx);
      try {
        const report = validateProjectInstructions(project.root);
        const lines = [
          `Instructions: ${report.files.length} файлов · ${report.bytes} байт`,
          report.findings.length ? report.findings.map((item) => `- ${item.level.toUpperCase()} ${item.code}${item.file ? ` (${item.file}${item.line ? `:${item.line}` : ""})` : ""}: ${item.message}`).join("\n") : "Проблем не найдено.",
        ];
        return { kind: report.ok ? "success" : "error", text: lines.join("\n") };
      } catch (error) {
        return { kind: "error", text: `instructions: ${error instanceof Error ? error.message : String(error)}` };
      }
    },
  });

  register({
    name: "hooks",
    description: "Статус hooks, trust или отключение",
    input: { hint: "status | trust | off" },
    recordInput: false,
    handler: ({ rawInput }) => {
      const project = sessionProject(ctx);
      if (!project.dsh) return { kind: "error", text: "Нет .dsh в проекте." };
      const action = String(rawInput ?? "").trim().toLowerCase();
      const marker = path.join(project.dsh, "hooks.trusted");
      if (action === "trust") {
        fs.writeFileSync(marker, `${new Date().toISOString()}\n`, "utf8");
        return { kind: "success", text: "Hooks доверены. Команды из .dsh/hooks.json будут запускаться." };
      }
      if (action === "off") {
        fs.rmSync(marker, { force: true });
        return { kind: "success", text: "Доверие к hooks снято." };
      }
      const hooks = loadHooks(project.root, project.dsh);
      return { kind: "success", text: `trusted: ${hooks.trusted}\nevents: ${Object.keys(hooks.hooks ?? {}).join(", ") || "none"}` };
    },
  });

  register({
    name: "verify",
    description: "Запустить проверки проекта из .dsh/verify.json или npm test",
    input: { hint: "" },
    recordInput: false,
    handler: () => {
      const project = sessionProject(ctx);
      const dshDir = project.dsh ?? path.join(project.root, ".dsh");
      return { kind: "success", text: runVerify(project.root, dshDir).text };
    },
  });

  register({
    name: "checkpoint",
    description: "Создать безопасный git-чекпоинт workspace",
    input: { hint: "[label]" },
    recordInput: false,
    handler: ({ rawInput }) => {
      const project = sessionProject(ctx);
      try {
        const meta = createCheckpoint({ cwd: project.root, label: String(rawInput ?? "").trim() });
        return { kind: "success", text: `Checkpoint ${meta.id} (${meta.files} файлов).` };
      } catch (error) {
        return { kind: "error", text: `checkpoint: ${error instanceof Error ? error.message : String(error)}` };
      }
    },
  });

  register({
    name: "rewind",
    description: "Показать или восстановить checkpoint",
    input: { hint: "[id]" },
    recordInput: false,
    handler: ({ rawInput }) => {
      const project = sessionProject(ctx);
      const id = String(rawInput ?? "").trim();
      try {
        if (!id) {
          const items = listCheckpoints({ cwd: project.root }).slice(0, 10);
          return { kind: "success", text: listLine(items.map((item) => `${item.id} · ${item.createdAt} · ${item.label || "без метки"}`), "Нет чекпоинтов.") };
        }
        const meta = restoreCheckpoint({ cwd: project.root, id });
        return { kind: "success", text: `Восстановлен ${meta.id}. Файлы, созданные после, не удалены.` };
      } catch (error) {
        return { kind: "error", text: `rewind: ${error instanceof Error ? error.message : String(error)}` };
      }
    },
  });

  /* Project commands are loaded from the project of the *current* session. A
   * single `/project` command is registered globally because DSH command
   * names are process-wide; direct `/deploy` aliases would bind to whatever
   * workspace happened to be first at plugin start. */
  register({
    name: "project",
    description: "Список или запуск проектных команд; health — сводка проекта",
    input: { hint: "list | health | <name> [args]" },
    recordInput: false,
    handler: ({ rawInput }) => {
      const project = sessionProject(ctx);
      const dshDir = project.dsh ?? path.join(project.root, ".dsh");
      const commands = loadCommands(project.root, dshDir);
      const input = String(rawInput ?? "").trim();
      if (input === "health" || input === "status" || input === "os") {
        return { kind: "success", text: statusText(ctx) };
      }
      if (input.length === 0 || input === "list") {
        return {
          kind: "success",
          text: commands.length
            ? commands.map((command) => `- /project ${command.name} — ${command.description}`).join("\n")
            : "Нет .dsh/commands. Создайте файл .dsh/commands/<name>.md.",
        };
      }
      const [name, ...rest] = input.split(/\s+/u);
      const command = commands.find((item) => item.name === name);
      if (!command) return { kind: "error", text: `Проектная команда не найдена: ${name}` };
      try {
        const agent = ctx.get("agents")?.currentInitiator?.();
        if (!agent || typeof agent.steer !== "function") throw new Error("нет активного агента");
        agent.steer({
          id: `cmd-${Date.now()}-${Math.random().toString(16).slice(2)}`,
          role: "user",
          content: [{ type: "text", text: `${command.body}${rest.length > 0 ? `\n\n${rest.join(" ")}` : ""}` }],
          source: { kind: "user" },
        });
        return { kind: "success", text: `Команда /project ${name} передана агенту.` };
      } catch (error) {
        return { kind: "error", text: error instanceof Error ? error.message : String(error) };
      }
    },
  });
}
