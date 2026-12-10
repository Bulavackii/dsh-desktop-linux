import assert from "node:assert/strict";

import { explainValue } from "../plugins/dsh-guardrails/index.js";
import { defaultPolicy } from "../plugins/dsh-guardrails/lib/policy.js";

const loaded = { policy: defaultPolicy() };

const deny = explainValue(loaded, { command: "rm -rf /" });
assert.equal(deny.ok, true);
assert.equal(deny.verdict.action, "deny");
assert.ok(deny.verdict.hits.length >= 1);
assert.match(deny.text, /deny/u);

const allow = explainValue(loaded, { command: "git status" });
assert.equal(allow.verdict.action, "allow");
assert.match(allow.text, /allow/u);

const key = explainValue(loaded, { path: "C:\\Users\\adm\\.ssh\\id_rsa" });
assert.equal(key.ok, true);
assert.ok(key.protectedHit?.id, "SSH key is protected");
assert.match(key.text, /protected|id_rsa|ssh/iu);

const missing = explainValue(loaded, {});
assert.equal(missing.ok, false);

console.log("guardrails explain tests: OK");
