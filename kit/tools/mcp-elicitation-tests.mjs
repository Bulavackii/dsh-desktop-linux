import assert from "node:assert/strict";
import { ElicitationQueue } from "../plugins/dsh-mcp-manager/lib/elicitation.js";

const queue = new ElicitationQueue();
const schema = {
  type: "object",
  properties: {
    name: { type: "string", description: "Your name" },
    count: { type: "integer", minimum: 1, maximum: 10 },
    mode: { type: "string", enum: ["fast", "safe"] },
    confirm: { type: "boolean" },
  },
  required: ["name"],
};
const server = { id: "srv" };
const promise = queue.create(server, { message: "Please fill this", requestedSchema: schema });
const list = queue.list();
assert.equal(list.length, 1);
assert.equal(list[0].serverId, "srv");
assert.equal(list[0].message, "Please fill this");

const result = queue.respond(list[0].id, "accept", { name: "Ada", count: 3, mode: "safe", confirm: true });
assert.deepEqual(result, { action: "accept", content: { name: "Ada", count: 3, mode: "safe", confirm: true } });
assert.deepEqual(await promise, result);
assert.equal(queue.list().length, 0);

const declined = queue.create(server, { message: "Skip?", requestedSchema: schema });
const declinedId = queue.list()[0].id;
queue.respond(declinedId, "decline");
assert.deepEqual(await declined, { action: "decline" });

const invalid = queue.create(server, { message: "Validate", requestedSchema: schema });
const invalidId = queue.list()[0].id;
assert.throws(() => queue.respond(invalidId, "accept", { count: 2 }), /required/u);
assert.throws(() => queue.respond(invalidId, "accept", { name: "Ada", extra: "x" }), /unknown field/u);
assert.throws(() => queue.respond(invalidId, "accept", { name: "Ada", count: 99 }), /above maximum/u);
assert.throws(() => queue.respond("missing", "accept", {}), /not found/u);
queue.respond(invalidId, "cancel");
assert.deepEqual(await invalid, { action: "cancel" });

const disabled = queue.create(server, { message: "No schema", requestedSchema: {} });
const disabledId = queue.list()[0].id;
queue.respond(disabledId, "accept", {});
assert.deepEqual(await disabled, { action: "accept", content: {} });

queue.cancelAll();
console.log("mcp elicitation tests: OK");
