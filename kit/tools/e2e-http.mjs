/**
 * HTTP E2E against a real DSH web profile: installs the tarball into an isolated
 * DSH_HOME, boots the web app, authenticates with the printed token cookie, and
 * calls the integrations API route.
 *
 * Usage: node tools/e2e-http.mjs [tarball]
 */
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const cli = [
  process.env.DSH_CLI,
  path.join(process.env.LOCALAPPDATA || "", "Programs", "DeepSeek Harness", "resources", "runtime", "cli", "bin", "dsh.cmd"),
].filter(Boolean).find((file) => fs.existsSync(file));
if (!cli) {
  console.log("e2e http: SKIP (dsh CLI not found)");
  process.exit(0);
}
const tarball = process.argv[2] ? path.resolve(process.argv[2]) : (() => {
  const dir = path.resolve("release");
  const files = fs.readdirSync(dir).filter((file) => /^dsh-desktop-kit-.*\.tgz$/u.test(file)).sort();
  return files.length ? path.join(dir, files.at(-1)) : "";
})();
if (!tarball) throw new Error("e2e http: tarball not found");
const home = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-e2e-http-"));
const env = { ...process.env, DSH_HOME: home };
const run = (args) => execFileSync("cmd.exe", ["/d", "/c", cli, ...args], { env, encoding: "utf8", timeout: 180_000 });
let child;
try {
  run(["--profile", "e2e", "--from-default-profile", "web", "--dump-config"]);
  run(["plugin", "--profile", "e2e", "add", tarball]);
  child = spawn("cmd.exe", ["/d", "/c", cli, "--profile", "e2e", "--no-open", "--port", "0"], { env, windowsHide: true });
  const url = await new Promise((resolve, reject) => {
    let buffer = "";
    const timer = setTimeout(() => reject(new Error(`e2e http: no URL; output: ${buffer.slice(-800)}`)), 60_000);
    const onData = (chunk) => {
      buffer += chunk.toString();
      const match = buffer.match(/http:\/\/127\.0\.0\.1:(\d+)\/\?token=([A-Za-z0-9_-]+)/u);
      if (match) { clearTimeout(timer); resolve({ base: `http://127.0.0.1:${match[1]}`, token: match[2] }); }
    };
    child.stdout.on("data", onData);
    child.stderr.on("data", onData);
    child.on("exit", (code) => reject(new Error(`e2e http: exited ${code}; ${buffer.slice(-800)}`)));
  });
  const login = await fetch(`${url.base}/?token=${url.token}`, { redirect: "manual" });
  const cookie = (login.headers.getSetCookie?.() || []).map((value) => value.split(";")[0]).join("; ");
  if (!cookie) throw new Error("e2e http: no auth cookie");
  const response = await fetch(`${url.base}/api/dsh-integrations/status`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify({ type: "client-request", rpcId: "e2e-1", method: "dsh-integrations/status", payload: {} }),
  });
  const text = await response.text();
  if (response.status !== 200) throw new Error(`e2e http: HTTP ${response.status}: ${text.slice(0, 300)}`);
  const parsed = JSON.parse(text);
  if (parsed?.result?.ok !== true) throw new Error(`e2e http: bad RPC result: ${text.slice(0, 300)}`);
  console.log(`e2e http: OK · ${path.basename(tarball)} · ${parsed.result.value.catalog.length} catalog entries`);
} finally {
  if (child?.pid) {
    try { execFileSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore" }); } catch { /* already dead */ }
  }
  fs.rmSync(home, { recursive: true, force: true });
}
