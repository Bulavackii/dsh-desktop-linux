import assert from "node:assert/strict";
import { registerPermissionsApi } from "../plugins/dsh-guardrails/lib/api.js";

const roots = [];
const routes = new Map();
const ctx = {
  logger: { warn() {}, info() {}, debug() {} },
  get(name) {
    if (name === "sessions") {
      return {
        list: () => [{ header: { cwd: "C:/work/demo" } }],
        get: (id) => id === "s1" ? { header: { cwd: "C:/work/demo" } } : undefined,
      };
    }
    if (name === "permissionPresets") {
      return {
        catalog: () => ({
          defaultPreset: "workspace",
          options: [
            { value: "read", name: "Read Only", description: "read" },
            { value: "workspace", name: "Workspace Write", description: "workspace" },
          ],
        }),
        current: () => "workspace",
        resolve: (name) => name === "workspace"
          ? { sandbox: "workspace-write", approval: "ask", description: "workspace write" }
          : { sandbox: "read-only", approval: "ask", description: "read only" },
        optionOf: (name) => name === "workspace"
          ? { value: "workspace", name: "Workspace Write", description: "workspace write" }
          : { value: "read", name: "Read Only", description: "read only" },
      };
    }
    return undefined;
  },
  effect(fn) { return fn(); },
  connection: { fetch: { register(route) { routes.set(route.path, route); return () => {}; } } },
};

registerPermissionsApi(ctx);
const route = routes.get("/api/dsh-guardrails/permissions");
assert.ok(route, "permissions route registered");
const response = await route.fetch(new Request("http://localhost/api/dsh-guardrails/permissions", {
  method: "POST",
  body: JSON.stringify({ type: "client-request", rpcId: "p1", method: "dsh-guardrails/permissions", payload: { sessionId: "s1" } }),
}));
const body = await response.json();
assert.equal(body.result.ok, true);
assert.equal(body.result.value.project, "C:/work/demo");
assert.equal(body.result.value.preset.current, "workspace");
assert.equal(body.result.value.preset.spec.sandbox, "workspace-write");
assert.equal(body.result.value.preset.catalog.options.length, 2);
assert.ok(Array.isArray(body.result.value.guard.rules));
assert.ok(Array.isArray(body.result.value.guard.protectedPaths));
console.log("permissions UI tests: OK");
