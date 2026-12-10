/**
 * Self-contained tests for dsh-guardrails.
 *
 * Run from the plugin directory:
 *   node tools/guardrails-tests.mjs
 *
 * The suite covers the pure policy/secret/scan functions, redaction, and the
 * exact event decision shapes through `apply()` with a fake Cordis context.
 * It needs no kit installation and no DSH runtime; `git` is used only for one
 * optional `git diff --check` test and skipped when unavailable.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  SECRET_RULES,
  maskSecret,
  redactText,
  scanTextForSecrets,
  shannonEntropy,
} from "../lib/secrets.js";
import {
  DEFAULT_COMMAND_RULES,
  dshHome,
  evaluateCommand,
  killSwitchActive,
  loadPolicy,
  matchProtectedPath,
  normalizePolicy,
  policyPath,
} from "../lib/policy.js";
import { resolveLimits, runGitDiffCheck, scanProject } from "../lib/scan.js";
import { createGuard } from "../lib/hooks.js";
import { classifyConsequence, createRuntimeState } from "../lib/runtime.js";
import { apply, inject } from "../index.js";

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-guardrails-test-"));
let passed = 0;
const failures = [];

async function run(name, body) {
  try {
    await body();
    passed += 1;
    console.log(`ok ${passed} - ${name}`);
  } catch (error) {
    failures.push({ name, error });
    console.error(`FAIL - ${name}`);
    console.error(error?.stack ?? String(error));
  }
}

function writeFile(root, relative, content) {
  const absolute = path.join(root, relative);
  fs.mkdirSync(path.dirname(absolute), { recursive: true });
  fs.writeFileSync(absolute, content);
}

function makeHome(name) {
  const directory = path.join(tmpRoot, name);
  fs.mkdirSync(directory, { recursive: true });
  return directory;
}

function baseEnv(dshHomeDir) {
  return { USERPROFILE: path.join(tmpRoot, "user"), HOME: path.join(tmpRoot, "user"), DSH_HOME: dshHomeDir };
}

async function withProcessEnv(overrides, body) {
  const saved = new Map();
  for (const [key, value] of Object.entries(overrides)) {
    saved.set(key, process.env[key]);
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  try {
    return await body();
  } finally {
    for (const [key, value] of saved) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

/* ------------------------------------------------------------------ */
/* Fixture secrets                                                    */
/* ------------------------------------------------------------------ */

const AWS_ACCESS = "AKIA" + "IOSFODNN7EXAMPLE";
const AWS_SECRET = "wJalrXUtnFEMI/" + "K7MDENG/bPxRfiCYEXAMPLEKEY";
const GITHUB_TOKEN = "ghp_" + "A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8";
const OPENAI_TOKEN = "sk-proj-" + "AbCdEfGhIjKlMnOpQrStUvWxYz0123456789abcd";
const ANTHROPIC_TOKEN = "sk-ant-api03-" + "AbCdEfGhIjKlMnOpQrStUvWxYz012345678";
const DEEPSEEK_TOKEN = "sk-" + "0123456789abcdef0123456789abcdef";
const GENERIC_SECRET = "Zx9Qw8Er7Ty6Ui5Op4As3Df2Gh1Jk0Lm";
const PRIVATE_KEY_BLOCK =
  "-----BEGIN RSA PRIVATE KEY-----\n" +
  "MIIEowIBAAKCAQEA0123456789abcdef0123456789abcdef0123456789\n" +
  "-----END RSA PRIVATE KEY-----\n";

const projectDir = path.join(tmpRoot, "project");
writeFile(projectDir, "app.js", "export const port = 3000;\nconst label = 'guardrails fixture';\n");
writeFile(
  projectDir,
  ".env",
  [
    `AWS_ACCESS_KEY_ID=${AWS_ACCESS}`,
    `AWS_SECRET_ACCESS_KEY=${AWS_SECRET}`,
    `GITHUB_TOKEN=${GITHUB_TOKEN}`,
    `OPENAI_API_KEY=${OPENAI_TOKEN}`,
    `ANTHROPIC_API_KEY=${ANTHROPIC_TOKEN}`,
    `DEEPSEEK_API_KEY=${DEEPSEEK_TOKEN}`,
    `GENERIC_SECRET=${GENERIC_SECRET}`,
    "",
  ].join("\n"),
);
writeFile(projectDir, ".env.example", `AWS_ACCESS_KEY_ID=${AWS_ACCESS}\n`);
writeFile(projectDir, "certs/server.pem", PRIVATE_KEY_BLOCK);
writeFile(projectDir, "secrets/id_rsa", PRIVATE_KEY_BLOCK);
writeFile(projectDir, "scripts/deploy.sh", "#!/bin/sh\nrm -rf /\necho done\n");
writeFile(projectDir, "docs/notes.md", "No secrets here.\n");
writeFile(projectDir, "node_modules/ignored.js", `const token = "${GENERIC_SECRET}";\n`);
fs.mkdirSync(path.join(projectDir, "assets"), { recursive: true });
fs.writeFileSync(path.join(projectDir, "assets/logo.bin"), Buffer.from([0, 1, 2, 3, 0, 255]));
fs.writeFileSync(path.join(projectDir, "big.txt"), Buffer.alloc(5_000, 65));

/* ------------------------------------------------------------------ */
/* Plugin surface                                                     */
/* ------------------------------------------------------------------ */

await run("exports inject = ['tools'] and a guardrails tool with status/check/policy/runtime", async () => {
  assert.deepEqual(inject, ["tools"]);
  const registered = [];
  const handlers = new Map();
  const fakeCtx = {
    on(event, handler) {
      handlers.set(event, handler);
      return () => {};
    },
    tools: { register(definition) { registered.push(definition); return () => {}; } },
    logger: { info() {}, warn() {}, debug() {} },
  };
  const dshHomeDir = makeHome("apply-home");
  await withProcessEnv({ DSH_HOME: dshHomeDir, DSH_GUARDRAILS: undefined }, async () => {
    apply(fakeCtx);
  });
  assert.equal(registered.length, 1);
  const tool = registered[0];
  assert.equal(tool.name, "guardrails");
  assert.deepEqual(tool.parameters.required, ["action"]);
  assert.deepEqual(tool.parameters.properties.action.enum, ["status", "check", "policy", "runtime", "explain"]);
  assert.equal(tool.parameters.additionalProperties, false);
  assert.deepEqual([...handlers.keys()].sort(), [
    "fs/delete-intent",
    "fs/edit-intent",
    "fs/write-intent",
    "tools/pre-execute",
  ]);
});

/* ------------------------------------------------------------------ */
/* Policy: kill switch, defaults, merge, load                         */
/* ------------------------------------------------------------------ */

await run("kill switch accepts off/0/false/disabled only", async () => {
  assert.equal(killSwitchActive({}), false);
  assert.equal(killSwitchActive({ DSH_GUARDRAILS: "off" }), true);
  assert.equal(killSwitchActive({ DSH_GUARDRAILS: " OFF " }), true);
  assert.equal(killSwitchActive({ DSH_GUARDRAILS: "false" }), true);
  assert.equal(killSwitchActive({ DSH_GUARDRAILS: "0" }), true);
  assert.equal(killSwitchActive({ DSH_GUARDRAILS: "1" }), false);
  assert.equal(killSwitchActive({ DSH_GUARDRAILS: "on" }), false);
});

await run("dshHome/policyPath honour DSH_HOME", async () => {
  const env = { DSH_HOME: "C:\\custom\\dsh", USERPROFILE: "C:\\Users\\adm" };
  assert.equal(dshHome(env), "C:\\custom\\dsh");
  assert.equal(policyPath(env), path.join("C:\\custom\\dsh", "guardrails.json"));
  assert.equal(dshHome({ USERPROFILE: "C:\\Users\\adm" }), path.join("C:\\Users\\adm", ".dsh"));
});

await run("loadPolicy returns defaults when the file is absent", async () => {
  const loaded = loadPolicy({ env: baseEnv(makeHome("policy-missing")) });
  assert.equal(loaded.exists, false);
  assert.equal(loaded.loadedFromFile, false);
  assert.equal(loaded.error, null);
  assert.equal(loaded.killSwitch, false);
  assert.equal(loaded.enabled, true);
  assert.equal(loaded.policy.version, 1);
  assert.equal(loaded.policy.rules.length, DEFAULT_COMMAND_RULES.length);
  assert.ok(loaded.policy.protectedPaths.length >= 5);
});

await run("loadPolicy merges a user file by rule id and honours enabled=false", async () => {
  const home = makeHome("policy-merge");
  fs.writeFileSync(
    path.join(home, "guardrails.json"),
    JSON.stringify({
      enabled: false,
      askBehavior: "deny",
      limits: { maxFiles: 5 },
      rules: [
        { id: "git-reset-hard", enabled: false },
        { id: "custom-rule", severity: "ask", pattern: "danger-zone", description: "custom" },
      ],
    }),
  );
  const loaded = loadPolicy({ env: baseEnv(home) });
  assert.equal(loaded.loadedFromFile, true);
  assert.equal(loaded.enabled, false);
  assert.equal(loaded.policy.askBehavior, "deny");
  assert.equal(loaded.policy.limits.maxFiles, 5);
  assert.equal(loaded.policy.limits.maxFileSizeBytes, 262_144);
  const reset = loaded.policy.rules.find((rule) => rule.id === "git-reset-hard");
  assert.equal(reset.enabled, false);
  const custom = loaded.policy.rules.find((rule) => rule.id === "custom-rule");
  assert.equal(custom.severity, "ask");
  assert.ok(loaded.policy.rules.some((rule) => rule.id === "rm-rf-root" && rule.enabled !== false));
});

await run("loadPolicy survives invalid JSON and records the error", async () => {
  const home = makeHome("policy-invalid");
  fs.writeFileSync(path.join(home, "guardrails.json"), "{ not json");
  const loaded = loadPolicy({ env: baseEnv(home) });
  assert.equal(loaded.exists, true);
  assert.equal(loaded.loadedFromFile, false);
  assert.equal(typeof loaded.error, "string");
  assert.equal(loaded.policy.rules.length, DEFAULT_COMMAND_RULES.length);
  assert.equal(loaded.enabled, true);
});

await run("the kill switch overrides an enabled policy file", async () => {
  const home = makeHome("policy-killswitch");
  fs.writeFileSync(path.join(home, "guardrails.json"), JSON.stringify({ enabled: true }));
  const loaded = loadPolicy({ env: { ...baseEnv(home), DSH_GUARDRAILS: "off" } });
  assert.equal(loaded.killSwitch, true);
  assert.equal(loaded.enabled, false);
});

await run("normalizePolicy clamps limits and disables invalid rules with warnings", async () => {
  const warnings = [];
  const policy = normalizePolicy(
    {
      limits: { maxFiles: 0, maxFileSizeBytes: 1, maxFindings: -5 },
      rules: [{ id: "bad-pattern", pattern: "(", severity: "deny" }],
    },
    warnings,
  );
  assert.equal(policy.limits.maxFiles, 1);
  assert.equal(policy.limits.maxFileSizeBytes, 256);
  assert.equal(policy.limits.maxFindings, 1);
  assert.equal(policy.rules.some((rule) => rule.id === "bad-pattern"), false);
  assert.ok(warnings.some((warning) => warning.includes("bad-pattern")));
});

/* ------------------------------------------------------------------ */
/* Protected paths                                                    */
/* ------------------------------------------------------------------ */

await run("default protected paths match the documented shapes", async () => {
  const policy = normalizePolicy(undefined);
  const env = { USERPROFILE: "C:\\Users\\adm", HOME: "C:\\Users\\adm" };
  const cases = [
    [".env", "env-file"],
    [".env.local", "env-file"],
    [".env.example", undefined],
    [".env.sample", undefined],
    [".git/config", "git-metadata"],
    [".gitignore", undefined],
    [".github/workflows/ci.yml", undefined],
    [".ssh/id_rsa", "ssh-directory"],
    ["id_rsa", "private-key-name"],
    ["certs/server.pem", "private-key-ext"],
    ["src/app.js", undefined],
    ["C:\\Users\\adm\\.dsh\\.credentials.yaml", "dsh-credentials"],
    ["~/.dsh/.credentials.yaml", "dsh-credentials"],
  ];
  for (const [target, expected] of cases) {
    const hit = matchProtectedPath(target, { policy, env });
    assert.equal(hit?.id, expected, `protected path ${target}`);
  }
});

await run("a disabled protected-path entry stops matching", async () => {
  const policy = normalizePolicy({ protectedPaths: [{ id: "env-file", enabled: false }] });
  assert.equal(matchProtectedPath(".env", { policy, env: baseEnv(makeHome("path-disabled")) }), undefined);
  assert.equal(matchProtectedPath(".git/config", { policy, env: baseEnv(makeHome("path-disabled-2")) })?.id, "git-metadata");
});

/* ------------------------------------------------------------------ */
/* Shell command rules                                                */
/* ------------------------------------------------------------------ */

await run("shell command rules produce the expected deny/ask/allow verdicts", async () => {
  const policy = normalizePolicy(undefined);
  const cases = [
    ["rm -rf /", "deny", "rm-rf-root"],
    ["sudo rm -fr /*", "deny", "rm-rf-root"],
    ["Remove-Item -Recurse -Force C:\\", "deny", "pwsh-remove-root"],
    ["DROP DATABASE production;", "deny", "drop-database"],
    ["format C: /q", "deny", "disk-format"],
    ["format", "deny", "disk-format"],
    ["mkfs.ext4 /dev/sdb1", "deny", "disk-format"],
    ["dd if=/dev/zero of=/dev/sda bs=1M", "deny", "disk-format"],
    ["echo injected > key.pem", "deny", "shell-overwrite-credentials"],
    ["rm id_rsa", "deny", "shell-overwrite-credentials"],
    ["Set-Content -Path hooks/prod.pem -Value x", "deny", "shell-overwrite-credentials"],
    ["cp cert.pem /etc/ssl/", "ask", "shell-copy-credentials"],
    ["mv id_ed25519 ~/backup/", "ask", "shell-copy-credentials"],
    ["git push --force origin main", "ask", "git-push-force"],
    ["git reset --hard HEAD~1", "ask", "git-reset-hard"],
    ["TRUNCATE TABLE users;", "ask", "truncate-table"],
    ["echo 'FOO=bar' > .env", "ask", "shell-write-dotenv"],
    ["Set-Content -Path .env -Value 'X=1'", "ask", "shell-write-dotenv"],
    ["rm -rf ./build", "allow", undefined],
    ["git push origin main", "allow", undefined],
    ["git push --force-with-lease origin main", "allow", undefined],
    ["git reset --soft HEAD~1", "allow", undefined],
    ["git status", "allow", undefined],
    ["npm run build", "allow", undefined],
    ["npm run format", "allow", undefined],
    ["cp notes.txt /backup/", "allow", undefined],
    ["cat .env", "allow", undefined],
    ["echo 'check the .env file'", "allow", undefined],
    ["echo 'rotate key.pem docs'", "allow", undefined],
  ];
  for (const [command, action, ruleId] of cases) {
    const verdict = evaluateCommand(command, { policy });
    assert.equal(verdict.action, action, `command: ${command}`);
    if (ruleId !== undefined) assert.equal(verdict.primary?.id, ruleId, `rule for: ${command}`);
  }
});

await run("policy can escalate ask to deny or disable a rule", async () => {
  const escalated = normalizePolicy({ askBehavior: "deny" });
  assert.equal(evaluateCommand("git push --force origin main", { policy: escalated }).action, "deny");
  assert.equal(evaluateCommand("TRUNCATE TABLE users;", { policy: escalated }).action, "deny");
  const disabled = normalizePolicy({ rules: [{ id: "rm-rf-root", enabled: false }] });
  assert.equal(evaluateCommand("rm -rf /", { policy: disabled }).action, "allow");
});

/* ------------------------------------------------------------------ */
/* Secrets and redaction                                              */
/* ------------------------------------------------------------------ */

await run("shannonEntropy separates padding from random-looking values", async () => {
  assert.equal(shannonEntropy("aaaaaaaaaaaaaaaa"), 0);
  assert.ok(shannonEntropy("aB3xK9mQ2pL7vR4t") > 3);
});

await run("scanTextForSecrets detects every documented secret family", async () => {
  const text = [
    `aws=${AWS_ACCESS}`,
    `AWS_SECRET_ACCESS_KEY=${AWS_SECRET}`,
    `github=${GITHUB_TOKEN}`,
    `openai=${OPENAI_TOKEN}`,
    `anthropic=${ANTHROPIC_TOKEN}`,
    `deepseek=${DEEPSEEK_TOKEN}`,
    `GENERIC_SECRET=${GENERIC_SECRET}`,
    PRIVATE_KEY_BLOCK,
  ].join("\n");
  const findings = scanTextForSecrets(text);
  const rules = new Set(findings.map((finding) => finding.rule));
  for (const expected of [
    "aws-access-key",
    "aws-secret-key",
    "github-token",
    "openai-key",
    "anthropic-key",
    "deepseek-key",
    "generic-assignment",
    "private-key",
  ]) {
    assert.ok(rules.has(expected), `missing rule ${expected}`);
  }
  const serialized = JSON.stringify(findings);
  for (const raw of [AWS_ACCESS, AWS_SECRET, GITHUB_TOKEN, OPENAI_TOKEN, ANTHROPIC_TOKEN, DEEPSEEK_TOKEN, GENERIC_SECRET]) {
    assert.equal(serialized.includes(raw), false, `raw value leaked: ${raw.slice(0, 8)}`);
  }
  const aws = findings.find((finding) => finding.rule === "aws-access-key");
  assert.ok(aws.masked.startsWith("AKIA"));
  assert.ok(aws.masked.includes("redacted"));
  assert.ok(findings.every((finding) => Number.isInteger(finding.line) && finding.line >= 1));
});

await run("redactText removes token values and keeps plain text intact", async () => {
  const text = `export GITHUB_TOKEN=${GITHUB_TOKEN}\nexport API_KEY=${OPENAI_TOKEN}\nplain line`;
  const redacted = redactText(text);
  assert.equal(redacted.includes(GITHUB_TOKEN), false);
  assert.equal(redacted.includes(OPENAI_TOKEN), false);
  assert.ok(redacted.includes("[REDACTED:github-token]"));
  assert.ok(redacted.includes("plain line"));
  assert.equal(redactText("const token = process.env.GITHUB_TOKEN;"), "const token = process.env.GITHUB_TOKEN;");
  assert.equal(redactText("password=your_api_key_here"), "password=your_api_key_here");
});

await run("maskSecret never returns the raw value", async () => {
  const awsRule = SECRET_RULES.find((rule) => rule.id === "aws-access-key");
  const masked = maskSecret(awsRule, AWS_ACCESS);
  assert.notEqual(masked, AWS_ACCESS);
  assert.equal(masked, "AKIA…[redacted 20 chars]");
  assert.equal(maskSecret(SECRET_RULES[0], PRIVATE_KEY_BLOCK), "[REDACTED:private-key]");
});

await run("scanTextForSecrets respects maxFindings", async () => {
  const text = [GITHUB_TOKEN, GITHUB_TOKEN, GITHUB_TOKEN].join("\n");
  const findings = scanTextForSecrets(text, { maxFindings: 2 });
  assert.equal(findings.length, 2);
});

/* ------------------------------------------------------------------ */
/* Scan                                                                */
/* ------------------------------------------------------------------ */

await run("resolveLimits clamps caller overrides", async () => {
  const limits = resolveLimits(normalizePolicy(undefined), { maxFiles: 0, maxFileSizeBytes: 10, maxFindings: 999_999 });
  assert.equal(limits.maxFiles, 1);
  assert.equal(limits.maxFileSizeBytes, 256);
  assert.equal(limits.maxFindings, 2_000);
  const defaults = resolveLimits(normalizePolicy(undefined));
  assert.equal(defaults.maxFiles, 800);
});

await run("scanProject finds secrets, .env, protected paths, oversized files and dangerous scripts", async () => {
  const policy = normalizePolicy({ limits: { maxFileSizeBytes: 1_024, maxFiles: 100 } });
  const report = await scanProject({ root: projectDir, policy, env: baseEnv(makeHome("scan-env")) });
  assert.equal(report.ok, true);
  assert.deepEqual(JSON.parse(JSON.stringify(report)), report, "report must be lossless JSON");
  const kinds = new Set(report.findings.map((finding) => finding.kind));
  for (const expected of ["secret", "env-file", "protected-path", "oversized", "dangerous-command"]) {
    assert.ok(kinds.has(expected), `missing finding kind ${expected}`);
  }
  const serialized = JSON.stringify(report);
  for (const raw of [AWS_ACCESS, AWS_SECRET, GITHUB_TOKEN, OPENAI_TOKEN, ANTHROPIC_TOKEN, DEEPSEEK_TOKEN, GENERIC_SECRET]) {
    assert.equal(serialized.includes(raw), false, `raw value leaked into report: ${raw.slice(0, 8)}`);
  }
  const secretRules = new Set(report.findings.filter((finding) => finding.kind === "secret").map((finding) => finding.rule));
  assert.ok(secretRules.has("aws-access-key"));
  assert.ok(secretRules.has("private-key"));
  assert.ok(secretRules.has("generic-assignment"));
  assert.ok(report.findings.some((finding) => finding.path === "big.txt" && finding.kind === "oversized"));
  assert.ok(report.findings.some((finding) => finding.path === "scripts/deploy.sh" && finding.kind === "dangerous-command"));
  assert.ok(report.findings.some((finding) => finding.path === ".env" && finding.kind === "protected-path"));
  assert.ok(report.findings.some((finding) => finding.path === ".env" && finding.kind === "env-file"));
  assert.equal(report.findings.some((finding) => finding.path === "node_modules/ignored.js"), false);
  assert.equal(report.findings.some((finding) => finding.path === ".env.example"), false);
  assert.ok(report.stats.skipped.binary >= 1);
  assert.ok(report.stats.filesScanned >= 6);
});

await run("scanProject enforces file and finding caps", async () => {
  const policy = normalizePolicy({ limits: { maxFileSizeBytes: 1_024 } });
  const report = await scanProject({ root: projectDir, policy, overrides: { maxFiles: 3, maxFindings: 5 } });
  assert.ok(report.stats.filesConsidered <= 3);
  assert.ok(report.findings.length <= 5);
  assert.ok(report.stats.limitsHit.files === true || report.stats.limitsHit.findings === true);
});

await run("scanProject reports a missing root instead of throwing", async () => {
  const report = await scanProject({ root: path.join(tmpRoot, "nope"), policy: normalizePolicy(undefined) });
  assert.equal(report.ok, false);
  assert.equal(typeof report.error, "string");
});

await run("scanProject observes cancellation before reading files", async () => {
  const controller = new AbortController();
  controller.abort();
  const report = await scanProject({ root: projectDir, policy: normalizePolicy(undefined), signal: controller.signal });
  assert.equal(report.aborted, true);
});

await run("runGitDiffCheck reports a non-git directory as unavailable", async () => {
  const result = runGitDiffCheck({ root: projectDir });
  assert.equal(result.available, false);
  assert.equal(typeof result.message, "string");
});

const gitAvailable =
  spawnSync("git", ["--version"], { encoding: "utf8", windowsHide: true }).status === 0;
await run("runGitDiffCheck finds trailing whitespace in a git worktree", async () => {
  if (!gitAvailable) {
    console.log("skip - git is not available");
    return;
  }
  const repo = path.join(tmpRoot, "git-repo");
  fs.mkdirSync(repo, { recursive: true });
  const git = (args) => {
    const result = spawnSync("git", args, { cwd: repo, encoding: "utf8", windowsHide: true });
    if (result.status !== 0) throw new Error(result.stderr || result.stdout);
    return result.stdout;
  };
  git(["init", "-q"]);
  git(["config", "user.email", "test@example.com"]);
  git(["config", "user.name", "Guardrails Test"]);
  writeFile(repo, "app.js", "export const value = 1;\n");
  git(["add", "-A"]);
  git(["commit", "-q", "-m", "base"]);
  const cleanResult = runGitDiffCheck({ root: repo });
  assert.equal(cleanResult.available, true);
  assert.equal(cleanResult.clean, true);
  writeFile(repo, "app.js", "export const value = 2; \n");
  const result = runGitDiffCheck({ root: repo });
  assert.equal(result.available, true);
  assert.equal(result.clean, false);
  assert.ok(result.findings.some((finding) => finding.kind === "git-diff-check" && finding.path === "app.js"));
});

/* ------------------------------------------------------------------ */
/* Event hooks with a fake context                                    */
/* ------------------------------------------------------------------ */

const handlers = new Map();
const registeredTools = [];
const fakeCtx = {
  on(event, handler) {
    handlers.set(event, handler);
    return () => {};
  },
  tools: {
    register(definition) {
      registeredTools.push(definition);
      return () => {};
    },
  },
  logger: { info() {}, warn() {}, debug() {} },
};

await withProcessEnv(
  { DSH_HOME: makeHome("hooks-home"), DSH_GUARDRAILS: undefined },
  async () => {
    apply(fakeCtx);
  },
);
const tool = registeredTools[0];
assert.ok(tool, "apply() must register the guardrails tool");
const preExecute = handlers.get("tools/pre-execute");
const writeIntent = handlers.get("fs/write-intent");
const editIntent = handlers.get("fs/edit-intent");
const deleteIntent = handlers.get("fs/delete-intent");

await run("tools/pre-execute denies a root rm with the exact deny decision shape", async () => {
  let nextCalls = 0;
  const next = () => {
    nextCalls += 1;
    return Promise.resolve({ kind: "allow" });
  };
  const decision = await preExecute({ name: "bash", arguments: { command: "rm -rf /", description: "x" } }, next);
  assert.equal(decision.kind, "deny");
  assert.equal(typeof decision.reason, "string");
  assert.ok(decision.reason.includes("rm-rf-root"));
  assert.deepEqual(decision.info, { name: "GuardrailsDenied", code: "GUARDRAILS_DENIED", reason: "rm-rf-root" });
  assert.equal(nextCalls, 0, "a deny must not continue the waterfall");
});

await run("tools/pre-execute asks for a force push with a displayReason", async () => {
  const next = () => Promise.resolve({ kind: "allow" });
  const decision = await preExecute({ name: "pwsh", arguments: { command: "git push --force origin main" } }, next);
  assert.equal(decision.kind, "ask");
  assert.ok(decision.reason.includes("git-push-force"));
  assert.equal(typeof decision.displayReason.en, "string");
  assert.equal(typeof decision.displayReason.ru, "string");
});

await run("tools/pre-execute allows normal commands by delegating to next()", async () => {
  let nextCalls = 0;
  const next = () => {
    nextCalls += 1;
    return Promise.resolve({ kind: "allow" });
  };
  const decision = await preExecute({ name: "bash", arguments: { command: "git status" } }, next);
  assert.deepEqual(decision, { kind: "allow" });
  assert.equal(nextCalls, 1);
  const readDecision = await preExecute({ name: "read", arguments: { file_path: ".env" } }, next);
  assert.deepEqual(readDecision, { kind: "allow" });
  assert.equal(nextCalls, 2);
});

await run("permission mode bridge denies writes in read-only and asks outside workspace-write", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-mode-"));
  const guard = createGuard({
    env: {},
    logger: { warn() {}, debug() {} },
    modeFor: () => ({ name: "read-only", sandbox: "read-only", approval: "never" }),
  });
  const denied = await guard.preExecute({ name: "write", arguments: { file_path: path.join(root, "a.txt") }, agent: { id: "a", session: { header: { cwd: root } } } }, async () => ({ kind: "allow" }));
  assert.equal(denied.kind, "deny");
  assert.match(denied.reason, /read-only/u);
  const workspaceGuard = createGuard({
    env: {},
    logger: { warn() {}, debug() {} },
    modeFor: () => ({ name: "workspace-write", sandbox: "workspace-write", approval: "ask" }),
  });
  const asked = await workspaceGuard.preExecute({ name: "write", arguments: { file_path: path.join(root, "..", "outside.txt") }, agent: { id: "a", session: { header: { cwd: path.join(root, "workspace") } } } }, async () => ({ kind: "allow" }));
  assert.equal(asked.kind, "ask");
  fs.rmSync(root, { recursive: true, force: true });
});

await run("consequence classifier labels destructive, external and read calls", async () => {
  assert.equal(classifyConsequence({ name: "bash", arguments: { command: "rm -rf /" } }).level, "destructive");
  assert.equal(classifyConsequence({ name: "pwsh", arguments: { command: "npm publish" } }).level, "external");
  assert.equal(classifyConsequence({ name: "read", arguments: { file_path: "README.md" } }).level, "read");
  assert.equal(classifyConsequence({ name: "write", arguments: { file_path: "src/a.js" } }).level, "write");
  const classified = classifyConsequence({ name: "pwsh", arguments: { command: "git push --force origin main" } });
  assert.equal(classified.needsApproval, true);
  assert.equal(classified.irreversible, true);
  assert.equal(classified.fingerprint.length, 12);
});

await run("guardrails runtime records asks/denies without command text", async () => {
  const runtime = createRuntimeState({ limit: 5 });
  const guard = createGuard({
    env: {},
    runtime,
    logger: { warn() {}, debug() {} },
    modeFor: () => ({ name: "read-only", sandbox: "read-only", approval: "never" }),
  });
  const decision = await guard.preExecute({ name: "bash", arguments: { command: "rm -rf /" }, agent: { id: "a", session: { header: { cwd: tmpRoot } } } }, async () => ({ kind: "allow" }));
  assert.equal(decision.kind, "deny");
  const snapshot = runtime.snapshot();
  assert.equal(snapshot.denies, 1);
  assert.equal(snapshot.last.tool, "bash");
  assert.equal(snapshot.last.level, "destructive");
  assert.equal(typeof snapshot.last.fingerprint, "string");
  assert.equal(JSON.stringify(snapshot).includes("rm -rf /"), false, "runtime must not store command text");
  fs.writeFileSync(path.join(tmpRoot, "runtime.txt"), JSON.stringify(snapshot));
});

await run("guardrails runtime persists a bounded snapshot", async () => {
  const file = path.join(tmpRoot, "persisted-runtime.json");
  const first = createRuntimeState({ persistPath: file, limit: 2 });
  first.record({ name: "pwsh", arguments: { command: "npm publish" } }, { kind: "ask", reason: "external" }, { mode: "full", rule: "consequence" });
  first.record({ name: "bash", arguments: { command: "rm -rf /" } }, { kind: "deny", reason: "destructive" }, { mode: "full", rule: "rule" });
  const second = createRuntimeState({ persistPath: file, limit: 2 });
  const snapshot = second.snapshot();
  assert.equal(snapshot.loaded, true);
  assert.equal(snapshot.count, 2);
  assert.equal(snapshot.asks, 1);
  assert.equal(snapshot.denies, 1);
  assert.equal(JSON.stringify(snapshot).includes("npm publish"), false);
});

await run("tools/pre-execute denies protected write paths but allows normal files", async () => {
  /* Hermetic: the live user policy may disable a rule, so pin DSH_HOME to a
   * temp dir before asserting on the shipped defaults. */
  process.env.DSH_HOME = makeHome("defaults-home");
  delete process.env.DSH_GUARDRAILS;
  const next = () => Promise.resolve({ kind: "allow" });
  const denied = await preExecute({ name: "write", arguments: { file_path: ".env", content: "X=1" } }, next);
  assert.equal(denied.kind, "deny");
  assert.ok(denied.reason.includes(".env"));
  const credentials = await preExecute(
    { name: "edit", arguments: { file_path: "~/.dsh/.credentials.yaml", old_string: "a", new_string: "b" } },
    next,
  );
  assert.equal(credentials.kind, "deny");
  const allowed = await preExecute({ name: "write", arguments: { file_path: "src/config.js", content: "x" } }, next);
  assert.deepEqual(allowed, { kind: "allow" });
  const allowedExample = await preExecute({ name: "write", arguments: { file_path: ".env.example", content: "X=" } }, next);
  assert.deepEqual(allowedExample, { kind: "allow" });
});

await run("tools/pre-execute denies apply_patch paths under protected directories", async () => {
  const next = () => Promise.resolve({ kind: "allow" });
  const denied = await preExecute(
    {
      name: "apply_patch",
      arguments: { input: "*** Begin Patch\n*** Delete File: .ssh/id_rsa\n*** End Patch" },
    },
    next,
  );
  assert.equal(denied.kind, "deny");
  assert.ok(denied.reason.includes(".ssh/id_rsa"));
});

await run("tools/pre-execute falls back to allow when no next() is provided", async () => {
  const allowed = await preExecute({ name: "bash", arguments: { command: "ls" } }, undefined);
  assert.deepEqual(allowed, { kind: "allow" });
});

await run("fs/write-intent refuses a protected path by throwing a coded error", async () => {
  process.env.DSH_HOME = makeHome("defaults-home-2");
  delete process.env.DSH_GUARDRAILS;
  let nextCalls = 0;
  const next = () => {
    nextCalls += 1;
    return Promise.resolve(undefined);
  };
  let thrown;
  try {
    await writeIntent({ displayPath: "C:\\repo\\.env" }, {}, next);
  } catch (error) {
    thrown = error;
  }
  assert.ok(thrown instanceof Error, "write to .env must be refused");
  assert.equal(thrown.code, "GUARDRAILS_PROTECTED_PATH");
  assert.equal(thrown.ruleId, "env-file");
  assert.equal(nextCalls, 0);

  const allowed = await writeIntent({ displayPath: "C:\\repo\\src\\app.js" }, {}, next);
  assert.equal(allowed, undefined);
  assert.equal(nextCalls, 1, "non-protected paths must delegate to next()");
});

await run("fs/edit-intent and fs/delete-intent refuse credentials and private keys", async () => {
  const next = () => Promise.resolve(undefined);
  const credentialsError = await editIntent({ displayPath: "~/.dsh/.credentials.yaml" }, {}, next).catch((error) => error);
  assert.equal(credentialsError.code, "GUARDRAILS_PROTECTED_PATH");
  assert.equal(credentialsError.ruleId, "dsh-credentials");
  const keyError = await deleteIntent({ displayPath: "secrets/id_rsa" }, {}, next).catch((error) => error);
  assert.equal(keyError.code, "GUARDRAILS_PROTECTED_PATH");
  const normal = await deleteIntent({ displayPath: "build/output.txt" }, {}, next);
  assert.equal(normal, undefined);
});

await run("the DSH_GUARDRAILS=off kill switch lets hooks and the tool pass through", async () => {
  await withProcessEnv({ DSH_GUARDRAILS: "off", DSH_HOME: makeHome("hooks-off-home") }, async () => {
    let nextCalls = 0;
    const next = () => {
      nextCalls += 1;
      return Promise.resolve({ kind: "allow" });
    };
    const commandDecision = await preExecute({ name: "bash", arguments: { command: "rm -rf /" } }, next);
    assert.deepEqual(commandDecision, { kind: "allow" });
    const fsDecision = await writeIntent({ displayPath: "C:\\repo\\.env" }, {}, () => {
      nextCalls += 1;
      return Promise.resolve(undefined);
    });
    assert.equal(fsDecision, undefined);
    assert.equal(nextCalls, 2);
    const skipped = await tool.execute({ action: "check", root: projectDir }, {});
    assert.equal(skipped.enabled, false);
    assert.equal(skipped.skipped, true);
    assert.deepEqual(skipped.findings, []);
  });
});

/* ------------------------------------------------------------------ */
/* Tool actions                                                       */
/* ------------------------------------------------------------------ */

await run("status action reports rules, protected paths and hook state", async () => {
  const value = await tool.execute({ action: "status" }, {});
  assert.equal(value.ok, true);
  assert.equal(value.plugin.name, "dsh-guardrails");
  assert.equal(value.hooks.toolsPreExecute, true);
  assert.equal(value.hooks.fsWriteIntent, true);
  assert.equal(value.hooks.fsEditIntent, true);
  assert.equal(value.hooks.fsDeleteIntent, true);
  assert.ok(value.rules.enabled >= 5);
  assert.ok(value.protectedPaths.enabled >= 5);
  assert.equal(typeof value.credentialsPath, "string");
  assert.ok(value.text.includes("Command rules"));
  assert.deepEqual(JSON.parse(JSON.stringify(value)), value);
});

await run("policy action returns the effective JSON policy", async () => {
  const value = await tool.execute({ action: "policy" }, {});
  assert.equal(value.ok, true);
  assert.equal(value.policy.version, 1);
  assert.ok(Array.isArray(value.policy.rules));
  assert.ok(value.text.includes("\"rules\""));
  assert.deepEqual(JSON.parse(JSON.stringify(value)), value);
});

await run("runtime action reports the permission preset and no command text", async () => {
  const value = await tool.execute({ action: "runtime" }, {});
  assert.equal(value.ok, true);
  assert.match(value.text, /Guardrails runtime/u);
  assert.equal(JSON.stringify(value).includes("rm -rf /"), false);
  assert.equal(JSON.stringify(value).includes("git push --force"), false);
});

await run("check action scans a worktree and keeps secrets redacted", async () => {
  const value = await tool.execute(
    { action: "check", root: projectDir, maxFiles: 100, maxFileSizeBytes: 1_024 },
    {},
  );
  assert.equal(value.ok, true);
  assert.equal(value.enabled, true);
  assert.ok(value.findings.length > 0);
  const serialized = JSON.stringify(value);
  for (const raw of [AWS_ACCESS, AWS_SECRET, GITHUB_TOKEN, OPENAI_TOKEN, ANTHROPIC_TOKEN, DEEPSEEK_TOKEN, GENERIC_SECRET]) {
    assert.equal(serialized.includes(raw), false, "tool output must not contain raw secrets");
  }
  assert.ok(value.text.includes("Guardrails scan"));
  assert.deepEqual(JSON.parse(JSON.stringify(value)), value);
});

await run("check action returns a partial report when the call is already aborted", async () => {
  const controller = new AbortController();
  controller.abort();
  const value = await tool.execute({ action: "check", root: projectDir }, { signal: controller.signal });
  assert.equal(value.ok, true);
  assert.equal(value.aborted, true);
  assert.ok(value.text.includes("aborted"));
  assert.deepEqual(JSON.parse(JSON.stringify(value)), value);
});

await run("check action rejects an unknown action without throwing", async () => {
  const value = await tool.execute({ action: "nope" }, {});
  assert.equal(value.ok, false);
  assert.equal(typeof value.text, "string");
});

await run("status action surfaces an invalid policy file without breaking the tool", async () => {
  const home = makeHome("tool-bad-policy");
  fs.writeFileSync(path.join(home, "guardrails.json"), "not-json");
  await withProcessEnv({ DSH_HOME: home, DSH_GUARDRAILS: undefined }, async () => {
    const value = await tool.execute({ action: "status" }, {});
    assert.equal(value.ok, true);
    assert.equal(value.policy.exists, true);
    assert.equal(value.policy.loadedFromFile, false);
    assert.equal(typeof value.policy.error, "string");
    assert.ok(value.rules.enabled >= 5);
  });
});

/* ------------------------------------------------------------------ */
/* Summary                                                            */
/* ------------------------------------------------------------------ */

fs.rmSync(tmpRoot, { recursive: true, force: true });

if (failures.length > 0) {
  console.error(`\n${failures.length} test(s) failed, ${passed} passed`);
  for (const failure of failures) console.error(`- ${failure.name}`);
  process.exitCode = 1;
} else {
  console.log(`\nguardrails tests: OK (${passed} tests)`);
}
