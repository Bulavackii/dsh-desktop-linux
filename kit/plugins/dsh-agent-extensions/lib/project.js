/**
 * Project discovery for agent extensions.
 *
 * Everything is optional and project-local: `.dsh/hooks.json`,
 * `.dsh/agents/*.md`, `.dsh/commands/*.md`, `.dsh/verify.json`. A project
 * without `.dsh` simply gets no extra hooks/commands/agents.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const BUILTIN_COMMANDS = new Set(["init", "doctor", "verify", "hooks", "checkpoint", "rewind", "project", "instructions"]);

function dshHome() {
  return process.env.DSH_HOME || path.join(os.homedir(), ".dsh");
}

function samePath(left, right) {
  const a = path.resolve(left);
  const b = path.resolve(right);
  return process.platform === "win32" ? a.toLowerCase() === b.toLowerCase() : a === b;
}

export function findDshDir(start) {
  let current = path.resolve(start || process.cwd());
  for (let depth = 0; depth < 8; depth += 1) {
    const candidate = path.join(current, ".dsh");
    /* `~/.dsh` is the global home, never a project root. */
    if (!samePath(candidate, dshHome()) && fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) {
      return { root: current, dsh: candidate };
    }
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return { root: path.resolve(start || process.cwd()), dsh: null };
}

export function projectFor(cwd) {
  if (typeof cwd !== "string" || cwd.trim().length === 0) return { root: process.cwd(), dsh: null };
  return findDshDir(cwd);
}

export function parseFrontmatter(text) {
  const source = String(text ?? "").replace(/^\uFEFF/u, "");
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/u.exec(source);
  if (!match) return { meta: {}, body: source.trim() };
  const meta = {};
  for (const line of match[1].split(/\r?\n/u)) {
    const pair = /^([A-Za-z0-9_-]+)\s*:\s*(.*)$/u.exec(line.trim());
    if (!pair) continue;
    let value = pair[2].trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (value === "true") value = true;
    else if (value === "false") value = false;
    meta[pair[1]] = value;
  }
  return { meta, body: source.slice(match[0].length).trim() };
}

function listMarkdown(directory) {
  try {
    return fs
      .readdirSync(directory, { withFileTypes: true })
      .filter((entry) => entry.isFile() && /\.md$/iu.test(entry.name))
      .map((entry) => entry.name)
      .sort((left, right) => left.localeCompare(right));
  } catch {
    return [];
  }
}

export function loadAgents(projectDir, dshDir) {
  const directory = dshDir ? path.join(dshDir, "agents") : null;
  if (!directory || !fs.existsSync(directory)) return [];
  const agents = [];
  for (const name of listMarkdown(directory)) {
    try {
      const parsed = parseFrontmatter(fs.readFileSync(path.join(directory, name), "utf8"));
      const id = String(parsed.meta.name || name.replace(/\.md$/iu, "")).trim();
      if (!/^[a-z0-9][a-z0-9_-]{0,48}$/iu.test(id)) continue;
      if (!parsed.body) continue;
      agents.push({
        name: id,
        description: typeof parsed.meta.description === "string" ? parsed.meta.description : "",
        model: typeof parsed.meta.model === "string" ? parsed.meta.model : "",
        effort: typeof parsed.meta.effort === "string" ? parsed.meta.effort : "",
        tools: typeof parsed.meta.tools === "string" ? parsed.meta.tools : "",
        disallowedTools: typeof parsed.meta.disallowed_tools === "string" ? parsed.meta.disallowed_tools : "",
        maxTurns: Number.isInteger(Number(parsed.meta.max_turns)) && Number(parsed.meta.max_turns) > 0 ? Number(parsed.meta.max_turns) : 0,
        skills: typeof parsed.meta.skills === "string" ? parsed.meta.skills : "",
        isolation: typeof parsed.meta.isolation === "string" ? parsed.meta.isolation : "",
        memory: typeof parsed.meta.memory === "string" ? parsed.meta.memory : "",
        background: parsed.meta.background === true,
        permission: typeof parsed.meta.permission === "string" ? parsed.meta.permission : "full",
        output: typeof parsed.meta.output === "string" ? parsed.meta.output : "",
        body: parsed.body,
        file: path.join(directory, name),
      });
    } catch {
      /* unreadable agent */
    }
  }
  return agents;
}

export function loadCommands(projectDir, dshDir) {
  const directory = dshDir ? path.join(dshDir, "commands") : null;
  if (!directory || !fs.existsSync(directory)) return [];
  const commands = [];
  for (const name of listMarkdown(directory)) {
    const id = name.replace(/\.md$/iu, "").trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9_-]{0,40}$/u.test(id) || BUILTIN_COMMANDS.has(id)) continue;
    try {
      const parsed = parseFrontmatter(fs.readFileSync(path.join(directory, name), "utf8"));
      if (!parsed.body) continue;
      commands.push({
        name: id,
        description: typeof parsed.meta.description === "string" ? parsed.meta.description : `Проектная команда /${id}`,
        body: parsed.body,
        file: path.join(directory, name),
      });
    } catch {
      /* unreadable command */
    }
  }
  return commands;
}

export function loadHooks(projectDir, dshDir) {
  const file = dshDir ? path.join(dshDir, "hooks.json") : null;
  if (!file || !fs.existsSync(file)) return { hooks: {}, trusted: false, file };
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return { hooks: {}, trusted: false, file, error: "hooks.json: invalid JSON" };
  }
  const hooks = parsed && typeof parsed.hooks === "object" && parsed.hooks !== null ? parsed.hooks : {};
  const trusted = Boolean(dshDir && fs.existsSync(path.join(dshDir, "hooks.trusted")));
  return { hooks, trusted, file };
}

export function loadVerify(projectDir, dshDir) {
  const file = dshDir ? path.join(dshDir, "verify.json") : null;
  if (file && fs.existsSync(file)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
      if (Array.isArray(parsed?.commands)) {
        return { commands: parsed.commands.filter((item) => typeof item === "string" && item.trim()).slice(0, 10), source: file };
      }
    } catch {
      /* fall through */
    }
  }
  return { commands: [], source: null };
}

export function projectSummary(projectDir) {
  const agents = loadAgents(projectDir, path.join(projectDir, ".dsh"));
  const commands = loadCommands(projectDir, path.join(projectDir, ".dsh"));
  const hooks = loadHooks(projectDir, path.join(projectDir, ".dsh"));
  return { agents, commands, hooks };
}
