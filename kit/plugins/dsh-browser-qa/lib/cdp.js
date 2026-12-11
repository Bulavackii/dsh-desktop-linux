/**
 * Minimal Chrome DevTools Protocol client.
 *
 * Uses the WebSocket client built into Node.js (22+/24) so the plugin has no
 * npm dependencies. Only request/response plus named events are implemented —
 * enough for Page, Runtime, Log and Emulation domains used by browser_qa.
 */
export class Cdp {
  constructor(webSocketUrl, options = {}) {
    if (typeof webSocketUrl !== "string" || webSocketUrl.length === 0) {
      throw new Error("CDP websocket URL is empty");
    }
    if (typeof WebSocket !== "function") {
      throw new Error("This Node.js runtime has no built-in WebSocket (Node 22+ is required)");
    }
    this.webSocketUrl = webSocketUrl;
    this.ws = null;
    this.nextId = 0;
    this.pending = new Map();
    this.listeners = new Map();
    this.closeWaiters = new Set();
    this.closed = false;
    // A cold Windows runner can take longer than 15 s to commit the first
    // navigation; the session budget still bounds the whole call.
    this.sendTimeoutMs = options.sendTimeoutMs ?? 30_000;
  }

  async connect(timeoutMs = 10_000) {
    const ws = new WebSocket(this.webSocketUrl);
    this.ws = ws;
    try {
      await new Promise((resolve, reject) => {
        let settled = false;
        const timer = setTimeout(() => {
          if (settled) return;
          settled = true;
          cleanup();
          reject(new Error("CDP websocket connect timeout"));
        }, timeoutMs);
        if (typeof timer.unref === "function") timer.unref();
        const cleanup = () => {
          clearTimeout(timer);
          ws.removeEventListener("open", onOpen);
          ws.removeEventListener("error", onError);
          ws.removeEventListener("close", onClose);
        };
        const onOpen = () => {
          if (settled) return;
          settled = true;
          cleanup();
          resolve();
        };
        const onError = () => {
          if (settled) return;
          settled = true;
          cleanup();
          reject(new Error("CDP websocket connection error"));
        };
        const onClose = () => {
          if (settled) return;
          settled = true;
          cleanup();
          reject(new Error("CDP websocket closed before it opened"));
        };
        ws.addEventListener("open", onOpen);
        ws.addEventListener("error", onError);
        ws.addEventListener("close", onClose);
      });
    } catch (error) {
      try {
        ws.close();
      } catch {
        /* already closed */
      }
      this.ws = null;
      this.closed = true;
      throw error;
    }
    this.closed = false;
    ws.addEventListener("message", (event) => this.handleMessage(event.data));
    ws.addEventListener("close", () => this.handleClose());
    ws.addEventListener("error", () => {
      /* a close event follows; pending calls will be rejected there */
    });
    return this;
  }

  isClosed() {
    return this.closed || this.ws === null;
  }

  handleMessage(raw) {
    let text;
    if (typeof raw === "string") text = raw;
    else if (raw instanceof ArrayBuffer) text = Buffer.from(raw).toString("utf8");
    else if (ArrayBuffer.isView(raw)) text = Buffer.from(raw.buffer, raw.byteOffset, raw.byteLength).toString("utf8");
    else text = String(raw ?? "");
    let message;
    try {
      message = JSON.parse(text);
    } catch {
      return;
    }
    if (message === null || typeof message !== "object") return;
    if (message.id !== undefined) {
      const pending = this.pending.get(message.id);
      if (pending === undefined) return;
      this.pending.delete(message.id);
      clearTimeout(pending.timer);
      if (message.error) pending.reject(new Error(message.error.message || "CDP request failed"));
      else pending.resolve(message.result);
      return;
    }
    if (typeof message.method !== "string") return;
    const listeners = this.listeners.get(message.method);
    if (!listeners || listeners.size === 0) return;
    for (const listener of [...listeners]) {
      try {
        listener(message.params ?? {});
      } catch {
        /* a listener must never break the protocol loop */
      }
    }
  }

  handleClose() {
    if (this.closed) return;
    this.closed = true;
    this.ws = null;
    const error = new Error("CDP connection closed");
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer);
      pending.reject(error);
    }
    this.pending.clear();
    for (const fail of [...this.closeWaiters]) {
      try {
        fail(error);
      } catch {
        /* ignore */
      }
    }
    this.closeWaiters.clear();
  }

  send(method, params = {}, timeoutMs = this.sendTimeoutMs) {
    if (this.isClosed()) return Promise.reject(new Error(`CDP connection is closed (${method})`));
    const id = (this.nextId += 1);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP timeout: ${method} (${timeoutMs} ms)`));
      }, timeoutMs);
      if (typeof timer.unref === "function") timer.unref();
      this.pending.set(id, { resolve, reject, timer, method });
      try {
        this.ws.send(JSON.stringify({ id, method, params }));
      } catch (error) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    });
  }

  /** Subscribe to a CDP event; returns an unsubscribe function. */
  on(method, listener) {
    if (typeof listener !== "function") throw new Error("CDP listener must be a function");
    if (!this.listeners.has(method)) this.listeners.set(method, new Set());
    this.listeners.get(method).add(listener);
    return () => {
      const listeners = this.listeners.get(method);
      if (!listeners) return;
      listeners.delete(listener);
      if (listeners.size === 0) this.listeners.delete(method);
    };
  }

  /** Resolve on the next event, reject on timeout or connection close. */
  once(method, timeoutMs = 15_000) {
    return new Promise((resolve, reject) => {
      let settled = false;
      let off = null;
      const finish = (callback, value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (off) off();
        this.closeWaiters.delete(fail);
        callback(value);
      };
      const fail = (error) => finish(reject, error);
      const timer = setTimeout(() => finish(reject, new Error(`CDP event timeout: ${method} (${timeoutMs} ms)`)), timeoutMs);
      if (typeof timer.unref === "function") timer.unref();
      this.closeWaiters.add(fail);
      off = this.on(method, (params) => finish(resolve, params));
    });
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    const error = new Error("CDP client closed");
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer);
      pending.reject(error);
    }
    this.pending.clear();
    for (const fail of [...this.closeWaiters]) {
      try {
        fail(error);
      } catch {
        /* ignore */
      }
    }
    this.closeWaiters.clear();
    this.listeners.clear();
    const ws = this.ws;
    this.ws = null;
    try {
      ws?.close();
    } catch {
      /* already closed */
    }
  }
}
