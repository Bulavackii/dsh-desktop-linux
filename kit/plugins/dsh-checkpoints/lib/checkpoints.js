/**
 * Safe workspace checkpoints.
 *
 * Git projects use an unreachable commit under refs/dsh-checkpoints/<id>
 * (tracked + untracked files) without moving HEAD. Non-git folders get a file
 * snapshot under ~/.dsh/checkpoints/<hash>/<id>/files, so checkpoint create no
 * longer fails with "not a git repository". Restore never deletes files that
 * appeared after the snapshot.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

function git(cwd, args, { allowFail = false } = {}) {
  const result = spawnSync("git", args, {
    cwd,
    encoding: "utf8",
    timeout: 20_000,
    windowsHide: true,
  });
  if (result.error) throw new Error(`git ${args[0]}: ${result.error.message}`);
  if (result.status !== 0 && !allowFail) {
    throw new Error(`git ${args.join(" ")}: ${(result.stderr || result.stdout || "").trim()}`);
  }
  return { ok: result.status === 0, status: result.status, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
}

export function repoRoot(cwd) {
  const result = git(cwd, ["rev-parse", "--show-toplevel"]);
  return result.stdout.trim();
}

function resolveRoot(cwd) {
  try {
    return { root: repoRoot(cwd), kind: "git" };
  } catch {
    return { root: path.resolve(cwd || process.cwd()), kind: "files" };
  }
}

function checkpointHome(home, root) {
  const digest = crypto.createHash("sha256").update(root.toLowerCase()).digest("hex").slice(0, 16);
  return path.join(home, "checkpoints", digest);
}

const FILE_SKIP = /(?:^|[\\/])(?:node_modules|\.git|\.dsh|dist|build|coverage|\.cache|vendor|\.next|target|\.ssh|\.aws|\.azure|\.gnupg)(?:[\\/]|$)|(?:^|[\\/])\.env(?:\.|$)|(?:^|[\\/])(?:\.npmrc|\.git-credentials|credentials)(?:[\\/]|$)|\.(?:pem|key|pfx|p12|kdbx)$/iu;
const FILE_LIMIT = 5000;
const BYTE_LIMIT = 200 * 1024 * 1024;
const RETENTION = 20;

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

function copyFiles(root, destination, files) {
  for (const rel of files) {
    const target = path.join(destination, rel);
    fs.mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 });
    fs.copyFileSync(path.join(root, rel), target);
  }
}

function pruneFileCheckpoints(home, root) {
  const directory = checkpointHome(home, root);
  if (!fs.existsSync(directory)) return;
  const entries = fs.readdirSync(directory)
    .filter((name) => /^cp-[^\\/]+$/u.test(name))
    .map((name) => {
      try {
        return { name, at: fs.statSync(path.join(directory, name)).mtimeMs };
      } catch {
        return null;
      }
    })
    .filter(Boolean)
    .sort((left, right) => right.at - left.at);
  for (const entry of entries.slice(RETENTION)) {
    try {
      fs.rmSync(path.join(directory, entry.name), { recursive: true, force: true });
    } catch {
      /* best effort */
    }
  }
}

function createFileCheckpoint({ cwd, label, home }) {
  const root = path.resolve(cwd || process.cwd());
  const id = `cp-${new Date().toISOString().replace(/[-:T.Z]/gu, "").slice(0, 14)}-${crypto.randomBytes(3).toString("hex")}`;
  const state = walkFiles(root);
  const parent = checkpointHome(home, root);
  const finalDirectory = path.join(parent, id);
  const temporary = path.join(parent, `${id}.tmp-${process.pid}-${crypto.randomBytes(3).toString("hex")}`);
  try {
    fs.mkdirSync(path.join(temporary, "files"), { recursive: true, mode: 0o700 });
    copyFiles(root, path.join(temporary, "files"), state.files);
    const meta = {
      id,
      kind: "files",
      label: String(label ?? ""),
      createdAt: new Date().toISOString(),
      repo: root,
      files: state.files.length,
      bytes: state.bytes,
      snapshot: path.join(finalDirectory, "files"),
      ref: null,
      commit: null,
      tree: null,
    };
    fs.writeFileSync(path.join(temporary, "meta.json"), `${JSON.stringify(meta, null, 2)}\n`, { mode: 0o600 });
    fs.renameSync(temporary, finalDirectory);
    pruneFileCheckpoints(home, root);
    return meta;
  } catch (error) {
    try {
      fs.rmSync(temporary, { recursive: true, force: true });
    } catch {
      /* best effort */
    }
    throw error;
  }
}

function listFileCheckpoints({ cwd, home }) {
  const root = path.resolve(cwd || process.cwd());
  const directory = checkpointHome(home, root);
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

export function createCheckpoint({ cwd, label = "", home = path.join(os.homedir(), ".dsh") }) {
  const resolved = resolveRoot(cwd);
  if (resolved.kind === "files") return createFileCheckpoint({ cwd, label, home });
  const root = resolved.root;
  const id = `cp-${new Date().toISOString().replace(/[-:T.Z]/gu, "").slice(0, 14)}-${crypto.randomBytes(3).toString("hex")}`;
  const hasHead = git(root, ["rev-parse", "--verify", "HEAD"], { allowFail: true }).ok;
  git(root, ["add", "-A"]);
  const tree = git(root, ["write-tree"]).stdout.trim();
  const message = `dsh checkpoint ${id}${label ? `: ${label}` : ""}`;
  const commitArgs = ["commit-tree", tree];
  if (hasHead) commitArgs.push("-p", "HEAD");
  commitArgs.push("-m", message);
  const commit = git(root, commitArgs).stdout.trim();
  git(root, ["update-ref", `refs/dsh-checkpoints/${id}`, commit]);
  if (hasHead) {
    git(root, ["reset"], { allowFail: true });
  } else {
    git(root, ["read-tree", "--empty"], { allowFail: true });
  }
  const meta = {
    id,
    kind: "git",
    label: String(label ?? ""),
    createdAt: new Date().toISOString(),
    repo: root,
    ref: `refs/dsh-checkpoints/${id}`,
    commit,
    tree,
    files: git(root, ["ls-tree", "-r", "--name-only", commit]).stdout.trim().split(/\r?\n/u).filter(Boolean).length,
  };
  const directory = checkpointHome(home, root);
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  fs.writeFileSync(path.join(directory, `${id}.json`), `${JSON.stringify(meta, null, 2)}\n`, { mode: 0o600 });
  return meta;
}

export function listCheckpoints({ cwd, home = path.join(os.homedir(), ".dsh") }) {
  const resolved = resolveRoot(cwd);
  if (resolved.kind === "files") {
    return listFileCheckpoints({ cwd, home }).sort((left, right) => String(right.createdAt).localeCompare(String(left.createdAt)));
  }
  const directory = checkpointHome(home, resolved.root);
  if (!fs.existsSync(directory)) return [];
  return fs
    .readdirSync(directory)
    .filter((name) => name.endsWith(".json"))
    .map((name) => {
      try {
        return JSON.parse(fs.readFileSync(path.join(directory, name), "utf8"));
      } catch {
        return null;
      }
    })
    .filter(Boolean)
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
}

export function restoreCheckpoint({ cwd, id, home = path.join(os.homedir(), ".dsh"), safety = true }) {
  const resolved = resolveRoot(cwd);
  if (resolved.kind === "files") {
    const list = listFileCheckpoints({ cwd, home });
    const meta = list.find((item) => item.id === id || item.id.startsWith(id));
    if (!meta) throw new Error(`checkpoint не найден: ${id}`);
    if (!meta.snapshot || !fs.existsSync(meta.snapshot)) throw new Error(`checkpoint snapshot не найден: ${meta.id}`);
    const before = safety ? createCheckpoint({ cwd, home, label: `before restore ${meta.id}` }) : null;
    const files = walkFiles(meta.snapshot).files;
    copyFiles(meta.snapshot, meta.repo, files);
    return { restored: meta, safety: before };
  }
  const root = resolved.root;
  const list = listCheckpoints({ cwd, home });
  const meta = list.find((item) => item.id === id || item.id.startsWith(id));
  if (!meta) throw new Error(`checkpoint не найден: ${id}`);
  const exists = git(root, ["rev-parse", "--verify", `${meta.ref}^{commit}`], { allowFail: true });
  if (!exists.ok) throw new Error(`git-ref ${meta.ref} потерян`);
  const before = safety ? createCheckpoint({ cwd, home, label: `before restore ${meta.id}` }) : null;
  git(root, ["checkout", meta.commit, "--", "."], { allowFail: false });
  return { restored: meta, safety: before };
}

export function deleteCheckpoint({ cwd, id, home = path.join(os.homedir(), ".dsh") }) {
  const resolved = resolveRoot(cwd);
  if (resolved.kind === "files") {
    const root = path.resolve(cwd || process.cwd());
    const list = listFileCheckpoints({ cwd, home });
    const meta = list.find((item) => item.id === id || item.id.startsWith(id));
    if (!meta) throw new Error(`checkpoint не найден: ${id}`);
    fs.rmSync(path.join(checkpointHome(home, root), meta.id), { recursive: true, force: true });
    return meta;
  }
  const root = resolved.root;
  const list = listCheckpoints({ cwd, home });
  const meta = list.find((item) => item.id === id || item.id.startsWith(id));
  if (!meta) throw new Error(`checkpoint не найден: ${id}`);
  git(root, ["update-ref", "-d", meta.ref], { allowFail: true });
  const file = path.join(checkpointHome(home, root), `${meta.id}.json`);
  fs.rmSync(file, { force: true });
  return meta;
}
