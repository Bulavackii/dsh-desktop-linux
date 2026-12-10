import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  applyTune,
  collectTuneMetrics,
  detectEnvironment,
  formatDoctor,
  formatPlan,
  formatTune,
  planActions,
  readSkillCost,
  readSkillUsage,
  tokenizeHome,
  writeTuneReport,
} from "../lib/kit-diagnostics.js";

const repoRoot = path.resolve(import.meta.dirname, "..");
const kitVersion = JSON.parse(fs.readFileSync(path.join(repoRoot, "package.json"), "utf8")).version;

function write(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text, "utf8");
}

function makeHome({ withProfile = true, withKit = true } = {}) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-kit-diag-"));
  if (withProfile) {
    const profileDir = path.join(home, "profiles", "desktop");
    const dependencies = { "@deepseek-ai/dsh-subagent-codex": "0.2.2-rc.1" };
    if (withKit) dependencies["dsh-desktop-kit"] = "link:C:/kit";
    write(
      path.join(profileDir, "package.json"),
      JSON.stringify({ name: "dsh-profile-desktop", private: true, dependencies, dsh: { profile: { bundles: withKit ? ["@deepseek-ai/dsh-base", "dsh-desktop-kit"] : ["@deepseek-ai/dsh-base"] } } }, null, 2),
    );
    if (withKit) {
      write(path.join(profileDir, "node_modules", "dsh-desktop-kit", "package.json"), JSON.stringify({ name: "dsh-desktop-kit", version: kitVersion }));
    }
  }
  write(path.join(home, "skills", "alpha", "SKILL.md"), "# Alpha\n\nShort core.\n");
  write(path.join(home, "skills", "alpha", "references", "deep.md"), "x".repeat(3200));
  write(path.join(home, "skills", "beta", "SKILL.md"), "y".repeat(20000));
  write(
    path.join(home, "skills", ".dsh-kit-skills.json"),
    JSON.stringify({ schema: 1, kitVersion, updatedAt: "2026-11-30T00:00:00.000Z", skills: { alpha: {} }, conflicts: { beta: { reason: "изменён пользователем" } } }),
  );
  write(
    path.join(home, "mcp.json"),
    JSON.stringify({
      mcpServers: {
        memory: { command: "cmd", args: ["/c", "npx", "-y", "@modelcontextprotocol/server-memory@2.1.1"], trusted: true, enabled: false, timeoutMs: 30000 },
        github: { command: "cmd", args: ["/c", "npx", "-y", "@modelcontextprotocol/server-github"], trusted: false, enabled: true, timeoutMs: 30000 },
      },
    }),
  );
  write(path.join(home, "kit.settings.json"), JSON.stringify({ researchFirst: true, autoScaffold: true, swarm: { enabled: true, threshold: 5, maxAgents: 6 } }, null, 2));
  const now = Date.now();
  write(
    path.join(home, "quality", "skill-usage.jsonl"),
    [
      JSON.stringify({ skill: "alpha", at: new Date(now - 1000).toISOString() }),
      JSON.stringify({ skill: "alpha", at: new Date(now - 2000).toISOString() }),
      JSON.stringify({ skill: "beta", at: new Date(now - 3000).toISOString() }),
      JSON.stringify({ skill: "old", at: new Date(now - 90 * 24 * 60 * 60 * 1000).toISOString() }),
    ].join("\n"),
  );
  return home;
}

/* Environment */
{
  const home = makeHome();
  const env = detectEnvironment({ home, repoPath: repoRoot, skipExternal: true });
  assert.equal(env.profile.exists, true);
  assert.equal(env.profile.kitBundled, true);
  assert.equal(env.profile.installedKitVersion, kitVersion);
  assert.equal(env.profile.linked, false);
  assert.equal(env.kit.version, kitVersion);
  assert.equal(env.skills.count, 2);
  assert.equal(env.skills.packaged, 1);
  assert.deepEqual(env.skills.conflicts, ["beta"]);
  assert.deepEqual(env.mcp.pending, ["github"]);
  assert.ok(env.problems.some((problem) => problem.code === "mcp-untrusted"));
  assert.ok(env.problems.some((problem) => problem.code === "pinned-dsh-packages"));
  assert.ok(env.problems.some((problem) => problem.code === "skill-conflicts"));
  const doctor = formatDoctor(env);
  assert.ok(doctor.includes("диагностика"));
  assert.ok(doctor.includes("MCP"));
  assert.ok(doctor.includes("beta"));
  assert.ok(!doctor.includes(home), "doctor must tokenise %DSH_HOME%");
  assert.equal(tokenizeHome(`path ${home} end`, home), "path %DSH_HOME% end");

  const plan = planActions(env);
  assert.equal(plan.steps.length, 7);
  assert.equal(plan.blocked, false);
  assert.equal(plan.steps.find((step) => step.id === "package").status, "done");
  assert.equal(plan.steps.find((step) => step.id === "bundle").status, "done");
  const planText = formatPlan(plan, env);
  assert.ok(planText.includes("план установки"));
  assert.ok(planText.includes("[done]") || planText.includes("[ok]"));
  fs.rmSync(home, { recursive: true, force: true });
}

/* Missing profile blocks the plan */
{
  const home = makeHome({ withProfile: false });
  const env = detectEnvironment({ home, repoPath: repoRoot, skipExternal: true });
  assert.equal(env.profile.exists, false);
  const plan = planActions(env);
  assert.equal(plan.blocked, true);
  assert.equal(plan.steps.find((step) => step.id === "package").status, "todo");
  assert.ok(formatPlan(plan, env).includes("блокеры"));
  fs.rmSync(home, { recursive: true, force: true });
}

/* Skill cost and usage */
{
  const home = makeHome();
  const cost = readSkillCost(repoRoot);
  assert.ok(cost.rows.length >= 30, "repository skills are readable");
  assert.ok(cost.totalTokens > 0);
  assert.equal(Math.round(cost.totalTokens), cost.totalTokens);

  const usage = readSkillUsage(home);
  assert.equal(usage.available, true);
  assert.equal(usage.events, 3);
  assert.deepEqual(usage.bySkill.find((item) => item.name === "alpha"), { name: "alpha", count: 2 });
  assert.equal(usage.bySkill.some((item) => item.name === "old"), false);

  const quiet = readSkillUsage(path.join(home, "nowhere"));
  assert.equal(quiet.available, false);
  fs.rmSync(home, { recursive: true, force: true });
}

/* Tune: report, write and apply */
{
  const home = makeHome();
  const fakeRepo = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-kit-repo-"));
  write(path.join(fakeRepo, "package.json"), JSON.stringify({ name: "dsh-desktop-kit", version: "9.9.9" }));
  write(path.join(fakeRepo, "skills", "alpha", "SKILL.md"), "# Alpha\n\nShort core.\n");
  write(path.join(fakeRepo, "skills", "alpha", "references", "deep.md"), "x".repeat(3200));
  write(path.join(fakeRepo, "skills", "beta", "SKILL.md"), "y".repeat(20000));
  const report = collectTuneMetrics({ home, repoPath: fakeRepo, now: new Date("2026-12-01T00:00:00.000Z") });
  assert.equal(report.kitVersion, "9.9.9");
  assert.equal(report.skills.count, 2);
  assert.equal(report.skills.maxSkill, "beta");
  assert.ok(report.skills.maxTokens > 6000);
  assert.ok(report.skills.over.some((row) => row.name === "beta"));
  assert.ok(report.recommendations.some((item) => item.id === "skill-core-beta"));
  assert.ok(report.recommendations.some((item) => item.id === "mcp-untrusted"));
  assert.equal(report.usage.events, 3);

  const reportFile = writeTuneReport(home, report);
  assert.equal(reportFile, path.join(home, "kit-tune.json"));
  const stored = JSON.parse(fs.readFileSync(reportFile, "utf8"));
  assert.equal(stored.schema, 1);
  assert.equal(stored.skills.count, 2);
  assert.ok(fs.statSync(reportFile).size > 0);

  const applied = applyTune(home, report, { now: new Date("2026-12-01T00:05:00.000Z") });
  assert.ok(applied.settingsFile.endsWith("kit.settings.json"));
  assert.ok(applied.backup && fs.existsSync(applied.backup), "settings backup is created");
  const settings = JSON.parse(fs.readFileSync(applied.settingsFile, "utf8"));
  assert.equal(settings.researchFirst, true, "existing settings are preserved");
  assert.equal(settings.tuning.kitVersion, "9.9.9");
  assert.equal(settings.tuning.skillCatalogTokens, report.skills.totalTokens);
  assert.ok(Array.isArray(settings.tuning.recommendations));

  const text = formatTune(report, applied);
  assert.ok(text.includes("замеры"));
  assert.ok(text.includes("Рекомендации"));
  assert.ok(text.includes("Бэкап"));
  fs.rmSync(home, { recursive: true, force: true });
  fs.rmSync(fakeRepo, { recursive: true, force: true });
}

console.log("kit-diagnostics tests: OK");
