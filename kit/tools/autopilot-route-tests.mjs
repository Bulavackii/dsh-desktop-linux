#!/usr/bin/env node
/**
 * Tests for phase-aware routing in dsh-skill-autopilot (2.24).
 *
 *   node tools/autopilot-route-tests.mjs
 *
 * Pure functions only: no DSH runtime, no Chrome.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  PHASE_SKILLS,
  SKILL_TOKEN_BUDGET,
  appendRouteLog,
  detectStack,
  keywordRoute,
  readMissionFor,
  routeMessage,
} from "../plugins/dsh-skill-autopilot/index.js";

const completed = [];
async function group(name, fn) {
  await fn();
  completed.push(name);
  console.log(`ok - ${name}`);
}

const costs = new Map([
  ["wow-design", 5200],
  ["ui-craft", 1500],
  ["design-system", 1800],
  ["web-build", 900],
  ["a11y-audit", 2200],
  ["visual-qa", 700],
  ["web-quality", 1400],
  ["seo", 11700],
  ["cms-ops", 2000],
  ["research-first", 980],
  ["web-research", 1300],
  ["skills-router", 1600],
  ["requirements-and-planning", 1500],
  ["dev-workflow", 1200],
  ["testing-strategy", 1100],
  ["debugging-playbook", 1000],
  ["delivery-gate", 800],
]);

const root = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-route-tests-"));

await group("keyword routing is unchanged without a mission", () => {
  const route = routeMessage("Сделай красивый лендинг для клиники, адаптив", costs, 3);
  assert.equal(route.phase, undefined);
  const names = route.skills.map((skill) => skill.name);
  assert.ok(names.includes("wow-design"), names.join(","));
  assert.ok(route.skills.length <= 3);
});

await group("keywordRoute stays exported and pure", () => {
  const route = keywordRoute("проверь доступность и контраст", costs, 2);
  assert.ok(Array.isArray(route.intents));
  assert.ok(route.skills.length <= 2);
  assert.ok(route.skills.every((skill) => costs.has(skill.name)));
});

await group("a mission makes the route phase-driven and stable", () => {
  const available = [...costs.keys()];
  const mission = { phase: "verify", profile: "standard" };
  const first = routeMessage("сделай красиво", costs, 3, { mission });
  const second = routeMessage("совсем другой текст про базу данных", costs, 3, { mission });
  assert.equal(first.phase, "verify");
  assert.deepEqual(first.skills.map((s) => s.name), second.skills.map((s) => s.name), "phase set must not drift");
  assert.ok(first.skills.every((skill) => available.includes(skill.name)));
  assert.equal(first.intents[0], "phase:verify");
});

await group("phase skills come before keyword skills", () => {
  const mission = { phase: "build", profile: "turnkey" };
  const route = routeMessage("нужен seo и мета-теги", costs, 4, { mission });
  const names = route.skills.map((skill) => skill.name);
  assert.equal(names[0], "web-build");
  assert.ok(names.includes("design-system") || names.includes("wow-design"), names.join(","));
});

await group("the token budget drops the tail but never the top skill", () => {
  const mission = { phase: "build", profile: "turnkey" };
  const route = routeMessage("seo и вёрстка", costs, 5, { mission });
  const total = route.skills.reduce((sum, skill) => sum + skill.tokens, 0);
  assert.ok(total <= SKILL_TOKEN_BUDGET + route.skills[0].tokens, `total ${total}`);
  const huge = routeMessage("seo", costs, 3, { mission: { phase: "handoff" } });
  assert.ok(huge.skills.length >= 1);
  /* a single oversized core is still delivered first, but only once */
  assert.equal(new Set(route.skills.map((skill) => skill.name)).size, route.skills.length);
});

await group("maxSkills still caps the set", () => {
  const mission = { phase: "verify", profile: "turnkey" };
  const route = routeMessage("аудит", costs, 2, { mission });
  assert.ok(route.skills.length <= 3, `got ${route.skills.length}`); // maxSkills + 1 for the phase head
  const small = routeMessage("аудит", costs, 1, { mission });
  assert.equal(small.skills.length, 2);
});

await group("detectStack reads project files, not words", () => {
  const wordpress = path.join(root, "wp");
  fs.mkdirSync(wordpress, { recursive: true });
  fs.writeFileSync(path.join(wordpress, "wp-config.php"), "<?php", "utf8");
  assert.deepEqual(detectStack(wordpress), ["wordpress"]);
  const node = path.join(root, "node");
  fs.mkdirSync(node, { recursive: true });
  fs.writeFileSync(path.join(node, "package.json"), "{}", "utf8");
  assert.deepEqual(detectStack(node), ["node"]);
  assert.deepEqual(detectStack(path.join(root, "missing")), []);
  assert.deepEqual(detectStack(""), []);
});

await group("stack skills join the route only when available", () => {
  const mission = { phase: "verify", profile: "standard" };
  const route = routeMessage("проверь", costs, 4, { mission, stack: ["wordpress"] });
  assert.ok(route.skills.some((skill) => skill.name === "cms-ops"), route.skills.map((s) => s.name).join(","));
  const withoutCms = new Map([...costs].filter(([name]) => name !== "cms-ops"));
  const fallback = routeMessage("проверь", withoutCms, 4, { mission, stack: ["wordpress"] });
  assert.ok(!fallback.skills.some((skill) => skill.name === "cms-ops"));
});

await group("readMissionFor tolerates a missing or broken file", () => {
  const project = path.join(root, "mission");
  fs.mkdirSync(path.join(project, ".dsh", "quality"), { recursive: true });
  assert.equal(readMissionFor(project), null);
  fs.writeFileSync(path.join(project, ".dsh", "quality", "mission.json"), "{not json", "utf8");
  assert.equal(readMissionFor(project), null);
  fs.writeFileSync(path.join(project, ".dsh", "quality", "mission.json"), JSON.stringify({ phase: "build", profile: "fast" }), "utf8");
  assert.equal(readMissionFor(project).phase, "build");
  assert.equal(readMissionFor(""), null);
});

await group("route log is bounded and append-only", () => {
  const project = path.join(root, "log");
  for (let index = 0; index < 510; index += 1) appendRouteLog(project, { session: "s", skills: [`skill-${index}`] });
  const file = path.join(project, ".dsh", "quality", "route.jsonl");
  const lines = fs.readFileSync(file, "utf8").split("\n").filter(Boolean);
  assert.ok(lines.length <= 500, `lines ${lines.length}`);
  assert.ok(JSON.parse(lines[lines.length - 1]).skills[0].startsWith("skill-"));
  appendRouteLog("", { session: "x" });
});

await group("every phase has a skill list", () => {
  for (const phase of ["research", "plan", "system", "build", "verify", "fix", "handoff"]) {
    assert.ok(Array.isArray(PHASE_SKILLS[phase]) && PHASE_SKILLS[phase].length > 0, phase);
  }
});

await group("image requests route to visual-studio", () => {
  const withImage = new Map([...costs, ["visual-studio", 2600]]);
  for (const text of [
    "сгенерируй обложку к статье",
    "нарисуй иллюстрацию к посту",
    "нужна картинка 1200x630 для OG-превью",
    "сделай фото товара на белом фоне",
    "подключи comfyui для картинок",
  ]) {
    const route = keywordRoute(text, withImage, 3);
    assert.ok(
      route.skills.some((skill) => skill.name === "visual-studio"),
      `${text} -> ${route.skills.map((skill) => skill.name).join(",")}`,
    );
  }
  const plainUi = keywordRoute("проверь лендинг на адаптив", withImage, 3);
  assert.ok(!plainUi.skills.some((skill) => skill.name === "visual-studio"), plainUi.skills.map((skill) => skill.name).join(","));
});

console.log(`\n${completed.length} group(s) passed`);
fs.rmSync(root, { recursive: true, force: true });
