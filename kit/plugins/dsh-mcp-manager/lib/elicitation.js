/**
 * MCP elicitation queue.
 *
 * A server request waits here until the user accepts, declines or cancels it
 * in the global DSH overlay. Accept validates the flat schema: strings,
 * numbers/integers, booleans and enums, bounded message/values.
 */
import crypto from "node:crypto";

const MAX_PENDING = 5;
const MAX_MESSAGE = 4_000;
const MAX_VALUE = 4_000;

function typeOf(property) {
  return property?.type === "integer" ? "number" : property?.type;
}

function validateContent(schema, content) {
  if (!content || typeof content !== "object" || Array.isArray(content)) throw new Error("elicitation: content must be an object");
  const properties = schema?.properties && typeof schema.properties === "object" ? schema.properties : {};
  const required = Array.isArray(schema?.required) ? schema.required : [];
  for (const key of Object.keys(content)) {
    if (!Object.hasOwn(properties, key)) throw new Error(`elicitation: unknown field "${key}"`);
  }
  for (const key of required) {
    if (!Object.hasOwn(content, key) || content[key] === "" || content[key] === null || content[key] === undefined) {
      throw new Error(`elicitation: "${key}" is required`);
    }
  }
  for (const [key, value] of Object.entries(content)) {
    const property = properties[key];
    const type = typeOf(property);
    if (type === "string") {
      if (typeof value !== "string") throw new Error(`elicitation: "${key}" must be a string`);
      if (Array.isArray(property.enum) && !property.enum.includes(value)) throw new Error(`elicitation: "${key}" is not an allowed value`);
      if (value.length > MAX_VALUE) throw new Error(`elicitation: "${key}" is too long`);
    } else if (type === "number") {
      if (typeof value !== "number" || !Number.isFinite(value)) throw new Error(`elicitation: "${key}" must be a number`);
      if (property.minimum !== undefined && value < property.minimum) throw new Error(`elicitation: "${key}" is below minimum`);
      if (property.maximum !== undefined && value > property.maximum) throw new Error(`elicitation: "${key}" is above maximum`);
    } else if (type === "boolean") {
      if (typeof value !== "boolean") throw new Error(`elicitation: "${key}" must be a boolean`);
    } else {
      throw new Error(`elicitation: unsupported field type for "${key}"`);
    }
  }
  return content;
}

export class ElicitationQueue {
  constructor({ timeoutMs = 5 * 60_000 } = {}) {
    this.timeoutMs = timeoutMs;
    this.pending = new Map();
    this.closed = false;
  }

  create(server, params) {
    if (this.closed) throw new Error("elicitation queue is closed");
    if (this.pending.size >= MAX_PENDING) throw new Error("elicitation: too many pending requests");
    const message = String(params?.message ?? "").trim();
    if (!message) throw new Error("elicitation: message is required");
    if (message.length > MAX_MESSAGE) throw new Error("elicitation: message is too long");
    const schema = params?.requestedSchema && typeof params.requestedSchema === "object" ? params.requestedSchema : { type: "object", properties: {} };
    const id = `elicit-${crypto.randomUUID()}`;
    let resolve;
    let reject;
    const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
    const timer = setTimeout(() => {
      this.pending.delete(id);
      reject(new Error("elicitation: timed out"));
    }, this.timeoutMs);
    timer.unref?.();
    this.pending.set(id, { id, serverId: server.id, message, schema, resolve, reject, timer, createdAt: new Date().toISOString() });
    return promise;
  }

  list() {
    return [...this.pending.values()].map((entry) => ({
      id: entry.id,
      serverId: entry.serverId,
      message: entry.message,
      schema: entry.schema,
      createdAt: entry.createdAt,
    }));
  }

  respond(id, action, content) {
    const entry = this.pending.get(String(id ?? ""));
    if (!entry) throw new Error("elicitation: request not found");
    if (!["accept", "decline", "cancel"].includes(action)) throw new Error("elicitation: invalid action");
    let payload;
    if (action === "accept") {
      payload = { action: "accept", content: validateContent(entry.schema, content) };
    } else {
      payload = { action };
    }
    clearTimeout(entry.timer);
    this.pending.delete(entry.id);
    entry.resolve(payload);
    return payload;
  }

  cancelAll(reason = "manager closed") {
    for (const entry of this.pending.values()) {
      clearTimeout(entry.timer);
      entry.reject(new Error(`elicitation: ${reason}`));
    }
    this.pending.clear();
    this.closed = true;
  }
}
