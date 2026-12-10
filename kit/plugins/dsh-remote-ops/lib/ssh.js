/**
 * ssh/scp transport for dsh-remote-ops.
 *
 * `execFile` only: the remote command is built from argv and POSIX-quoted, so
 * a `; rm -rf` inside an argument stays an argument. No shell on either side.
 */
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { shellQuote } from "./hosts.js";

export const DEFAULT_TIMEOUT_MS = 120_000;
const OUT_LIMIT = 6_000;

function sshArgs(host, remoteCommand) {
  const args = [
    "-o", "BatchMode=yes",
    "-o", "StrictHostKeyChecking=accept-new",
    "-o", "ConnectTimeout=10",
    "-p", String(host.port),
  ];
  if (host.key) args.push("-i", host.key.replace(/^~(?=$|[\\/])/u, os.homedir()));
  args.push(`${host.user}@${host.host}`, remoteCommand);
  return args;
}

function scpArgs(host, localFile, remotePath) {
  const args = [
    "-o", "BatchMode=yes",
    "-o", "StrictHostKeyChecking=accept-new",
    "-P", String(host.port),
  ];
  if (host.key) args.push("-i", host.key.replace(/^~(?=$|[\\/])/u, os.homedir()));
  args.push(localFile, `${host.user}@${host.host}:${remotePath}`);
  return args;
}

function tail(text, limit = OUT_LIMIT) {
  const clean = String(text ?? "").replace(/\r/gu, "");
  return clean.length <= limit ? clean : `…${clean.slice(-limit)}`;
}

function exec(bin, args, timeoutMs) {
  return new Promise((resolve) => {
    execFile(bin, args, { timeout: timeoutMs, windowsHide: true, maxBuffer: 8 * 1024 * 1024 }, (error, stdout, stderr) => {
      const code = error ? (typeof error.code === "number" ? error.code : error.killed ? "timeout" : "error") : 0;
      resolve({
        ok: code === 0,
        code,
        stdout: String(stdout ?? ""),
        stderr: String(stderr ?? ""),
        output: tail(`${stdout ?? ""}${stderr ?? ""}`),
        error: error ? String(error.message ?? error) : "",
      });
    });
  });
}

/** Run one command on a host: argv -> POSIX-quoted remote command line. */
export async function runRemote(host, argv, options = {}) {
  if (!Array.isArray(argv) || argv.length === 0) {
    return { ok: false, code: "bad-input", output: "", error: "пустая команда" };
  }
  const remote = argv.map(shellQuote).join(" ");
  const result = await exec("ssh", sshArgs(host, remote), options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  return { ...result, command: `${host.user}@${host.host}: ${argv.join(" ")}` };
}

/** Copy one local file to a remote path. */
export async function copyFile(host, localFile, remotePath, options = {}) {
  if (!fs.existsSync(localFile)) return { ok: false, code: "missing", output: "", error: `нет файла: ${localFile}` };
  const result = await exec("scp", scpArgs(host, localFile, remotePath), options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  return { ...result, file: path.basename(localFile), remotePath };
}

/** Hash, size and name of every file under a local directory. */
export function listLocal(dir) {
  const out = [];
  const walk = (current, prefix) => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      if (entry.name === ".git" || entry.name === "node_modules") continue;
      const full = path.join(current, entry.name);
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(full, rel);
      else if (entry.isFile()) {
        const buffer = fs.readFileSync(full);
        out.push({ rel, size: buffer.length, hash: createHash("sha256").update(buffer).digest("hex") });
      }
    }
  };
  if (fs.existsSync(dir)) walk(dir, "");
  return out;
}
