/**
 * Release action: run the mission's release steps and close G13.
 *
 * Steps are ordinary commands (no shell, same runner as acceptance), so a
 * signed-package release becomes evidence instead of a memory exercise.
 */
const MAX_OUT = 1600;

export async function releaseAction({ cwd, args, deps }) {
  const { readMission, writeMission, appendEvidence, passGate, failGate, runAcceptance, applyAcceptanceRows, formatAcceptance, parseList } = deps;
  const mission = readMission(cwd);
  if (!mission) return { ok: false, text: 'Миссии нет: quality_gate action=start task="…"' };
  const steps = mission.release?.steps ?? [];
  if (steps.length === 0) {
    return {
      ok: false,
      mission,
      text:
        "Шаги релиза не заданы. Добавьте их при старте: " +
        'release=[{"title":"build+sign","command":"php artisan release:build 3.10.79 …"},{"title":"publish","command":"…"}] ' +
        "или через action=start с полем release.",
    };
  }
  if (args?.run !== true) {
    const lines = ["Релиз: " + steps.length + " шагов (dry-run)"];
    for (const step of steps) {
      lines.push("- " + step.id + " " + step.title + (step.command ? " :: " + step.command : " (нет команды)") + " [" + step.status + "]");
    }
    lines.push("Запуск: action=release run=true");
    return { ok: true, mission, text: lines.join("\n") };
  }
  const shim = { acceptance: steps.map((step) => ({ ...step })) };
  const rows = await runAcceptance({ cwd, mission: shim, only: parseList(args?.only) });
  applyAcceptanceRows(shim, rows);
  mission.release = { steps: shim.acceptance };
  writeMission(cwd, mission);
  for (const row of rows) {
    appendEvidence(cwd, { kind: "release", gate: "G13", value: row.status, note: (row.id + " " + row.title).slice(0, 300) });
  }
  const passed = rows.filter((row) => row.status === "pass").length;
  const allPass = rows.length > 0 && passed === rows.length;
  const evidence = "release " + passed + "/" + rows.length + " PASS (" + rows.map((row) => row.id).join(",") + ")";
  if (allPass) passGate(mission, "G13", { evidence });
  else failGate(mission, "G13", { evidence });
  writeMission(cwd, mission);
  const summary = formatAcceptance(rows).slice(0, MAX_OUT * 4);
  return {
    ok: allPass,
    mission,
    release: rows,
    text: summary + (allPass ? "\nГейт G13 закрыт автоматически." : "\nG13 остаётся открытым."),
  };
}
