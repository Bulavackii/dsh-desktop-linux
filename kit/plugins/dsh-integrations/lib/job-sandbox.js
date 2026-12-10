import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), "job-sandbox.ps1");

export function runJobSandbox({ command, args = [], cwd = process.cwd(), timeoutMs = 30_000, memoryMb = 512, processLimit = 16 } = {}) {
  if (process.platform !== "win32") return { supported: false, error: "Job Objects are Windows-only" };
  if (typeof command !== "string" || !command.trim()) throw new Error("sandbox: command is required");
  const spec = {
    command,
    args: Array.isArray(args) ? args.map(String) : [],
    cwd,
    timeoutMs: Math.max(1000, Math.min(300_000, Number(timeoutMs) || 30_000)),
    memoryMb: Math.max(64, Math.min(4096, Number(memoryMb) || 512)),
    processLimit: Math.max(1, Math.min(64, Number(processLimit) || 16)),
  };
  const result = spawnSync(process.env.DSH_POWERSHELL || "powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", script], {
    encoding: "utf8",
    timeout: spec.timeoutMs + 10_000,
    env: { ...process.env, DSH_JOB_SPEC: JSON.stringify(spec) },
    maxBuffer: 4 * 1024 * 1024,
  });
  if (result.error) throw new Error(`sandbox: ${result.error.message}`);
  const line = String(result.stdout || "").trim().split(/\r?\n/u).at(-1) || "";
  try {
    return JSON.parse(line);
  } catch {
    throw new Error(`sandbox: invalid helper output: ${line.slice(0, 300)}`);
  }
}
