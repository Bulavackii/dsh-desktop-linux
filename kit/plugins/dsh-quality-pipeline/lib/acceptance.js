/**
 * Acceptance runner: turns `mission.acceptance[]` into a real PASS/FAIL.
 *
 * Commands are split by a tiny tokenizer (no shell), executed with
 * `child_process.execFile` inside the project cwd, and never through a shell
 * string — so `; rm -rf`, pipes and substitutions in a command are inert.
 */
import { execFile } from "node:child_process";

export const ACCEPTANCE_TIMEOUT_MS = 120_000;
const OUTPUT_LIMIT = 1600;

/** Split `node qa.mjs audit --url https://x` into argv, honouring quotes. */
export function splitCommand(command) {
  const text = String(command ?? "").trim();
  if (!text) return { ok: false, reason: "пустая команда", argv: [] };
  const argv = [];
  let current = "";
  let quote = "";
  let escaped = false;
  const characters = [...text];
  for (let index = 0; index < characters.length; index += 1) {
    const char = characters[index];
    if (escaped) {
      current += char;
      escaped = false;
      continue;
    }
    // A backslash is a path separator on Windows, and quoting it away turned
    // `node C:\projects\qa.mjs` into `node C:projectsqa.mjs`. Only an escaped quote inside a
    // quoted argument keeps the escape meaning.
    if (char === "\\" && quote !== "" && characters[index + 1] === quote) {
      escaped = true;
      continue;
    }
    if (quote) {
      if (char === quote) quote = "";
      else current += char;
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      continue;
    }
    if (/\s/u.test(char)) {
      if (current.length > 0) {
        argv.push(current);
        current = "";
      }
      continue;
    }
    if (char === ";" || char === "|" || char === "&" || char === ">" || char === "<" || char === "`" || char === "$") {
      return { ok: false, reason: `запрещённый символ в команде: ${char} (shell не используется)`, argv: [] };
    }
    current += char;
  }
  if (quote) return { ok: false, reason: "незакрытая кавычка", argv: [] };
  if (current.length > 0) argv.push(current);
  if (argv.length === 0) return { ok: false, reason: "пустая команда", argv: [] };
  return { ok: true, reason: "", argv };
}

function runOne(argv, cwd, timeoutMs) {
  return new Promise((resolve) => {
    const [command, ...args] = argv;
    // Windows package managers are .cmd shims (npm.cmd, pnpm.cmd); Node cannot exec those without a
    // shell. The tokenizer above already rejects shell metacharacters, so enabling the shell only
    // adds PATH/PATHEXT resolution, not a command-injection surface.
    const useShell = process.platform === "win32";
    const execArgs = useShell ? args.map((arg) => (/\s/u.test(arg) ? `"${arg}"` : arg)) : args;
    execFile(
      command,
      execArgs,
      { cwd, timeout: timeoutMs, windowsHide: true, maxBuffer: 4 * 1024 * 1024, shell: useShell },
      (error, stdout, stderr) => {
        const output = `${String(stdout ?? "")}${String(stderr ?? "")}`.trim();
        if (error) {
          const code = typeof error.code === "number" ? error.code : error.code ?? "error";
          resolve({ ok: false, code, output: output.slice(-OUTPUT_LIMIT) || String(error.message ?? "").slice(0, OUTPUT_LIMIT) });
          return;
        }
        resolve({ ok: true, code: 0, output: output.slice(-OUTPUT_LIMIT) });
      },
    );
  });
}

/**
 * Run acceptance checks. `only` limits the run to the listed ids.
 * Mutates nothing — returns rows; the caller writes status into the mission.
 */
export async function runAcceptance({ cwd, mission, only = [], timeoutMs = ACCEPTANCE_TIMEOUT_MS }) {
  const items = Array.isArray(mission?.acceptance) ? mission.acceptance : [];
  const wanted = new Set((only ?? []).map((id) => String(id).trim()).filter(Boolean));
  const rows = [];
  for (const item of items) {
    if (wanted.size > 0 && !wanted.has(item.id)) continue;
    if (!item.command) {
      rows.push({ id: item.id, title: item.title, status: "skipped", output: "нет команды", code: "" });
      continue;
    }
    const split = splitCommand(item.command);
    if (!split.ok) {
      rows.push({ id: item.id, title: item.title, status: "error", output: split.reason, code: "" });
      continue;
    }
    const startedAt = Date.now();
    const result = await runOne(split.argv, cwd, timeoutMs);
    rows.push({
      id: item.id,
      title: item.title,
      status: result.ok ? "pass" : "fail",
      code: result.code,
      ms: Date.now() - startedAt,
      output: result.output,
    });
  }
  return rows;
}

export function applyAcceptanceRows(mission, rows, at = new Date().toISOString()) {
  const byId = new Map((mission?.acceptance ?? []).map((item) => [item.id, item]));
  for (const row of rows) {
    const item = byId.get(row.id);
    if (!item) continue;
    item.status = row.status;
    item.output = String(row.output ?? "").slice(0, OUTPUT_LIMIT);
    item.lastRunAt = at;
  }
  return mission;
}

export function formatAcceptance(rows) {
  if (!rows || rows.length === 0) return "приёмка: в миссии нет проверок";
  const passed = rows.filter((row) => row.status === "pass").length;
  const lines = rows.map((row) => {
    const mark = row.status === "pass" ? "PASS" : row.status === "skipped" ? "SKIP" : "FAIL";
    const tail = row.output ? ` — ${row.output.split("\n").filter(Boolean).slice(-1)[0]?.slice(0, 120) ?? ""}` : "";
    return `${mark} ${row.id} ${row.title}${tail}`;
  });
  return [`приёмка: ${passed}/${rows.length} PASS`, ...lines].join("\n");
}
