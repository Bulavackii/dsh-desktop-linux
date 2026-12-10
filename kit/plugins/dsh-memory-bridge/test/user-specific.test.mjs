import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { createSyncService } from "../lib/sync.js";
import * as st from "../lib/state.js";
import { suggestedExchangeRepo } from "../lib/github.js";
import { cleanup, makeHome, templateFiles, tempRoot } from "../support/helpers.mjs";

function fakeGh(overrides = {}) {
  return {
    version: async () => "gh version 2.96.0",
    login: async () => "octocat",
    visibility: async () => "private",
    createRepo: async () => ({ repo: "octocat/dsh-memory-exchange" }),
    ...overrides,
  };
}

async function makeService(t, ghAdapter) {
  const root = await tempRoot();
  t.after(() => cleanup(root));
  const home = await makeHome(root, "machineA", { files: templateFiles() });
  const service = createSyncService({ home: home.home, ghAdapter });
  await service.init();
  return { root, home, service };
}

test("suggested exchange repository belongs to the authenticated account", () => {
  assert.equal(suggestedExchangeRepo("octocat"), "octocat/dsh-memory-exchange");
  assert.equal(suggestedExchangeRepo(""), null);
  assert.equal(suggestedExchangeRepo(undefined), null);
});

test("status exposes the current user's GitHub account, not a hardcoded owner", async (t) => {
  const { service } = await makeService(t, fakeGh());
  const status = await service.status();
  assert.equal(status.github.available, true);
  assert.equal(status.github.authenticated, true);
  assert.equal(status.github.login, "octocat");
  assert.equal(status.suggestedRepo, "octocat/dsh-memory-exchange");
  assert.equal(status.github.repoVisibility, null);
  const serialized = JSON.stringify(status);
  assert.equal(serialized.includes("Bulavackii"), false);
});

test("unauthenticated gh is reported without a suggested repository", async (t) => {
  const { service } = await makeService(t, fakeGh({ login: async () => undefined }));
  const status = await service.status();
  assert.equal(status.github.authenticated, false);
  assert.equal(status.github.login, null);
  assert.equal(status.suggestedRepo, null);
});

test("configure refuses a public repository", async (t) => {
  const { service } = await makeService(t, fakeGh({ visibility: async () => "public" }));
  await assert.rejects(() => service.configure("octocat/dsh-memory-exchange"), /публичный/u);
  const status = await service.status();
  assert.equal(status.configured, false);
});

test("configure refuses a repository whose privacy cannot be confirmed", async (t) => {
  const { service } = await makeService(t, fakeGh({ visibility: async () => "unknown" }));
  await assert.rejects(() => service.configure("octocat/dsh-memory-exchange"), /подтвердить/u);
});

test("create-repo refuses when gh is missing or the user is not signed in", async (t) => {
  const missing = await makeService(t, fakeGh({ version: async () => undefined }));
  await assert.rejects(() => missing.service.createRepo(), /GitHub CLI/u);
  const anonymous = await makeService(t, fakeGh({ login: async () => undefined }));
  await assert.rejects(() => anonymous.service.createRepo(), /gh auth login/u);
});

test("create-repo refuses a public repository and does not touch config", async (t) => {
  const { service } = await makeService(t, fakeGh({ visibility: async () => "public" }));
  await assert.rejects(() => service.createRepo("octocat/dsh-memory-exchange"), /публичный/u);
  const status = await service.status();
  assert.equal(status.configured, false);
});

test("sync refuses a repository that became public (Host-level safety gate)", async (t) => {
  const { home, service } = await makeService(t, fakeGh({ visibility: async () => "public" }));
  await st.saveConfig(home.home, {
    ...(await st.loadConfig(home.home)),
    repo: "octocat/dsh-memory-exchange",
    branch: "main",
    enabled: true,
  });
  await assert.rejects(() => service.syncNow({ reason: "test" }), /публичн/u);
  const files = await st.readLocalDossier(home.dossier, { maxFileBytes: 2 * 1024 * 1024, maxBundleBytes: 10 * 1024 * 1024, maxFiles: 200 });
  assert.ok(files.raw.size > 0, "local dossier must stay untouched");
});

test("sync refuses when privacy cannot be confirmed", async (t) => {
  const { home, service } = await makeService(t, fakeGh({ visibility: async () => "unknown" }));
  await st.saveConfig(home.home, {
    ...(await st.loadConfig(home.home)),
    repo: "octocat/dsh-memory-exchange",
    branch: "main",
    enabled: true,
  });
  await assert.rejects(() => service.syncNow({ reason: "test" }), /подтвердить/u);
});

test("host declares its service injection before touching connection/commands", async () => {
  const host = await import("../index.js");
  assert.ok(Array.isArray(host.inject), "index.js must export an inject array");
  assert.ok(host.inject.includes("connection"), "connection service must be declared for RPC routes");
  assert.ok(host.inject.includes("commands"), "commands service must be declared for /sync diagnostics");
});

test("shipped files contain no personal GitHub owner", async () => {
  const packageRoot = path.resolve(import.meta.dirname, "..");
  const files = ["index.js", "client.js", "lib/sync.js", "lib/github.js", "lib/state.js", "lib/bridge.js", "lib/merge.js"];
  for (const relative of files) {
    const text = await fs.readFile(path.join(packageRoot, relative), "utf8");
    assert.equal(text.includes("Bulavackii"), false, `${relative} must not hardcode a personal GitHub owner`);
  }
  const pkg = JSON.parse(await fs.readFile(path.join(packageRoot, "package.json"), "utf8"));
  assert.notEqual(pkg.private, true, "package must be publishable");
  assert.equal(pkg.publishConfig?.access, "public");
  assert.equal(pkg.license, "MIT");
});
