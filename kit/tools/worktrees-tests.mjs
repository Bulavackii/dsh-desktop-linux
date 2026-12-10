import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createWorktree, listWorktrees, mergeWorktree, removeWorktree, worktreeSummary } from "../plugins/dsh-agent-extensions/lib/worktrees.js";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-worktrees-"));
const repo = path.join(root, "repo");

/**
 * Windows runners hand out both 8.3 short names (RUNNER~1) and long ones
 * (runneradmin) for the same directory, so a raw string compare is flaky.
 */
function resolveReal(value) {
  const resolved = path.resolve(value);
  if (process.platform !== "win32") return resolved;
  try {
    return fs.realpathSync.native(resolved);
  } catch {
    return resolved;
  }
}

function samePath(left, right) {
  const normalize = (value) => {
    const resolved = resolveReal(value);
    return process.platform === "win32" ? resolved.toLowerCase() : resolved;
  };
  return normalize(left) === normalize(right);
}
fs.mkdirSync(repo, { recursive: true });
const git = (...args) => execFileSync("git", args, { cwd: repo, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
git("init");
git("config", "user.name", "Test");
git("config", "user.email", "test@example.com");
fs.writeFileSync(path.join(repo, "README.md"), "# demo\n", "utf8");
git("add", "README.md");
git("commit", "-m", "init");

const created = createWorktree({ cwd: repo, slug: "feature-one" });
assert.equal(created.branch, "dsh/feature-one");
assert.ok(fs.existsSync(path.join(created.path, "README.md")));
let list = listWorktrees({ cwd: repo });
assert.ok(list.some((item) => item.id === "feature-one" && item.branch === "dsh/feature-one" && item.dirty === false));
assert.equal(git("status", "--porcelain"), "", "main worktree stays clean");

fs.writeFileSync(path.join(created.path, "dirty.txt"), "dirty\n", "utf8");
list = listWorktrees({ cwd: repo });
assert.equal(list.find((item) => item.id === "feature-one").dirty, true);
assert.throws(() => removeWorktree({ cwd: repo, id: "feature-one" }), /dirty/u);
const removed = removeWorktree({ cwd: repo, id: "feature-one", force: true });
assert.equal(removed.removed, true);
assert.equal(fs.existsSync(created.path), false);
assert.ok(git("show-ref", "--verify", "refs/heads/dsh/feature-one"), "branch is kept");

const summary = worktreeSummary({ cwd: repo });
assert.equal(summary.worktrees.length, 0);
assert.ok(summary.main);

const mergeMe = createWorktree({ cwd: repo, slug: "merge-me" });
fs.writeFileSync(path.join(mergeMe.path, "merged.txt"), "merged\n", "utf8");
execFileSync("git", ["add", "merged.txt"], { cwd: mergeMe.path, stdio: ["ignore", "pipe", "pipe"] });
execFileSync("git", ["commit", "-m", "merge me"], { cwd: mergeMe.path, stdio: ["ignore", "pipe", "pipe"] });
const merged = mergeWorktree({ cwd: repo, id: "merge-me" });
assert.equal(merged.branch, "dsh/merge-me");
assert.ok(fs.existsSync(path.join(repo, "merged.txt")));
assert.match(git("log", "-1", "--pretty=%s"), /merge dsh\/merge-me/u);
removeWorktree({ cwd: repo, id: "merge-me", force: true });

assert.throws(() => createWorktree({ cwd: repo, slug: "Bad Slug" }), /lowercase/u);
assert.throws(() => createWorktree({ cwd: repo, slug: "missing-base", base: "no-such-ref" }), /base ref/u);
const duplicate = createWorktree({ cwd: repo, slug: "duplicate" });
assert.throws(() => createWorktree({ cwd: repo, slug: "duplicate" }), /already exists/u);
removeWorktree({ cwd: repo, id: "duplicate", force: true });

const linked = path.join(root, "linked");
git("worktree", "add", "-b", "linked-main", linked);
const nested = createWorktree({ cwd: linked, slug: "from-linked" });
assert.ok(samePath(nested.repo, repo), "worktree is anchored to the main repo");
const worktreesRoot = path.join(resolveReal(repo), ".dsh", "worktrees") + path.sep;
const normalizeForPrefix = (value) => (process.platform === "win32" ? value.toLowerCase() : value);
assert.ok(
  normalizeForPrefix(resolveReal(nested.path)).startsWith(normalizeForPrefix(worktreesRoot)),
  "worktree lives under .dsh/worktrees",
);
removeWorktree({ cwd: linked, id: "from-linked", force: true });
assert.ok(duplicate);

fs.rmSync(root, { recursive: true, force: true });
console.log("worktrees tests: OK");
