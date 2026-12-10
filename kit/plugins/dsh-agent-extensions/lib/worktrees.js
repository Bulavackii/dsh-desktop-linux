/**
 * Safe git worktrees for project agents.
 *
 * One task = one branch + one working directory under `.dsh/worktrees/`.
 * `.dsh/worktrees/` is excluded through `.git/info/exclude` (never the user's
 * tracked .gitignore), so the main worktree stays clean.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const SLUG = /^[a-z0-9][a-z0-9-]{0,40}$/u;

function run(cwd, args, options = {}) {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    stdio: options.allowFailure ? ["ignore", "pipe", "pipe"] : ["ignore", "pipe", "pipe"],
    timeout: options.timeout ?? 30_000,
    windowsHide: true,
  }).trim();
}

function tryRun(cwd, args) {
  try { return run(cwd, args); } catch { return null; }
}

export function gitRoot(cwd) {
  if (!cwd) throw new Error("worktree: cwd is required");
  const root = tryRun(cwd, ["rev-parse", "--show-toplevel"]);
  if (!root) throw new Error(`worktree: not a git repository (${cwd})`);
  return path.resolve(root);
}

/**
 * Always anchor managed worktrees to the main worktree. Running from a linked
 * worktree must not create nested `.dsh/worktrees` inside it.
 */
export function repoRoot(cwd) {
  const current = gitRoot(cwd);
  const porcelain = tryRun(current, ["worktree", "list", "--porcelain"]) ?? "";
  const first = porcelain.split(/\r?\n/u).find((line) => line.startsWith("worktree "));
  return first ? path.resolve(first.slice("worktree ".length)) : current;
}

export function validateSlug(value) {
  const slug = String(value ?? "").trim();
  if (!SLUG.test(slug)) throw new Error("worktree: slug must be 1–41 chars, lowercase letters/digits/hyphen");
  return slug;
}

export function worktreesRoot(repo) {
  return path.join(repo, ".dsh", "worktrees");
}

function ensureExcluded(repo) {
  const exclude = path.join(repo, ".git", "info", "exclude");
  try {
    fs.mkdirSync(path.dirname(exclude), { recursive: true });
    const current = fs.existsSync(exclude) ? fs.readFileSync(exclude, "utf8") : "";
    if (!/^\.dsh\/worktrees\/?$/mu.test(current)) {
      fs.appendFileSync(exclude, `${current.endsWith("\n") || current.length === 0 ? "" : "\n"}.dsh/worktrees/\n`, "utf8");
    }
  } catch {
    /* best effort: a worktree inside .dsh is still usable */
  }
}

export function listWorktrees({ cwd }) {
  const repo = repoRoot(cwd);
  const output = run(repo, ["worktree", "list", "--porcelain"]);
  const records = [];
  let current = {};
  for (const line of output.split(/\r?\n/u)) {
    if (line === "") {
      if (current.path) records.push(current);
      current = {};
      continue;
    }
    const [key, ...rest] = line.split(" ");
    if (key === "worktree") current.path = rest.join(" ");
    else if (key === "HEAD") current.head = rest.join(" ");
    else if (key === "branch") current.branch = rest.join(" ").replace(/^refs\/heads\//u, "");
    else if (key === "detached") current.detached = true;
    else if (key === "locked") current.locked = true;
    else if (key === "prunable") current.prunable = true;
  }
  if (current.path) records.push(current);
  const root = worktreesRoot(repo);
  const insideManaged = (value) => {
    const relative = path.relative(root, path.resolve(value));
    return relative !== "" && !relative.startsWith("..") && !path.isAbsolute(relative);
  };
  return records
    .filter((record) => path.resolve(record.path) === path.resolve(repo) || insideManaged(record.path) || record.branch?.startsWith("dsh/"))
    .map((record) => {
      const recordPath = path.resolve(record.path);
      const isMain = recordPath === path.resolve(repo);
      const dirty = isMain ? null : (tryRun(recordPath, ["status", "--porcelain"]) ?? "").length > 0;
      return {
        id: path.basename(recordPath),
        path: recordPath,
        branch: record.branch ?? null,
        head: record.head ?? null,
        detached: record.detached === true,
        locked: record.locked === true,
        prunable: record.prunable === true,
        main: isMain,
        dirty,
        exists: fs.existsSync(record.path),
      };
    });
}

export function createWorktree({ cwd, slug, base }) {
  const repo = repoRoot(cwd);
  const name = validateSlug(slug);
  ensureExcluded(repo);
  const target = path.join(worktreesRoot(repo), name);
  if (fs.existsSync(target)) throw new Error(`worktree: path already exists: ${target}`);
  const baseRef = String(base ?? "HEAD").trim() || "HEAD";
  if (!tryRun(repo, ["rev-parse", "--verify", `${baseRef}^{commit}`])) throw new Error(`worktree: base ref not found: ${baseRef}`);
  const branch = `dsh/${name}`;
  const branchExists = tryRun(repo, ["show-ref", "--verify", "--quiet", `refs/heads/${branch}`]) !== null;
  fs.mkdirSync(path.dirname(target), { recursive: true });
  if (branchExists) run(repo, ["worktree", "add", target, branch]);
  else run(repo, ["worktree", "add", "-b", branch, target, baseRef]);
  return {
    id: name,
    path: target,
    branch,
    base: baseRef,
    repo,
    createdAt: new Date().toISOString(),
  };
}

export function removeWorktree({ cwd, id, force = false }) {
  const repo = repoRoot(cwd);
  const name = validateSlug(id);
  const target = path.join(worktreesRoot(repo), name);
  const record = listWorktrees({ cwd: repo }).find((item) => path.resolve(item.path) === path.resolve(target));
  if (!record) throw new Error(`worktree not found: ${name}`);
  if (record.dirty && !force) throw new Error(`worktree is dirty: ${name}; commit/stash or pass force=true`);
  if (record.locked && !force) throw new Error(`worktree is locked: ${name}`);
  if (fs.existsSync(target)) run(repo, ["worktree", "remove", ...(force ? ["--force"] : []), target]);
  run(repo, ["worktree", "prune"]);
  return { id: name, path: target, removed: true, branchKept: record.branch };
}

export function worktreeSummary({ cwd }) {
  const repo = repoRoot(cwd);
  const list = listWorktrees({ cwd: repo });
  return {
    repo,
    root: worktreesRoot(repo),
    worktrees: list.filter((item) => !item.main),
    main: list.find((item) => item.main) ?? null,
  };
}

/**
 * Merge one managed branch into the main worktree. Refuses a dirty main or
 * dirty source worktree. On conflict the merge is aborted, leaving the repo
 * exactly as before; the branch is preserved for manual resolution.
 */
export function mergeWorktree({ cwd, id }) {
  const repo = repoRoot(cwd);
  const name = validateSlug(id);
  const list = listWorktrees({ cwd: repo });
  const item = list.find((entry) => entry.id === name && !entry.main);
  if (!item) throw new Error(`worktree not found: ${name}`);
  if (item.branch == null) throw new Error(`worktree ${name} is detached; cannot merge`);
  if (item.dirty) throw new Error(`worktree ${name} has uncommitted changes`);
  if (tryRun(repo, ["status", "--porcelain"])) throw new Error("main worktree is dirty; commit or stash before merge");
  const branch = item.branch;
  try {
    run(repo, ["merge", "--no-ff", branch, "-m", `merge ${branch} (dsh worktree)`]);
  } catch (error) {
    tryRun(repo, ["merge", "--abort"]);
    const detail = error instanceof Error ? error.message.slice(0, 500) : String(error);
    throw new Error(`merge ${branch} failed and was aborted: ${detail}`);
  }
  return { repo, branch, commit: run(repo, ["rev-parse", "HEAD"]) };
}
