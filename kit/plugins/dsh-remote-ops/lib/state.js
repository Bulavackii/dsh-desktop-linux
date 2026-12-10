/**
 * Host state probe and cross-host diff.
 *
 * The probe is one POSIX script; every line it prints becomes `key=value`.
 * A project can override it with `probe` in `.dsh/hosts.json`, which is the
 * right place for CMS-specific versions (Laravel, PHP, PostgreSQL, theme).
 */

export function probeScript(host) {
  if (host?.probe) return host.probe;
  const root = host?.root ? host.root.replace(/'/gu, `'\\''`) : "/var/www";
  return [
    `root='${root}'`,
    'echo "uname=$(uname -sr)"',
    'echo "php=$(php -v 2>/dev/null | head -1 | cut -d\' \' -f2)"',
    'echo "git=$(git -C "$root" rev-parse --short HEAD 2>/dev/null)"',
    'echo "env_keys=$(grep -cE \'^[A-Za-z0-9_]+=\' "$root/.env" 2>/dev/null || echo 0)"',
    'echo "updates=$(ls "$root/storage/app/updates" 2>/dev/null | tail -1)"',
    'echo "release=$(ls /var/www/updates/download 2>/dev/null | sort -V | tail -1)"',
  ].join("; ");
}

/** `key=value` lines -> plain object; unknown lines are ignored. */
export function parseState(output) {
  const state = {};
  for (const line of String(output ?? "").split("\n")) {
    const at = line.indexOf("=");
    if (at <= 0) continue;
    const key = line.slice(0, at).trim();
    const value = line.slice(at + 1).trim().replace(/^["']|["']$/gu, "");
    if (!/^[a-z0-9_]+$/iu.test(key)) continue;
    state[key] = value;
  }
  return state;
}

/** Compare two hosts' state maps. */
export function diffState(left, right, leftName = "a", rightName = "b") {
  const rows = [];
  const keys = [...new Set([...Object.keys(left ?? {}), ...Object.keys(right ?? {})])].sort();
  for (const key of keys) {
    const a = left?.[key];
    const b = right?.[key];
    if (a === b) continue;
    rows.push({
      key,
      [leftName]: a ?? "(нет)",
      [rightName]: b ?? "(нет)",
      kind: a === undefined ? "only-right" : b === undefined ? "only-left" : "changed",
    });
  }
  return rows;
}

export function formatState(hostName, state) {
  const keys = Object.keys(state ?? {});
  if (keys.length === 0) return `${hostName}: пусто (проверьте probe в .dsh/hosts.json)`;
  return [`${hostName}:`, ...keys.map((key) => `  ${key} = ${state[key] || "—"}`)].join("\n");
}

export function formatDiff(rows, leftName, rightName) {
  if (rows.length === 0) return `Расхождений между ${leftName} и ${rightName} нет.`;
  const head = `Расхождения ${leftName} ↔ ${rightName}: ${rows.length}`;
  const body = rows.slice(0, 40).map((row) => `  ${row.key}: ${row[leftName]} ↔ ${row[rightName]}${row.kind === "changed" ? "" : " (нет на одной стороне)"}`);
  return [head, ...body].join("\n");
}
