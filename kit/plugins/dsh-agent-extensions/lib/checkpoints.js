/**
 * Safe git checkpoints for agent extensions.
 *
 * Unlike a normal `git add`, this builds a tree through a temporary index, so
 * the user's staged changes and HEAD stay untouched. Restore uses
 * `git restore --source=<commit> --worktree -- .`: it restores tracked files
 * from the snapshot but never deletes files created later.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { scanTextForSecrets } from "../../dsh-guardrails/lib/secrets.js";

function git(cwd, args, env, allowFail = false) {
  const result = spawnSync("git", args, {
    cwd,
    encoding: "utf8",
    timeout: 30_000,
    windowsHide: true,
    env: { ...process.env, ...(env ?? {}) },
  });
  if (result.error) throw new Error(`git ${args[0]}: ${result.error.message}`);
  if (result.status !== 0 && !allowFail) {
    throw new Error(`git ${args.join(" ")}: ${(result.stderr || result.stdout || "").trim()}`);
  }
  return { ok: result.status === 0, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
}

export function repoRoot(cwd) {
  return git(cwd, ["rev-parse", "--show-toplevel"]).stdout.trim();
}

function homeDirectory(home) {
  return home || process.env.DSH_HOME || path.join(os.homedir(), ".dsh");
}

function digestOf(root) {
  return crypto.createHash("sha256").update(String(root).toLowerCase()).digest("hex").slice(0, 16);
}

function checkpointDir(root, home) {
  return path.join(homeDirectory(home), "agent-extensions", "checkpoints", digestOf(root));
}

function fileCheckpointDir(root, home) {
  return path.join(homeDirectory(home), "agent-extensions", "file-checkpoints", digestOf(root));
}

const FILE_SKIP = /(?:^|[\\/])(?:node_modules|\.git|\.dsh|dist|build|coverage|\.cache|vendor|\.next|target|\.ssh|\.aws|\.azure|\.gnupg)(?:[\\/]|$)|(?:^|[\\/])\.env(?:\.|$)|(?:^|[\\/])(?:\.npmrc|\.git-credentials|credentials)(?:[\\/]|$)|\.(?:pem|key|pfx|p12|kdbx)$/iu;
const FILE_LIMIT = 5000;
const BYTE_LIMIT = 200 * 1024 * 1024;
const SECRET_SCAN_BYTES = 512 * 1024;
const RETENTION = 20;

function resolveRoot(cwd) {
  try {
    return { root: repoRoot(cwd), kind: "git" };
  } catch {
    return { root: path.resolve(cwd || process.cwd()), kind: "files" };
  }
}

function walkFiles(root, relative = "", state = { files: [], bytes: 0 }) {
  const directory = path.join(root, relative);
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const rel = relative ? path.join(relative, entry.name) : entry.name;
    if (FILE_SKIP.test(rel)) continue;
    const full = path.join(root, rel);
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) {
      walkFiles(root, rel, state);
      continue;
    }
    if (!entry.isFile()) continue;
    const size = fs.statSync(full).size;
    state.files.push(rel);
    state.bytes += size;
    if (state.files.length > FILE_LIMIT) throw new Error(`checkpoint: больше ${FILE_LIMIT} файлов; укажите меньшую папку`);
    if (state.bytes > BYTE_LIMIT) throw new Error(`checkpoint: больше ${Math.round(BYTE_LIMIT / 1024 / 1024)} МБ; укажите меньшую папку`);
  }
  return state;
}

function copyFiles(root, destination, files, { scanSecrets = false } = {}) {
  const skipped = [];
  for (const rel of files) {
    const source = path.join(root, rel);
    if (scanSecrets) {
      try {
        if (fs.statSync(source).size <= SECRET_SCAN_BYTES) {
          const text = fs.readFileSync(source, "utf8");
          if (scanTextForSecrets(text, { maxFindings: 1 }).length > 0) {
            skipped.push(rel);
            continue;
          }
        }
      } catch {
        skipped.push(rel);
        continue;
      }
    }
    const target = path.join(destination, rel);
    fs.mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 });
    fs.copyFileSync(source, target);
  }
  return { skipped };
}

function createFileCheckpoint({ cwd, label, home }) {
  const root = path.resolve(cwd || process.cwd());
  const id = `cp-${new Date().toISOString().replace(/[-:T.Z]/gu, "").slice(0, 14)}-${crypto.randomBytes(3).toString("hex")}`;
  const state = walkFiles(root);
  const parent = fileCheckpointDir(root, home);
  const finalDirectory = path.join(parent, id);
  const temporary = path.join(parent, `${id}.tmp-${process.pid}-${crypto.randomBytes(3).toString("hex")}`);
  let copied;
  try {
    fs.mkdirSync(path.join(temporary, "files"), { recursive: true, mode: 0o700 });
    copied = copyFiles(root, path.join(temporary, "files"), state.files, { scanSecrets: true });
    const meta = {
      id,
      kind: "files",
      label: String(label ?? ""),
      createdAt: new Date().toISOString(),
      root,
      files: state.files.length - copied.skipped.length,
      skippedSecrets: copied.skipped.length,
      bytes: state.bytes,
      snapshot: path.join(finalDirectory, "files"),
    };
    fs.writeFileSync(path.join(temporary, "meta.json"), `${JSON.stringify(meta, null, 2)}\n`, { mode: 0o600 });
    fs.renameSync(temporary, finalDirectory);
    pruneFileCheckpoints(root, home);
    return meta;
  } catch (error) {
    try { fs.rmSync(temporary, { recursive: true, force: true }); } catch { /* best effort */ }
    throw error;
  }
}

function pruneFileCheckpoints(root, home) {
  const directory = fileCheckpointDir(root, home);
  if (!fs.existsSync(directory)) return;
  const entries = fs.readdirSync(directory)
    .filter((name) => /^cp-[^\\/]+$/u.test(name))
    .map((name) => {
      try { return { name, at: fs.statSync(path.join(directory, name)).mtimeMs }; } catch { return null; }
    })
    .filter(Boolean)
    .sort((left, right) => right.at - left.at);
  for (const entry of entries.slice(RETENTION)) {
    try { fs.rmSync(path.join(directory, entry.name), { recursive: true, force: true }); } catch { /* best effort */ }
  }
}

function listFileCheckpoints(root, home) {
  const directory = fileCheckpointDir(root, home);
  if (!fs.existsSync(directory)) return [];
  return fs.readdirSync(directory)
    .filter((name) => /^cp-[^\\/]+$/u.test(name))
    .map((name) => {
      try {
        return JSON.parse(fs.readFileSync(path.join(directory, name, "meta.json"), "utf8"));
      } catch {
        return null;
      }
    })
    .filter(Boolean);
}

function restoreFileCheckpoint(checkpoint) {
  const snapshot = checkpoint.snapshot;
  if (!snapshot || !fs.existsSync(snapshot)) throw new Error(`checkpoint snapshot not found: ${checkpoint.id}`);
  const files = walkFiles(snapshot).files;
  copyFiles(snapshot, checkpoint.root, files);
  return checkpoint;
}


export function createCheckpoint({ cwd, label = "", home } = {}) {
  const resolved = resolveRoot(cwd);
  if (resolved.kind === "files") return createFileCheckpoint({ cwd, label, home });
  const root = resolved.root;
  const id = `cp-${new Date().toISOString().replace(/[-:T.Z]/gu, "").slice(0, 14)}-${crypto.randomBytes(3).toString("hex")}`;
  const indexPath = path.join(os.tmpdir(), `dsh-agent-extensions-index-${process.pid}-${Date.now()}`);
  const env = { GIT_INDEX_FILE: indexPath };
  try {
    const hasHead = git(root, ["rev-parse", "--verify", "HEAD"], env, true).ok;
    if (hasHead) git(root, ["read-tree", "HEAD"], env);
    else git(root, ["read-tree", "--empty"], env);
    git(root, ["add", "-A"], env);
    const tree = git(root, ["write-tree"], env).stdout.trim();
    const message = `dsh agent checkpoint ${id}${label ? `: ${label}` : ""}`;
    const args = ["commit-tree", tree];
    if (hasHead) args.push("-p", "HEAD");
    args.push("-m", message);
    const commit = git(root, args, env).stdout.trim();
    git(root, ["update-ref", `refs/dsh-agent-extensions/${id}`, commit], env);
    const meta = {
      id,
      kind: "git",
      label: String(label ?? ""),
      createdAt: new Date().toISOString(),
      repo: root,
      commit,
      tree,
      files: git(root, ["ls-tree", "-r", "--name-only", commit], env).stdout.trim().split(/\r?\n/u).filter(Boolean).length,
    };
    const directory = checkpointDir(root, home);
    fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
    fs.writeFileSync(path.join(directory, `${id}.json`), `${JSON.stringify(meta, null, 2)}\n`, { mode: 0o600 });
    return meta;
  } finally {
    try { fs.rmSync(indexPath, { force: true }); } catch { /* best effort */ }
  }
}

export function listCheckpoints({ cwd, home } = {}) {
  const resolved = resolveRoot(cwd);
  const root = resolved.root;
  if (resolved.kind === "files") return listFileCheckpoints(root, home).sort((left, right) => String(right.createdAt).localeCompare(String(left.createdAt)));
  const directory = checkpointDir(root, home);
  if (!fs.existsSync(directory)) return [];
  return fs
    .readdirSync(directory)
    .filter((name) => /^cp-.*\.json$/u.test(name))
    .map((name) => {
      try {
        return JSON.parse(fs.readFileSync(path.join(directory, name), "utf8"));
      } catch {
        return null;
      }
    })
    .filter(Boolean)
    .sort((left, right) => String(right.createdAt).localeCompare(String(left.createdAt)));
}

export function restoreCheckpoint({ cwd, id, home } = {}) {
  const resolved = resolveRoot(cwd);
  if (resolved.kind === "files") {
    const checkpoint = listFileCheckpoints(resolved.root, home).find((item) => item.id === id);
    if (!checkpoint) throw new Error(`checkpoint not found: ${id}`);
    return restoreFileCheckpoint(checkpoint);
  }
  const root = resolved.root;
  const checkpoints = listCheckpoints({ cwd: root, home });
  const checkpoint = checkpoints.find((item) => item.id === id);
  if (!checkpoint) throw new Error(`checkpoint not found: ${id}`);
  git(root, ["restore", "--source", checkpoint.commit, "--worktree", "--", "."]);
  return checkpoint;
}
