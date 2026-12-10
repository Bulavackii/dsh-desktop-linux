/**
 * dsh-github-review — tests.
 *
 * Hermetic: fixtures for pr/checks/comments/auth parsing, plus registration and
 * refusal contract checks that must never spawn `gh`. The optional live block
 * only probes the local `gh` installation (`gh --version`, `gh auth status`,
 * git remote parsing) — it makes no GitHub API calls and is skipped when gh is
 * unavailable.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import {
  LIMITS,
  byteLength,
  clampDiffBytes,
  formatBytes,
  normalizeChecks,
  normalizeConversationComments,
  normalizePullRequest,
  normalizeReviewComments,
  parseChecksText,
  parseGhAuthStatus,
  parseGitRemoteUrl,
  parsePrNumber,
  parseRepoFromPrUrl,
  parseRepoSpec,
  redactEnvironmentValues,
  redactSecrets,
  repoArgument,
  scrubOutput,
  summarizeReviews,
  truncateBytes,
  truncateChars,
  truncateDiff,
} from "../plugins/dsh-github-review/lib/normalize.js";
import * as ghLib from "../plugins/dsh-github-review/lib/gh.js";
import * as plugin from "../plugins/dsh-github-review/index.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const fixtures = path.join(here, "..", "plugins", "dsh-github-review", "test", "fixtures");
const fixtureJson = (name) => JSON.parse(fs.readFileSync(path.join(fixtures, name), "utf8"));
const fixtureText = (name) => fs.readFileSync(path.join(fixtures, name), "utf8");

/* ------------------------------------------------------------------ */
/* Identifiers and remotes                                            */
/* ------------------------------------------------------------------ */

const remotes = fixtureJson("remotes.json");
for (const entry of remotes) {
  const parsed = parseGitRemoteUrl(entry.url);
  if (entry.expected === null) {
    assert.equal(parsed, undefined, `remote should be rejected: ${JSON.stringify(entry.url)}`);
  } else {
    assert.ok(parsed, `remote should parse: ${entry.url}`);
    assert.equal(parsed.host, entry.expected.host, `host of ${entry.url}`);
    assert.equal(parsed.owner, entry.expected.owner, `owner of ${entry.url}`);
    assert.equal(parsed.name, entry.expected.name, `name of ${entry.url}`);
    assert.equal(parsed.slug, entry.expected.slug, `slug of ${entry.url}`);
    assert.equal(parsed.webUrl, `https://${entry.expected.host}/${entry.expected.slug}`);
  }
}

assert.equal(repoArgument(parseRepoSpec("Bulavackii/dsh-desktop-kit")), "Bulavackii/dsh-desktop-kit");
assert.equal(repoArgument(parseRepoSpec("ghe.example.com/team/repo")), "ghe.example.com/team/repo");
assert.equal(repoArgument(undefined), undefined);

for (const invalid of ["", "only-owner", "a/b/c/d", "a /b", "../x", "owner/na me", "a/b\nc", "-a/b"]) {
  assert.equal(parseRepoSpec(invalid), undefined, `repo spec should be rejected: ${JSON.stringify(invalid)}`);
}
assert.ok(parseRepoSpec("owner_1/repo.name-2"));

assert.equal(parsePrNumber(42), 42);
assert.equal(parsePrNumber("42"), 42);
assert.equal(parsePrNumber(" 7 "), 7);
for (const invalid of [0, -1, 1.5, "12abc", "abc", "", null, undefined, true, 999_999_999]) {
  assert.equal(parsePrNumber(invalid), undefined, `PR number should be rejected: ${JSON.stringify(invalid)}`);
}

const prUrl = parseRepoFromPrUrl("https://github.com/Bulavackii/dsh-desktop-kit/pull/42/files");
assert.ok(prUrl);
assert.equal(prUrl.number, 42);
assert.equal(prUrl.slug, "Bulavackii/dsh-desktop-kit");
assert.equal(parseRepoFromPrUrl("https://github.com/o/n/issues/42"), undefined);
assert.equal(parseRepoFromPrUrl("not a url"), undefined);

/* ------------------------------------------------------------------ */
/* gh auth status                                                     */
/* ------------------------------------------------------------------ */

const auth = parseGhAuthStatus(fixtureText("auth-status.txt"));
assert.equal(auth.authenticated, true);
assert.equal(auth.host, "github.com");
assert.equal(auth.accounts.length, 2);
assert.equal(auth.active.login, "Bulavackii");
assert.equal(auth.active.method, "keyring");
assert.ok(auth.active.scopes.includes("repo"));
assert.ok(auth.scopes.includes("workflow"));
assert.equal(auth.accounts[1].login, "bulavackii-bot");
assert.equal(auth.accounts[1].active, false);
assert.ok(!JSON.stringify(auth).includes("gho_"), "auth parse must not keep token values");

const anon = parseGhAuthStatus(fixtureText("auth-status-anon.txt"));
assert.equal(anon.authenticated, false);
assert.equal(anon.notLoggedIn, true);
assert.equal(anon.accounts.length, 0);

const legacyAuth = parseGhAuthStatus("  ✓ Logged in to github.com as octocat (oauth_token)\n  ✓ Git operations for github.com configured to use https protocol.");
assert.equal(legacyAuth.authenticated, true);
assert.equal(legacyAuth.active.login, "octocat");

/* ------------------------------------------------------------------ */
/* Pull request                                                       */
/* ------------------------------------------------------------------ */

const prJson = fixtureJson("pr-view.json");
const pr = normalizePullRequest(prJson);
assert.equal(pr.number, 42);
assert.equal(pr.title, "Add dsh-github-review host plugin");
assert.equal(pr.author, "pr-ci-dev");
assert.equal(pr.state, "OPEN");
assert.equal(pr.isDraft, false);
assert.equal(pr.base.branch, "main");
assert.equal(pr.head.branch, "feat/github-review");
assert.equal(pr.additions, 345);
assert.equal(pr.deletions, 67);
assert.equal(pr.changedFiles, 5);
assert.equal(pr.files.total, 5);
assert.equal(pr.files.truncated, false);
assert.equal(pr.files.items[0].path, "plugins/dsh-github-review/index.js");
assert.equal(pr.files.items[0].changeType, "ADDED");
assert.equal(pr.commits.total, 2);
assert.equal(pr.commits.items[0].shortOid, "c0ffee1");
assert.equal(pr.commits.items[0].author, "pr-ci-dev");
assert.equal(pr.reviewDecision, "APPROVED");
assert.equal(pr.mergeable, "MERGEABLE");
assert.deepEqual(pr.labels.map((label) => label.name), ["plugin", "dsh"]);
assert.equal(pr.body.empty, false);
assert.equal(pr.body.truncated, false);

const cappedPr = normalizePullRequest({
  ...prJson,
  files: Array.from({ length: LIMITS.files + 10 }, (_, index) => ({ path: `file-${index}.js`, additions: 1, deletions: 0 })),
  commits: Array.from({ length: LIMITS.commits + 5 }, (_, index) => ({ oid: `oid-${index}`, messageHeadline: `commit ${index}`, authors: [{ login: "u" }] })),
});
assert.equal(cappedPr.files.items.length, LIMITS.files);
assert.equal(cappedPr.files.truncated, true);
assert.equal(cappedPr.commits.items.length, LIMITS.commits);
assert.equal(cappedPr.commits.truncated, true);

const emptyPr = normalizePullRequest(null);
assert.equal(emptyPr.number, undefined);
assert.equal(emptyPr.body.empty, true);
assert.equal(emptyPr.files.total, 0);
assert.equal(emptyPr.changedFiles, 0);

const longBody = normalizePullRequest({ number: 1, body: "x".repeat(LIMITS.bodyChars + 100) });
assert.equal(longBody.body.truncated, true);
assert.equal(longBody.body.chars, LIMITS.bodyChars + 100);

/* ------------------------------------------------------------------ */
/* Checks                                                             */
/* ------------------------------------------------------------------ */

const checks = normalizeChecks(fixtureJson("checks-json.json"));
assert.equal(checks.total, 5);
assert.deepEqual(checks.summary, { pass: 1, fail: 1, pending: 1, skipping: 2, cancel: 0, unknown: 0 });
assert.equal(checks.failed.length, 1);
assert.equal(checks.failed[0].name, "test (18.x)");
assert.equal(checks.failed[0].description, "2 tests failed");
assert.ok(checks.failed[0].link.includes("runs/1002"));
assert.equal(checks.pending.length, 1);
assert.equal(checks.pending[0].name, "lint");
assert.equal(checks.truncated, false);

const unknownBucket = normalizeChecks([{ name: "future-check", state: "SOMETHING_NEW" }]);
assert.equal(unknownBucket.summary.unknown, 1);
assert.equal(unknownBucket.items[0].bucket, "unknown");

const rollup = normalizeChecks(fixtureJson("checks-rollup.json"));
assert.equal(rollup.total, 4);
assert.deepEqual(rollup.summary, { pass: 1, fail: 2, pending: 1, skipping: 0, cancel: 0, unknown: 0 });
assert.deepEqual(rollup.failed.map((item) => item.name).sort(), ["ci/circleci: deploy", "test (18.x)"]);
assert.equal(rollup.items.find((item) => item.name === "ci/circleci: deploy").state, "FAILURE");
assert.equal(rollup.items.find((item) => item.name === "e2e").bucket, "pending");
assert.equal(normalizeChecks([]).total, 0);

const textRows = parseChecksText(fixtureText("checks-text.txt"));
assert.equal(textRows.length, 4);
assert.equal(textRows[0].name, "build");
assert.equal(textRows[0].bucket, "pass");
assert.ok(textRows[0].link.includes("runs/1001"));
assert.equal(textRows[1].name, "test (18.x)");
assert.equal(textRows[1].bucket, "fail");
assert.equal(textRows[1].description, "2 tests failed");
assert.equal(textRows[2].name, "lint");
assert.equal(textRows[2].bucket, "pending");
assert.equal(textRows[3].bucket, "skipping");
assert.equal(textRows[3].description, "skipped: draft");
const textChecks = normalizeChecks(textRows);
assert.deepEqual(textChecks.summary, { pass: 1, fail: 1, pending: 1, skipping: 1, cancel: 0, unknown: 0 });

const spaceRows = parseChecksText("build   pass   1m2s   https://example.test/run/1");
assert.equal(spaceRows.length, 1);
assert.equal(spaceRows[0].name, "build");
assert.equal(spaceRows[0].bucket, "pass");
assert.equal(spaceRows[0].description, "");
assert.deepEqual(parseChecksText("no checks reported on the 'main' branch"), []);

/* ------------------------------------------------------------------ */
/* Reviews, conversation, inline threads                              */
/* ------------------------------------------------------------------ */

const reviews = summarizeReviews(fixtureJson("reviews.json"));
assert.equal(reviews.total, 3);
assert.deepEqual(reviews.byState, {
  APPROVED: 1,
  CHANGES_REQUESTED: 1,
  COMMENTED: 1,
  DISMISSED: 0,
  PENDING: 0,
  OTHER: 0,
});
assert.equal(reviews.blocking.length, 1);
assert.equal(reviews.blocking[0].author, "reviewer1");
assert.match(reviews.blocking[0].body, /timeout/u);
assert.equal(reviews.latestByAuthor.length, 3);

const resolvedByLaterApproval = summarizeReviews([
  { author: { login: "alice" }, state: "CHANGES_REQUESTED", body: "fix", submittedAt: "2026-01-01T10:00:00Z" },
  { author: { login: "alice" }, state: "APPROVED", body: "", submittedAt: "2026-01-02T10:00:00Z" },
]);
assert.equal(resolvedByLaterApproval.blocking.length, 0, "later approval clears the blocking review");

const conversation = normalizeConversationComments(fixtureJson("comments-conversation.json"));
assert.equal(conversation.total, 3);
assert.equal(conversation.truncated, false);
assert.equal(conversation.items[0].author, "reviewer2");
assert.match(conversation.items[0].body, /diff cap/u);

const threads = normalizeReviewComments(fixtureJson("comments-rest.json"));
assert.equal(threads.total, 4);
assert.equal(threads.threadCount, 3);
assert.equal(threads.replies, 1);
assert.equal(threads.resolvedKnown, false);
assert.equal(threads.truncated, false);
const rootThread = threads.threads.find((thread) => thread.id === 1001);
assert.ok(rootThread);
assert.equal(rootThread.path, "plugins/dsh-github-review/lib/gh.js");
assert.equal(rootThread.line, 214);
assert.equal(rootThread.replies.length, 1);
assert.equal(rootThread.replies[0].author, "pr-ci-dev");
const orphan = threads.threads.find((thread) => thread.id === 1004);
assert.ok(orphan, "reply with unknown parent becomes a root thread");
assert.equal(orphan.line, 31, "line falls back to original_line");
assert.match(orphan.body, /Typo/u);
assert.equal(threads.byFile.length, 3);

const manyThreads = normalizeReviewComments(
  Array.from({ length: LIMITS.threads + 5 }, (_, index) => ({ id: index + 1, path: `f${index}.js`, line: 1, body: "x", user: { login: "u" } })),
);
assert.equal(manyThreads.threadCount, LIMITS.threads + 5);
assert.equal(manyThreads.threads.length, LIMITS.threads);
assert.equal(manyThreads.truncated, true);

/* ------------------------------------------------------------------ */
/* Byte caps and redaction                                            */
/* ------------------------------------------------------------------ */

assert.deepEqual(truncateChars("hello", 10), { text: "hello", truncated: false, chars: 5 });
const long = truncateChars("abcdef", 3);
assert.equal(long.text, "abc…");
assert.equal(long.truncated, true);
assert.equal(long.chars, 6);

assert.equal(clampDiffBytes(undefined), LIMITS.diffBytes);
assert.equal(clampDiffBytes(0), LIMITS.diffBytes);
assert.equal(clampDiffBytes(1), LIMITS.minDiffBytes);
assert.equal(clampDiffBytes(10 * 1024 * 1024), LIMITS.maxDiffBytes);
assert.equal(clampDiffBytes(12345), 12345);
assert.equal(clampDiffBytes(120), LIMITS.minDiffBytes, "truncateDiff clamps tiny budgets to the 4 KiB floor");
assert.equal(formatBytes(999), "999 B");
assert.equal(formatBytes(2048), "2.0 KiB");

const patch = fixtureText("diff.patch");
const whole = truncateDiff(patch, LIMITS.diffBytes);
assert.equal(whole.truncated, false);
assert.equal(whole.text, patch);
assert.equal(whole.bytes, byteLength(patch));

const cut = truncateBytes(patch, 120);
assert.equal(cut.truncated, true);
assert.equal(cut.bytes, byteLength(patch));
assert.ok(cut.shownBytes <= 120);
assert.ok(patch.startsWith(cut.text), "truncated diff is a prefix of the original");
assert.ok(!cut.text.includes("\uFFFD"), "byte cut must not produce replacement characters");

const multibyte = "Привет, мир!\n".repeat(40);
const multibyteCut = truncateBytes(multibyte, 50);
assert.ok(multibyteCut.truncated);
assert.ok(multibyteCut.shownBytes <= 50);
assert.ok(!multibyteCut.text.includes("\uFFFD"));

assert.equal(truncateBytes("short", 100).truncated, false);

const secretText = [
  "token=ghp_abcdefghijklmnopqrstuvwxyz0123456789",
  "Authorization: Bearer abcdef0123456789",
  "postgres://user:p%40ss@db.example.com/app",
  "API_KEY=super-secret-value",
  "jwt eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcdefghijklmnop",
  "-----BEGIN RSA PRIVATE KEY-----",
  "MIIEowIBAAKCAQEA",
  "-----END RSA PRIVATE KEY-----",
].join("\n");
const redacted = redactSecrets(secretText);
assert.ok(!redacted.includes("ghp_"));
assert.ok(!redacted.includes("p%40ss"));
assert.ok(redacted.includes("[REDACTED:GITHUB_TOKEN]"));
assert.ok(redacted.includes("[REDACTED:PRIVATE_KEY]"));
assert.ok(!/\bAPI_KEY=super-secret-value/u.test(redacted));

const envScrubbed = redactEnvironmentValues("GH_TOKEN=super-secret-env-token used", { GH_TOKEN: "super-secret-env-token" });
assert.ok(!envScrubbed.includes("super-secret-env-token"));
assert.ok(envScrubbed.includes("[REDACTED:ENV]"));
assert.equal(redactEnvironmentValues("short", { GH_TOKEN: "abc" }), "short", "short env values are not touched");

const scrubbed = scrubOutput("\u001B[31mgh: not logged in\u001B[0m ghp_abcdefghijklmnopqrstuvwxyz0123456789", {});
assert.ok(!scrubbed.includes("\u001B["));
assert.ok(!scrubbed.includes("ghp_"));
assert.match(scrubbed, /not logged in/u);

/* ------------------------------------------------------------------ */
/* Process runner: argv safety, timeout, byte cap                     */
/* ------------------------------------------------------------------ */

if (process.platform !== "win32" || spawnSync("node", ["--version"], { encoding: "utf8" }).status === 0) {
  const echo = ghLib.runProcessSync("node", ["-e", "console.log(process.argv.slice(1).join('|'))", "a;b", "$(danger)", "`tick`"], {
    cwd: process.cwd(),
    timeoutMs: 10_000,
  });
  assert.equal(echo.ok, true);
  assert.equal(echo.stdout.trim(), "a;b|$(danger)|`tick`", "argv is passed verbatim, no shell interpolation");

  const failing = ghLib.runProcessSync("node", ["-e", "process.exit(3)"], { cwd: process.cwd(), timeoutMs: 10_000 });
  assert.equal(failing.ok, false);
  assert.equal(failing.status, 3);

  const missingBinary = ghLib.runProcessSync("dsh-gh-review-missing-binary", ["--version"], { cwd: process.cwd(), timeoutMs: 5_000 });
  assert.equal(missingBinary.ok, false);
  assert.equal(missingBinary.missing, true);
}

const smallStream = await ghLib.runProcessStream("node", ["-e", "process.stdout.write('x'.repeat(40))"], { cwd: process.cwd(), maxBytes: 100, timeoutMs: 10_000 });
assert.equal(smallStream.ok, true);
assert.equal(smallStream.truncated, false);
assert.equal(smallStream.stdout.length, 40);

const cappedStream = await ghLib.runProcessStream("node", ["-e", "process.stdout.write('x'.repeat(5000))"], { cwd: process.cwd(), maxBytes: 100, timeoutMs: 10_000 });
assert.equal(cappedStream.truncated, true);
assert.ok(Buffer.byteLength(cappedStream.stdout, "utf8") <= 100, "stream keeps at most maxBytes");

/* ------------------------------------------------------------------ */
/* Error classification and repository detection                      */
/* ------------------------------------------------------------------ */

assert.equal(ghLib.classifyGhError({ missing: true }).code, "gh-missing");
assert.equal(ghLib.classifyGhError({ code: "timeout" }).code, "timeout");
assert.equal(ghLib.classifyGhError({ stderr: "You are not logged into any GitHub hosts." }).code, "not-authenticated");
assert.equal(ghLib.classifyGhError({ stderr: "no pull requests found for branch \"main\"" }).code, "no-pr");
assert.equal(ghLib.classifyGhError({ stderr: "Could not resolve to a Repository with the name 'o/n'." }).code, "repo-not-found");
assert.equal(ghLib.classifyGhError({ stderr: "API rate limit exceeded" }).code, "rate-limited");
assert.equal(ghLib.classifyGhError({ stderr: "boom" }).code, "gh-failed");

const missingCwd = ghLib.detectRepo({ cwd: path.join(os.tmpdir(), `dsh-github-review-missing-${process.pid}`) });
assert.ok(missingCwd.error, "missing cwd is reported instead of spawned");
assert.equal(missingCwd.repo, null);

const gitAvailable = (() => {
  const probe = spawnSync("git", ["--version"], { encoding: "utf8", windowsHide: true });
  return !probe.error && probe.status === 0;
})();

if (gitAvailable) {
  const repoDir = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-github-review-repo-"));
  try {
    const run = (args) => spawnSync("git", args, { cwd: repoDir, encoding: "utf8", windowsHide: true });
    assert.equal(run(["init", "-q"]).status, 0, "git init works");
    assert.equal(run(["remote", "add", "origin", "https://github.com/example/example.git"]).status, 0);
    const detected = ghLib.detectRepo({ cwd: repoDir });
    assert.ok(detected.repo, "remote is detected without network");
    assert.equal(detected.repo.slug, "example/example");
    assert.equal(detected.source, "git-remote");
    assert.ok(detected.root, "git root is detected");
  } finally {
    fs.rmSync(repoDir, { recursive: true, force: true });
  }
} else {
  console.log("github-review tests: git not available — repository-detection test skipped");
}

/* ------------------------------------------------------------------ */
/* Tool registration and mutation-refusal contract                    */
/* ------------------------------------------------------------------ */

assert.deepEqual(plugin.inject, ["tools"]);
assert.equal(typeof plugin.apply, "function");

const registered = [];
plugin.apply({ tools: { register: (tool) => registered.push(tool) }, logger: { info() {} } });
assert.equal(registered.length, 1, "apply registers exactly one tool");
const [tool] = registered;
assert.equal(tool.name, "github_review");
assert.equal(tool.parameters.required[0], "action");
assert.deepEqual([...tool.parameters.properties.action.enum].sort(), ["checks", "comment", "comments", "diff", "pr", "status"]);
assert.equal(tool.parameters.properties.confirm.type, "boolean");
assert.equal(tool.parameters.additionalProperties, false);
assert.equal(typeof tool.execute, "function");
assert.equal(typeof tool.output.render, "function");
assert.ok(tool.timeoutMs >= 30_000 && tool.timeoutMs <= 120_000);

const rendered = tool.output.render({ action: "pr" }, { text: "y".repeat(30_000) });
assert.equal(rendered[0].type, "text");
assert.ok(rendered[0].text.length <= 24_000, "regular render is truncated");
const renderedDiff = tool.output.render({ action: "diff" }, { text: "z".repeat(80_000) });
assert.ok(renderedDiff[0].text.length <= 48_000, "diff render has a larger but finite cap");

const refusals = [
  { action: "comment", pr: 12, body: "Looks fine" },
  { action: "comment", confirm: true, body: "Looks fine" },
  { action: "comment", confirm: true, pr: 12 },
  { action: "comment", confirm: "true", pr: 12, body: "Looks fine" },
  { action: "comment", confirm: true, pr: "12abc", body: "Looks fine" },
  { action: "comment", confirm: true, pr: 0, body: "Looks fine" },
];
for (const payload of refusals) {
  const result = await tool.execute(payload, {});
  assert.equal(result.ok, false, `comment must be refused: ${JSON.stringify(payload)}`);
  assert.equal(result.code, "confirmation-required");
  assert.match(result.text, /отказ/u);
}

for (const action of ["merge", "close", "force-push", "rebase"]) {
  const result = await tool.execute({ action, pr: 12 }, {});
  assert.equal(result.ok, false);
  assert.equal(result.code, "unsupported-action");
  assert.match(result.text, /не поддерживается/u);
}

const unknown = await tool.execute({ action: "banana" }, {});
assert.equal(unknown.ok, false);
assert.equal(unknown.code, "unknown-action");
assert.match(unknown.text, /status, pr, checks, comments, diff, comment/u);

const badCwd = await tool.execute({ action: "status", cwd: path.join(os.tmpdir(), `dsh-github-review-absent-${process.pid}`) }, {});
assert.equal(badCwd.ok, false);
assert.equal(badCwd.code, "bad-cwd");

const badRepo = await tool.execute({ action: "pr", repo: "../escape", cwd: here }, {});
assert.equal(badRepo.ok, false);
assert.equal(badRepo.code, "bad-repo");

const badRepoStatus = await tool.execute({ action: "status", repo: "../escape", cwd: here }, {});
assert.equal(badRepoStatus.ok, false);
assert.match(badRepoStatus.text, /некорректный repo/u);
assert.equal(badRepoStatus.repository, null);

/* ------------------------------------------------------------------ */
/* Optional live local probe (no GitHub API requests)                  */
/* ------------------------------------------------------------------ */

const ghVersion = ghLib.ghVersion();
if (!ghVersion.installed) {
  const status = await tool.execute({ action: "status", cwd: process.cwd() }, {});
  assert.equal(status.gh.installed, false);
  assert.match(status.text, /не установлен/u);
  console.log("github-review tests: OK · gh CLI not available — live status checks skipped");
} else {
  const authStatus = ghLib.ghAuth();
  const status = await tool.execute({ action: "status", cwd: process.cwd() }, {});
  assert.equal(status.action, "status");
  assert.equal(status.gh.installed, true);
  assert.match(status.text, /gh: установлен/u);
  if (authStatus.authenticated) {
    assert.equal(status.auth.authenticated, true);
    assert.equal(typeof status.auth.active?.login, "string");
    assert.match(status.text, /Авторизация: да/u);
  } else {
    assert.equal(status.auth.authenticated, false);
    assert.match(status.text, /gh auth login/u);
  }
  if (status.repository) {
    assert.match(status.repository.slug, /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/u);
  }
  console.log(
    `github-review tests: OK · live gh ${ghVersion.version ?? "installed"} · authenticated=${authStatus.authenticated} · repo=${status.repository?.slug ?? "not detected"}`,
  );
}
