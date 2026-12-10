#!/usr/bin/env node
/**
 * Tests for plugins/dsh-remote-ops.
 *
 *   node tools/remote-ops-tests.mjs
 *
 * No network and no real ssh: transport is covered by pure functions, the tool
 * surface by `dry-run` and by negative cases that must fail before spawning.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { makeToolDefinition } from "../plugins/dsh-remote-ops/index.js";
import { isDestructive, readHosts, shellQuote, splitCommand } from "../plugins/dsh-remote-ops/lib/hosts.js";
import { listLocal } from "../plugins/dsh-remote-ops/lib/ssh.js";
import { diffState, parseState, probeScript } from "../plugins/dsh-remote-ops/lib/state.js";

const completed = [];
async function group(name, fn) {
  await fn();
  completed.push(name);
  console.log(`ok - ${name}`);
}

const root = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-remote-ops-"));
const cwdOf = (name) => {
  const dir = path.join(root, name);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
};

await group("command splitter refuses shell metacharacters", () => {
  assert.deepEqual(splitCommand("php artisan cache:clear").argv, ["php", "artisan", "cache:clear"]);
  assert.deepEqual(splitCommand('php -r "echo 1;"').argv, ["php", "-r", "echo 1;"]);
  for (const bad of ["a; b", "a | b", "a && b", "a > b", "a $(id)", "a `id`"]) {
    assert.equal(splitCommand(bad).ok, false, bad);
  }
  /* `rm -rf /` is valid argv — the destructive guard blocks it, not the splitter. */
  assert.deepEqual(splitCommand("rm -rf /").argv, ["rm", "-rf", "/"]);
  assert.equal(splitCommand("").ok, false);
});

await group("shellQuote escapes single quotes", () => {
  assert.equal(shellQuote("a b"), "'a b'");
  assert.equal(shellQuote("it's"), "'it'\\''s'");
});

await group("destructive detection", () => {
  assert.equal(isDestructive("rm -rf /var/www"), true);
  assert.equal(isDestructive("systemctl reload php8.5-fpm"), true);
  assert.equal(isDestructive("php artisan updates:apply --yes"), true);
  assert.equal(isDestructive("dropdb nexum"), true);
  assert.equal(isDestructive("php artisan cache:clear"), false);
  assert.equal(isDestructive("ls -la /var/www"), false);
});

await group("hosts file: absent gives a template, present gives profiles", async () => {
  const empty = cwdOf("empty");
  assert.equal(readHosts(empty).ok, false);
  const tool = makeToolDefinition();
  const exec = { agent: { session: { header: { cwd: empty } } } };
  const none = await tool.execute({ action: "hosts" }, exec);
  assert.equal(none.ok, false);
  assert.match(none.text, /hosts\.json/u);

  const project = cwdOf("project");
  fs.mkdirSync(path.join(project, ".dsh"), { recursive: true });
  fs.writeFileSync(
    path.join(project, ".dsh", "hosts.json"),
    JSON.stringify({ hosts: { prod: { host: "10.0.0.1", user: "root", key: "~/.ssh/vps", root: "/var/www/cms", port: 2222 } } }),
    "utf8",
  );
  const parsed = readHosts(project);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.hosts.prod.port, 2222);
  assert.equal(parsed.hosts.prod.root, "/var/www/cms");
  const listed = await tool.execute({ action: "hosts" }, { agent: { session: { header: { cwd: project } } } });
  assert.equal(listed.ok, true);
  assert.match(listed.text, /prod: root@10\.0\.0\.1:2222/u);
  assert.doesNotMatch(listed.text, /vps/u, "the key path is never printed");
});

await group("dry-run shows the command and never spawns", async () => {
  const project = cwdOf("dry");
  fs.mkdirSync(path.join(project, ".dsh"), { recursive: true });
  fs.writeFileSync(path.join(project, ".dsh", "hosts.json"), JSON.stringify({ hosts: { prod: { host: "h", user: "u" } } }), "utf8");
  const tool = makeToolDefinition();
  const exec = { agent: { session: { header: { cwd: project } } } };
  const dry = await tool.execute({ action: "dry-run", host: "prod", command: "php artisan cache:clear" }, exec);
  assert.equal(dry.ok, true);
  assert.equal(dry.dryRun, true);
  assert.match(dry.text, /u@h/u);
  assert.match(dry.text, /cache:clear/u);
});

await group("destructive run needs confirm, unknown host and bad command fail early", async () => {
  const project = cwdOf("guard");
  fs.mkdirSync(path.join(project, ".dsh"), { recursive: true });
  fs.writeFileSync(path.join(project, ".dsh", "hosts.json"), JSON.stringify({ hosts: { prod: { host: "h", user: "u" } } }), "utf8");
  const tool = makeToolDefinition();
  const exec = { agent: { session: { header: { cwd: project } } } };
  const denied = await tool.execute({ action: "run", host: "prod", command: "rm -rf /var/www" }, exec);
  assert.equal(denied.ok, false);
  assert.match(denied.text, /confirm=true/u);
  const noHost = await tool.execute({ action: "run", host: "nope", command: "ls" }, exec);
  assert.equal(noHost.ok, false);
  assert.match(noHost.text, /хост не найден/u);
  const badCommand = await tool.execute({ action: "run", host: "prod", command: "ls; rm -rf /" }, exec);
  assert.equal(badCommand.ok, false);
  assert.match(badCommand.text, /запрещённый символ/u);
  const unknown = await tool.execute({ action: "deploy" }, exec);
  assert.equal(unknown.ok, false);
  assert.match(unknown.text, /неизвестное действие/u);
});

await group("state probe is project-specific and parses key=value", () => {
  const script = probeScript({ root: "/var/www/cms" });
  assert.match(script, /\/var\/www\/cms/u);
  assert.match(script, /php=/u);
  const custom = probeScript({ probe: "echo app=nexum" });
  assert.equal(custom, "echo app=nexum");
  const state = parseState("uname=Linux 6.8\nphp=8.5.4\n\ngit=abc123\nnoise line\nrelease=3.10.78");
  assert.deepEqual(state, { uname: "Linux 6.8", php: "8.5.4", git: "abc123", release: "3.10.78" });
});

await group("diffState reports changed and one-sided keys", () => {
  const rows = diffState({ php: "8.5.4", git: "abc", cache: "1" }, { php: "8.4.0", git: "abc", demo: "1" }, "prod", "demo");
  const keys = rows.map((row) => row.key).sort();
  assert.deepEqual(keys, ["cache", "demo", "php"]);
  const phpRow = rows.find((row) => row.key === "php");
  assert.equal(phpRow.kind, "changed");
  assert.equal(phpRow.prod, "8.5.4");
  assert.equal(phpRow.demo, "8.4.0");
  assert.equal(diffState({ a: "1" }, { a: "1" }).length, 0);
});

await group("listLocal hashes files and skips heavy folders", () => {
  const dir = path.join(root, "list");
  fs.mkdirSync(path.join(dir, "sub"), { recursive: true });
  fs.mkdirSync(path.join(dir, "node_modules"), { recursive: true });
  fs.writeFileSync(path.join(dir, "a.txt"), "a", "utf8");
  fs.writeFileSync(path.join(dir, "sub", "b.txt"), "bb", "utf8");
  fs.writeFileSync(path.join(dir, "node_modules", "x.js"), "x", "utf8");
  const files = listLocal(dir);
  assert.equal(files.length, 2);
  assert.deepEqual(files.map((file) => file.rel).sort(), ["a.txt", "sub/b.txt"]);
  assert.equal(files.find((file) => file.rel === "sub/b.txt").size, 2);
  assert.match(files[0].hash, /^[a-f0-9]{64}$/u);
});

console.log(`\n${completed.length} group(s) passed`);
fs.rmSync(root, { recursive: true, force: true });
