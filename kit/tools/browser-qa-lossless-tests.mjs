import assert from "node:assert/strict";

import { toLossless } from "../plugins/dsh-browser-qa/lib/lossless.js";

const source = {
  ok: true,
  nan: Number.NaN,
  inf: Number.POSITIVE_INFINITY,
  missing: undefined,
  zero: 0,
  nested: { ratio: Number.NEGATIVE_INFINITY, name: "x", list: [1, Number.NaN, undefined, { deep: Number.POSITIVE_INFINITY }] },
  when: new Date("2026-12-09T00:00:00.000Z"),
  error: new Error("boom"),
};
source.circular = source;

const clean = toLossless(source);
assert.equal(clean.nan, null);
assert.equal(clean.inf, null);
assert.equal(clean.missing, undefined);
assert.equal("missing" in clean, false);
assert.equal(clean.zero, 0);
assert.equal(clean.nested.ratio, null);
assert.equal(clean.nested.list[1], null);
assert.equal(clean.nested.list[2], null);
assert.equal(clean.nested.list[3].deep, null);
assert.equal(clean.when, "2026-12-09T00:00:00.000Z");
assert.deepEqual(clean.error, { name: "Error", message: "boom" });
assert.equal(clean.circular, "[circular]");

const roundtrip = JSON.parse(JSON.stringify(clean));
assert.equal(roundtrip.ok, true);
assert.equal(JSON.stringify(clean).includes("NaN"), false);

console.log("browser-qa lossless tests: OK");
