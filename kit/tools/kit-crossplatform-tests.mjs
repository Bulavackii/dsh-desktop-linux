#!/usr/bin/env node
/**
 * Cross-platform tests for the kit's install/diagnostics layer and the platform-specific fixes.
 *
 * Runs everywhere Node runs, touches only temporary directories and never starts DeepSeek Harness:
 *
 *   node --test tools/kit-crossplatform-tests.mjs
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

import {
  compareVersions,
  detectEnvironment,
  inspectProfile,
  planInstall,
  resolveDshHome,
} from "./kit-env.mjs";
import { splitCommand } from "../plugins/dsh-quality-pipeline/lib/acceptance.js";
import { npxInvocation } from "../plugins/dsh-mcp-manager/lib/catalog.js";

/** Create a throwaway DSH home with one profile manifest. */
function makeHome(manifest = { dependencies: {}, dsh: { profile: { bundles: [] } } }) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "kit-cp-test-"));
  const profile = path.join(root, "profiles", "desktop");
  fs.mkdirSync(profile, { recursive: true });
  fs.writeFileSync(path.join(profile, "package.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  return root;
}

test("resolveDshHome honours an explicit path and DSH_HOME", () => {
  const previous = process.env.DSH_HOME;
  try {
    assert.equal(resolveDshHome("/tmp/explicit-home"), path.resolve("/tmp/explicit-home"));
    process.env.DSH_HOME = "/tmp/from-env-home";
    assert.equal(resolveDshHome(), path.resolve("/tmp/from-env-home"));
  } finally {
    if (previous === undefined) delete process.env.DSH_HOME;
    else process.env.DSH_HOME = previous;
  }
});

test("compareVersions orders semver-ish kit versions", () => {
  assert.equal(compareVersions("2.40.1", "2.40.0"), 1);
  assert.equal(compareVersions("2.40.0", "2.40.0"), 0);
  assert.equal(compareVersions("2.9.0", "2.10.0"), -1);
});

test("inspectProfile reports an empty profile and a linked package", () => {
  const home = makeHome();
  const empty = inspectProfile({ dshHome: home, profile: "desktop" });
  assert.equal(empty.manifestExists, true);
  assert.equal(empty.dependency, undefined);
  assert.equal(empty.bundleEnabled, false);
  assert.equal(empty.packageKind, "missing");
  assert.equal(empty.stale.length, 0);

  const nodeModules = path.join(home, "profiles", "desktop", "node_modules");
  fs.mkdirSync(nodeModules, { recursive: true });
  fs.mkdirSync(path.join(nodeModules, "dsh-desktop-kit_tmp_123"));
  const linked = inspectProfile({ dshHome: home, profile: "desktop" });
  assert.equal(linked.stale.length, 1);
});

test("planInstall blocks a missing profile and warns about a running host", () => {
  const home = makeHome();
  const environment = detectEnvironment({ dshHome: home, profile: "desktop", skipExternal: true });
  assert.equal(environment.ok, true);
  assert.equal(environment.installed, false);
  assert.equal(environment.plan.steps.length >= 4, true);

  const blocked = planInstall({ ...environment, profile: { ...environment.profile, manifestExists: false } });
  assert.equal(blocked.blocked, true);
  assert.match(blocked.problems.join("\n"), /профиль/u);

  const warned = planInstall({ ...environment, hostRunning: true });
  assert.equal(warned.blocked, false);
  assert.match(warned.warnings.join("\n"), /запущен/u);
});

test("planInstall warns about a stale Windows pnpm temp folder", () => {
  const home = makeHome();
  fs.mkdirSync(path.join(home, "profiles", "desktop", "node_modules", "dsh-desktop-kit_tmp_x"), { recursive: true });
  const environment = detectEnvironment({ dshHome: home, profile: "desktop", skipExternal: true });
  assert.match(environment.plan.warnings.join("\n"), /EPERM/u);
});

test("splitCommand keeps Windows backslashes and still rejects shell syntax", () => {
  const windowsPath = "node C:\\projects\\qa.mjs audit";
  const parsed = splitCommand(windowsPath);
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.argv, ["node", "C:\\projects\\qa.mjs", "audit"]);

  const quoted = splitCommand('node "C:\\Program Files\\qa.mjs" --url "https://x"');
  assert.deepEqual(quoted.argv, ["node", "C:\\Program Files\\qa.mjs", "--url", "https://x"]);

  for (const bad of ["npm test && rm -rf /", "npm test | tee log", "node x; rm -rf /", "echo `whoami`"]) {
    assert.equal(splitCommand(bad).ok, false, `should reject: ${bad}`);
  }
});

test("npxInvocation uses cmd.exe only on Windows", () => {
  const invocation = npxInvocation(["-y", "package", "{cwd}"]);
  if (process.platform === "win32") {
    assert.match(invocation.command, /cmd|cmd\.exe/iu);
    assert.deepEqual(invocation.args.slice(0, 4), ["/d", "/s", "/c", "npx"]);
    assert.deepEqual(invocation.args.slice(4), ["-y", "package", "{cwd}"]);
  } else {
    assert.equal(invocation.command, "npx");
    assert.deepEqual(invocation.args, ["-y", "package", "{cwd}"]);
  }
});

test("browser_qa profile directory targets a snap-writable path on Linux", () => {
  const source = fs.readFileSync(new URL("../plugins/dsh-browser-qa/lib/chrome.js", import.meta.url), "utf8");
  assert.match(source, /Snap", "chromium", "dsh-browser-qa"/u, "snap-writable base is missing");
  assert.match(source, /DSH_BROWSER_QA_TMP/u, "override variable is missing");
  assert.match(source, /detached: process\.platform !== "win32"/u, "process-group kill needs detached spawn");
});
