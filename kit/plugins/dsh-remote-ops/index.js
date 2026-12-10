/**
 * dsh-remote-ops — typed ssh/scp for DSH agents.
 *
 * Replaces hand-built `sandbox_run ssh …` chains: hosts are declared in
 * `.dsh/hosts.json`, commands are argv (no shell on our side), destructive
 * commands need `confirm=true`, and the result is written to the quality
 * evidence log. `sync` copies only files whose sha256 differs.
 */
import fs from "node:fs";
import path from "node:path";

import { hostByName, isDestructive, readHosts, splitCommand } from "./lib/hosts.js";
import { copyFile, listLocal, runRemote, DEFAULT_TIMEOUT_MS } from "./lib/ssh.js";
import { diffState, formatDiff, formatState, parseState, probeScript } from "./lib/state.js";

export const inject = ["tools"];

const TOOL_NAME = "remote_ops";
const ACTIONS = ["hosts", "run", "dry-run", "sync", "state", "diff", "logs"];
const MAX_COPY = 50;

function sessionCwd(exec) {
  const cwd = exec?.agent?.session?.header?.cwd;
  return typeof cwd === "string" && cwd.length > 0 ? cwd : process.cwd();
}

function appendEvidence(cwd, record) {
  try {
    const dir = path.join(cwd, ".dsh", "quality");
    fs.mkdirSync(dir, { recursive: true });
    fs.appendFileSync(
      path.join(dir, "evidence.jsonl"),
      `${JSON.stringify({ at: new Date().toISOString(), ...record, note: String(record?.note ?? "").slice(0, 600) })}\n`,
      "utf8",
    );
  } catch {
    /* evidence must never break a tool call */
  }
}

function fail(text) {
  return { ok: false, text };
}

async function readState(host, options = {}) {
  const result = await runRemote(host, ["sh", "-lc", probeScript(host)], options);
  const state = parseState(result.output);
  return { ...result, state };
}

function parseHostList(value) {
  return String(value ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

async function actionHosts(cwd) {
  const { hosts, error } = readHosts(cwd);
  const names = Object.keys(hosts);
  if (names.length === 0) {
    return {
      ok: false,
      text: `${error || "хостов нет"}. Создайте .dsh/hosts.json:\n${JSON.stringify({ hosts: { prod: { host: "1.2.3.4", user: "root", key: "~/.ssh/id_vps", root: "/var/www/cms" } } }, null, 2)}`,
    };
  }
  const lines = names.map((name) => {
    const host = hosts[name];
    return `  ${name}: ${host.user}@${host.host}:${host.port}${host.root ? ` · root=${host.root}` : ""}${host.key ? " · key=set" : " · key=(ssh-agent)"}`;
  });
  return { ok: true, hosts: Object.keys(hosts), text: `Хосты (${names.length}):\n${lines.join("\n")}` };
}

async function actionRun(cwd, args, dryRun) {
  const resolved = hostByName(cwd, args?.host);
  if (!resolved.ok) return fail(resolved.error);
  const host = resolved.host;
  const split = splitCommand(args?.command);
  if (!split.ok) return fail(`команда: ${split.reason}`);
  const destructive = isDestructive(args?.command);
  if (destructive && args?.confirm !== true) {
    return fail(`команда выглядит деструктивной (${args?.command}). Повторите с confirm=true — действие попадёт в evidence.`);
  }
  if (dryRun) {
    return {
      ok: true,
      dryRun: true,
      text: `dry-run: ssh ${host.user}@${host.host}:${host.port}${destructive ? " [деструктивная]" : ""}\n  ${split.argv.join(" ")}`,
    };
  }
  const result = await runRemote(host, split.argv, { timeoutMs: Number(args?.timeoutMs) || undefined });
  appendEvidence(cwd, {
    kind: "remote:run",
    gate: "G13",
    value: result.ok ? "ok" : `exit ${result.code}`,
    note: `${args?.host}: ${args?.command}`,
  });
  return {
    ok: result.ok,
    code: result.code,
    output: result.output,
    text: `${result.ok ? "OK" : `FAIL (${result.code})`} ${args?.host}: ${args?.command}\n${result.output || "(пусто)"}`,
  };
}

async function actionState(cwd, args) {
  const names = parseHostList(args?.host) ?? [];
  if (names.length === 0) return fail("нужно host=prod (или hosts=prod,demo через action=diff)");
  const rows = [];
  for (const name of names) {
    const resolved = hostByName(cwd, name);
    if (!resolved.ok) return fail(resolved.error);
    const result = await readState(resolved.host, { timeoutMs: Number(args?.timeoutMs) || undefined });
    if (!result.ok) return { ok: false, text: `state ${name}: FAIL (${result.code})\n${result.output}` };
    rows.push(formatState(name, result.state));
    appendEvidence(cwd, { kind: "remote:state", value: name, note: Object.entries(result.state).map(([k, v]) => `${k}=${v}`).join(" ") });
  }
  return { ok: true, text: rows.join("\n") };
}

async function actionDiff(cwd, args) {
  const names = parseHostList(args?.hosts ?? args?.host);
  if (names.length !== 2) return fail("нужно hosts=prod,demo (ровно два)");
  const states = {};
  for (const name of names) {
    const resolved = hostByName(cwd, name);
    if (!resolved.ok) return fail(resolved.error);
    const result = await readState(resolved.host);
    if (!result.ok) return { ok: false, text: `state ${name}: FAIL (${result.code})\n${result.output}` };
    states[name] = result.state;
  }
  const rows = diffState(states[names[0]], states[names[1]], names[0], names[1]);
  const text = formatDiff(rows, names[0], names[1]);
  appendEvidence(cwd, { kind: "remote:diff", value: `${rows.length} расхождений`, note: `${names[0]} ↔ ${names[1]}` });
  return { ok: rows.length === 0, rows, text };
}

async function actionLogs(cwd, args) {
  const resolved = hostByName(cwd, args?.host);
  if (!resolved.ok) return fail(resolved.error);
  const unit = String(args?.unit ?? "php8.5-fpm");
  const lines = Math.max(10, Math.min(500, Number(args?.lines) || 80));
  const result = await runRemote(resolved.host, ["journalctl", "-u", unit, "-n", String(lines), "--no-pager"], { timeoutMs: 60_000 });
  return {
    ok: result.ok,
    text: `${result.ok ? "OK" : `FAIL (${result.code})`} journalctl -u ${unit} -n ${lines}\n${result.output}`,
  };
}

async function remoteList(host, dir) {
  const result = await runRemote(host, ["sh", "-lc", `cd ${JSON.stringify(dir)} 2>/dev/null && find . -type f -exec sha256sum {} +`], { timeoutMs: 90_000 });
  if (!result.ok) return { ok: false, error: result.output, files: [] };
  const files = [];
  for (const line of result.output.split("\n")) {
    const at = line.indexOf("  ");
    if (at !== 64) continue;
    const hash = line.slice(0, 64);
    const rel = line.slice(at + 2).replace(/^\.\//u, "").trim();
    if (!rel) continue;
    files.push({ rel, hash });
  }
  return { ok: true, error: "", files };
}

async function actionSync(cwd, args) {
  const resolved = hostByName(cwd, args?.host);
  if (!resolved.ok) return fail(resolved.error);
  const host = resolved.host;
  const from = String(args?.from ?? "").trim();
  const to = String(args?.to ?? "").trim();
  if (!from || !to) return fail("нужны from=<локальная папка> и to=<папка на сервере>");
  const localDir = path.isAbsolute(from) ? from : path.join(cwd, from);
  const local = listLocal(localDir);
  if (local.length === 0) return fail(`локально пусто: ${localDir}`);
  const remote = await remoteList(host, to);
  if (!remote.ok) return { ok: false, text: `не удалось прочитать ${to} на ${args?.host}:\n${remote.error}` };
  const remoteMap = new Map(remote.files.map((file) => [file.rel, file.hash]));
  const changed = local.filter((file) => remoteMap.get(file.rel) !== file.hash);
  const head = [
    `sync ${args?.host}: ${local.length} файлов локально · ${remote.files.length} на сервере · к копированию ${changed.length}`,
    ...changed.slice(0, 20).map((file) => `  ${remoteMap.has(file.rel) ? "changed" : "new"} ${file.rel} (${file.size} B)`),
  ].join("\n");
  if (args?.apply !== true) {
    return { ok: true, changed: changed.length, text: `${head}\nКопирование не выполнялось: повторите с apply=true.` };
  }
  if (changed.length > MAX_COPY) return fail(`слишком много файлов (${changed.length} > ${MAX_COPY}); укажите более узкую папку`);
  const failures = [];
  for (const file of changed) {
    const target = `${to.replace(/\/$/u, "")}/${file.rel}`;
    const copied = await copyFile(host, path.join(localDir, file.rel), target);
    if (!copied.ok) failures.push(`${file.rel}: ${copied.error || copied.code}`);
  }
  appendEvidence(cwd, {
    kind: "remote:sync",
    gate: "G13",
    value: failures.length === 0 ? `${changed.length} файлов` : `${failures.length} ошибок`,
    note: `${args?.host}: ${from} -> ${to}`,
  });
  return {
    ok: failures.length === 0,
    text: `${head}\nСкопировано: ${changed.length - failures.length}${failures.length ? `\nОшибки:\n${failures.join("\n")}` : ""}`,
  };
}

function makeToolDefinition() {
  return {
    name: TOOL_NAME,
    description:
      "Typed ssh/scp for a CMS or VPS: hosts are declared in .dsh/hosts.json (host, user, key, root). hosts: list profiles. run: execute one command (argv, no shell; destructive commands need confirm=true). dry-run: show what would be executed. sync: sha256-compare a local folder with a remote folder and copy only changed files (apply=true). state: probe php/unix/git/env-keys/release on a host. diff: compare state of two hosts — catches 'preview works, prod does not'. logs: tail journalctl for a unit. Every run/sync is written to .dsh/quality/evidence.jsonl.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        action: { type: "string", enum: ACTIONS, description: "hosts | run | dry-run | sync | state | diff | logs" },
        host: { type: "string", description: "host name from .dsh/hosts.json" },
        hosts: { type: "string", description: "diff: two host names, comma-separated" },
        command: { type: "string", description: "run/dry-run: command line; argv only, ; | & > < $ are rejected" },
        from: { type: "string", description: "sync: local folder (relative to the session cwd)" },
        to: { type: "string", description: "sync: remote folder" },
        apply: { type: "boolean", description: "sync: actually copy changed files (default false = dry run)" },
        confirm: { type: "boolean", description: "run: required for destructive commands" },
        unit: { type: "string", description: "logs: systemd unit (default php8.5-fpm)" },
        lines: { type: "integer", description: "logs: how many lines (10..500, default 80)" },
        timeoutMs: { type: "integer", description: "run/state: timeout in ms (default 120000)" },
      },
      required: ["action"],
    },
    timeoutMs: 300_000,
    output: {
      schema: { type: "object", additionalProperties: true },
      render(_args, value) {
        const text = value && typeof value === "object" && typeof value.text === "string" ? value.text : JSON.stringify(value);
        return [{ type: "text", text: text.length <= 12_000 ? text : `${text.slice(0, 12_000)}\n…` }];
      },
    },
    async execute(args, exec) {
      const cwd = sessionCwd(exec);
      const action = String(args?.action ?? "").trim().toLowerCase();
      try {
        if (!ACTIONS.includes(action)) return fail(`remote_ops: неизвестное действие «${action}». Доступно: ${ACTIONS.join(", ")}`);
        if (action === "hosts") return await actionHosts(cwd);
        if (action === "run") return await actionRun(cwd, args, false);
        if (action === "dry-run") return await actionRun(cwd, args, true);
        if (action === "sync") return await actionSync(cwd, args);
        if (action === "state") return await actionState(cwd, args);
        if (action === "diff") return await actionDiff(cwd, args);
        if (action === "logs") return await actionLogs(cwd, args);
        return fail(`remote_ops: действие ${action} не реализовано`);
      } catch (error) {
        return fail(`remote_ops: ${error instanceof Error ? error.message : String(error)}`);
      }
    },
  };
}

export function apply(ctx) {
  try {
    const tool = makeToolDefinition();
    const register = () => ctx.tools.register(tool);
    if (typeof ctx.effect === "function") ctx.effect(register, "remote-ops: tool");
    else register();
  } catch (error) {
    ctx.logger?.warn?.(`[remote-ops] tool registration failed: ${error instanceof Error ? error.message : String(error)}`);
  }
  ctx.logger?.info?.("[remote-ops] ready");
}

export { makeToolDefinition, DEFAULT_TIMEOUT_MS };
