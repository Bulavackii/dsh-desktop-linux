import assert from "node:assert/strict";
import { chooseSwarm } from "../plugins/dsh-agent-extensions/lib/swarm.js";

const agents = [
  { name: "reviewer", permission: "read-only" },
  { name: "researcher", permission: "read-only" },
  { name: "tester", permission: "read-only" },
  { name: "coordinator", permission: "read-only" },
  { name: "writer", permission: "workspace-write" },
];
const teams = [{ id: "review", members: ["reviewer", "researcher", "tester"], lead: "coordinator" }];

const narrow = chooseSwarm("Fix typo in README", teams, agents);
assert.equal(narrow.swarm, false);

const broad = chooseSwarm("Audit the release: security review, architecture, tests and latest docs comparison", teams, agents);
assert.equal(broad.swarm, true);
assert.equal(broad.preset, "review");
assert.equal(broad.lead, "coordinator");
assert.equal(broad.research, true);

const russian = chooseSwarm("Проверь безопасность и архитектуру, сравни с последними документами", [], agents);
assert.equal(russian.swarm, true);
assert.ok(russian.members.length >= 2);
assert.equal(russian.members.includes("writer"), false);

const researchTeams = [
  { id: "review", members: ["reviewer", "researcher"], lead: "coordinator" },
  { id: "research", members: ["researcher", "reviewer"], lead: "coordinator" },
];
const researchTask = chooseSwarm("Сравни последние версии API и документацию", researchTeams, agents, { threshold: 3 });
assert.equal(researchTask.preset, "research");

const disabled = chooseSwarm("Audit security architecture", teams, agents, { enabled: false });
assert.equal(disabled.swarm, false);

/* A short Russian request joined by a bare "и" is one question, not a swarm:
 * "проверь статус и дай метрику" must not pay for a team. */
const narrowRussian = chooseSwarm("Проверь статус: сколько строк в package.json у файла kit. Одна метрика, без анализа и без внешних источников.", teams, agents, { threshold: 3 });
assert.equal(narrowRussian.swarm, false, "bare 'и' must not add the multiple-areas point");
assert.ok(narrowRussian.score < 3);

const budget = chooseSwarm("Audit security architecture and compare latest docs", [], agents, { maxAgents: 2 });
assert.equal(budget.swarm, true);
assert.ok(budget.members.length <= 2);
assert.equal(budget.maxAgents, 2);

console.log("swarm router tests: OK");
