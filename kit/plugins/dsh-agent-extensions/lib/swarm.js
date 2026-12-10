/**
 * Automatic swarm router.
 *
 * The model (or a future host hook) calls `project_agent action=auto`.
 * A cheap deterministic score decides whether a narrow task should run alone
 * or whether a read-only team + lead is worth the tokens. No LLM call here.
 */
import fs from "node:fs";
import path from "node:path";

import { readSettings } from "./settings.js";

const BROAD = [
  /(?:audit|review|architecture|security|migration|refactor|research|compare|analy[sz]e|investigate)/iu,
  /(?:провер|ревью|архитектур|безопас|миграц|рефактор|исслед|сравн|проанализ|разбер)/iu,
];
const EXTERNAL = [
  /(?:latest|current|price|pricing|version|release|docs?|documentation|rfc|standard|benchmark|cve)/iu,
  /(?:последн|актуальн|цен|тариф|верси|релиз|документац|стандарт|бенчмарк|уязвим)/iu,
];
/* A bare Russian "и" is far too common to signal several areas: "проверь X и Y"
 * is one question. Only explicit "plus/also" (or the English equivalents) count. */
const MULTI = [/\b(?:and|plus|also)\b/iu, /(?:^|\s)(?:плюс|также)(?:\s|$)/iu];
/* UI work is where a read-only swarm pays for itself: screenshots, contrast,
 * admin edits and metrics are independent checks of the same page. */
const UI = [/\b(?:ui|ux|layout|css|page|site|design|responsive|mobile|tablet)\b/iu, /(?:вёрстк|верстк|дизайн|страниц|сайт|адаптив|мобил|планшет|интерфейс|лендинг)/iu];

export function loadSwarmOptions(projectRoot) {
  try {
    const parsed = JSON.parse(fs.readFileSync(path.join(projectRoot, ".dsh", "swarm.json"), "utf8"));
    return { enabled: parsed.enabled !== false, threshold: Number(parsed.threshold) || 3, maxAgents: Math.max(2, Math.min(6, Number(parsed.maxAgents) || 4)) };
  } catch {
    const global = readSettings().swarm;
    return { enabled: global.enabled !== false, threshold: global.threshold, maxAgents: global.maxAgents };
  }
}

export function chooseSwarm(task, teams = [], agents = [], options = {}) {
  const text = String(task ?? "").trim();
  if (options.enabled === false) return { swarm: false, score: 0, reason: "auto-swarm disabled" };
  const threshold = Number.isFinite(options.threshold) ? options.threshold : 3;
  let score = 0;
  const reasons = [];
  if (text.length > 180) { score += 1; reasons.push("long task"); }
  if (BROAD.some((pattern) => pattern.test(text))) { score += 2; reasons.push("broad/quality task"); }
  if (EXTERNAL.some((pattern) => pattern.test(text))) { score += 1; reasons.push("external facts"); }
  if (MULTI.some((pattern) => pattern.test(text))) { score += 1; reasons.push("multiple areas"); }
  if ((text.match(/,/gu) ?? []).length >= 2) { score += 1; reasons.push("several deliverables"); }

  const readOnly = agents.filter((agent) => agent.permission === "read-only");
  if (readOnly.length < 2) return { swarm: false, score, reasons, reason: "need at least two read-only agents" };
  if (score < threshold) return { swarm: false, score, reasons, reason: `score ${score} < ${threshold}` };

  const maxAgents = Math.max(2, Math.min(6, Number(options.maxAgents) || 4));
  const research = EXTERNAL.some((pattern) => pattern.test(text));
  const ui = UI.some((pattern) => pattern.test(text));
  const readOnlyNames = new Set(readOnly.map((agent) => agent.name));
  const lead = readOnly.find((agent) => /^(?:lead|coordinator|orchestrator)$/iu.test(agent.name))?.name ?? "";
  const candidates = readOnly.filter((agent) => agent.name !== lead);

  const preferredPresets = research ? ["research", "audit"] : ui ? ["web-accept", "review", "security", "audit"] : ["review", "security", "audit"];
  const presets = teams
    .filter((team) => Array.isArray(team.members) && team.members.length >= 2)
    .map((team) => ({ team, score: preferredPresets.indexOf(team.id) }))
    .filter((item) => item.team.members.every((name) => readOnlyNames.has(name)))
    .sort((a, b) => (a.score < 0 ? 99 : a.score) - (b.score < 0 ? 99 : b.score));
  const chosen = presets[0]?.team ?? null;
  if (chosen) {
    const members = chosen.members.filter((name) => name !== lead).slice(0, maxAgents);
    if (members.length >= 2) {
      return { swarm: true, score, reasons, research, maxAgents, preset: chosen.id, members, lead: chosen.lead || lead };
    }
  }

  const preferred = ["ui-critic", "a11y", "reviewer", "cms-ops", "researcher", "verifier", "security", "performance"];
  const members = candidates
    .slice()
    .sort((a, b) => (preferred.indexOf(a.name) + 1 || 99) - (preferred.indexOf(b.name) + 1 || 99))
    .slice(0, maxAgents)
    .map((agent) => agent.name);
  if (members.length < 2) return { swarm: false, score, reasons, reason: "not enough non-lead read-only agents" };
  return { swarm: true, score, reasons, research, maxAgents, preset: "", members, lead };
}
