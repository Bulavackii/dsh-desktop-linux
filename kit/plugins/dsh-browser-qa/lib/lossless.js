/**
 * Make a tool result strictly lossless-JSON.
 *
 * DSH rejects a tool result that contains NaN, Infinity, undefined or a
 * function ("value is not lossless JSON"). Browser metrics legitimately
 * produce those on empty pages (division by zero, missing perf entries), so
 * every browser_qa result passes through this normaliser.
 */
export function toLossless(value, seen = new WeakSet()) {
  if (value === null || value === undefined) return null;
  const kind = typeof value;
  if (kind === "string" || kind === "boolean") return value;
  if (kind === "number") return Number.isFinite(value) ? value : null;
  if (kind === "bigint") return value.toString();
  if (kind === "function" || kind === "symbol") return null;
  if (kind !== "object") return null;
  if (seen.has(value)) return "[circular]";
  seen.add(value);
  if (Array.isArray(value)) return value.map((item) => toLossless(item, seen));
  if (value instanceof Date) return value.toISOString();
  if (value instanceof Error) return { name: value.name, message: value.message };
  if (value instanceof Map) return Object.fromEntries([...value.entries()].map(([key, item]) => [String(key), toLossless(item, seen)]));
  if (value instanceof Set) return [...value].map((item) => toLossless(item, seen));
  if (ArrayBuffer.isView(value)) return Array.from(value);
  const out = {};
  for (const [key, item] of Object.entries(value)) {
    if (item === undefined) continue;
    out[key] = toLossless(item, seen);
  }
  return out;
}
