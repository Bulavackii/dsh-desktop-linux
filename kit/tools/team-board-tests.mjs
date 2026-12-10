import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { addTask, postMessage, readBoard, updateTask } from "../plugins/dsh-agent-extensions/lib/board.js";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-board-"));
fs.mkdirSync(path.join(root, ".dsh"), { recursive: true });
const posted = postMessage(root, { teamId: "t1", from: "reviewer", text: "Use sk-1234567890abcdefgh and token=supersecret" });
assert.equal(posted.root, root);
assert.doesNotMatch(posted.message.text, /supersecret|sk-1234567890/u);
const task = addTask(root, { teamId: "t1", title: "Check auth", owner: "reviewer" });
assert.equal(task.task.status, "open");
assert.equal(task.task.ready, true);
const dependent = addTask(root, { teamId: "t1", title: "Ship auth", dependsOn: [task.task.id] });
assert.equal(dependent.task.ready, false);
assert.deepEqual(dependent.task.blockedBy, [task.task.id]);
assert.throws(() => updateTask(root, { id: dependent.task.id, status: "claimed", owner: "reviewer" }), /blocked/u);
assert.throws(() => updateTask(root, { id: dependent.task.id, status: "done", owner: "reviewer" }), /blocked|before/u);
assert.equal(updateTask(root, { id: task.task.id, status: "claimed", owner: "reviewer" }).task.status, "claimed");
assert.throws(() => updateTask(root, { id: task.task.id, status: "claimed", owner: "researcher" }), /already claimed/u);
assert.equal(updateTask(root, { id: task.task.id, status: "done", owner: "reviewer" }).task.status, "done");
assert.equal(updateTask(root, { id: dependent.task.id, status: "claimed", owner: "reviewer" }).task.status, "claimed");
assert.equal(updateTask(root, { id: dependent.task.id, status: "done", owner: "reviewer" }).task.status, "done");
const board = readBoard(root, { teamId: "t1" });
assert.equal(board.messages.length, 1);
assert.equal(board.tasks.length, 2);
assert.equal(board.tasks[1].status, "done");
assert.deepEqual(board.tasks[1].blockedBy, []);

/* A transient Windows EPERM on the lock file must be retried, not thrown. */
const realOpen = fs.openSync;
let injected = false;
fs.openSync = function patchedOpen(target, flags, ...rest) {
  if (!injected && flags === "wx" && String(target).endsWith("board.lock")) {
    injected = true;
    const error = new Error(`EPERM: operation not permitted, open '${target}'`);
    error.code = "EPERM";
    throw error;
  }
  return realOpen.call(fs, target, flags, ...rest);
};
try {
  postMessage(root, { teamId: "retry", from: "w", text: "survives a transient EPERM" });
} finally {
  fs.openSync = realOpen;
}
assert.equal(injected, true, "the EPERM injection fired");
assert.equal(readBoard(root, { teamId: "retry" }).messages.length, 1, "lock retry survives a transient EPERM");

const worker = path.join(root, "worker.mjs");
const moduleUrl = pathToFileURL(path.resolve("plugins/dsh-agent-extensions/lib/board.js")).href;
fs.writeFileSync(worker, `import { postMessage } from ${JSON.stringify(moduleUrl)};\nfor (let i = 0; i < 10; i += 1) postMessage(process.argv[2], { teamId: "race", from: "w" + process.pid, text: "m" + i });\n`, "utf8");
const runWorker = promisify(execFile);
await Promise.all(Array.from({ length: 4 }, () => runWorker(process.execPath, [worker, root])));
assert.equal(readBoard(root, { teamId: "race" }).messages.length, 40, "concurrent posts must not be lost");
fs.rmSync(root, { recursive: true, force: true });
console.log("team board tests: OK");
