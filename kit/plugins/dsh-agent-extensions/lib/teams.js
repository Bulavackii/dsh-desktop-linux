/**
 * Team presets: `.dsh/teams/<name>.json`.
 *
 * Example:
 * {
 *   "name": "review",
 *   "members": ["reviewer", "researcher", "tester"],
 *   "lead": "coordinator"
 * }
 */
import fs from "node:fs";
import path from "node:path";

export function teamsDir(projectRoot, dshDir) {
  return path.join(dshDir ?? path.join(projectRoot, ".dsh"), "teams");
}

export function loadTeams(projectRoot, dshDir) {
  const dir = teamsDir(projectRoot, dshDir);
  let files = [];
  try {
    files = fs.readdirSync(dir).filter((file) => file.endsWith(".json"));
  } catch {
    return [];
  }
  const teams = [];
  for (const file of files.sort()) {
    try {
      const parsed = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"));
      const members = Array.isArray(parsed.members) ? parsed.members.map((item) => String(item).trim()).filter(Boolean) : [];
      if (members.length < 2 || members.length > 6) continue;
      teams.push({
        id: file.slice(0, -5),
        name: String(parsed.name ?? file.slice(0, -5)),
        members: [...new Set(members)],
        lead: typeof parsed.lead === "string" ? parsed.lead.trim() : "",
        description: typeof parsed.description === "string" ? parsed.description : "",
      });
    } catch {
      /* skip malformed preset */
    }
  }
  return teams;
}

export function findTeam(projectRoot, dshDir, id) {
  const key = String(id ?? "").trim();
  return loadTeams(projectRoot, dshDir).find((team) => team.id === key || team.name === key) ?? null;
}
