/**
 * Live profile E2E: creates an isolated DSH_HOME, installs the built tarball
 * into a fresh profile, composes it with the real DSH CLI, then checks the kit
 * is actually in the profile tree.
 *
 * Usage: node tools/e2e-smoke.mjs [path-to.tgz]
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const cli = [
  process.env.DSH_CLI,
  path.join(process.env.LOCALAPPDATA || "", "Programs", "DeepSeek Harness", "resources", "runtime", "cli", "bin", "dsh.cmd"),
].filter(Boolean).find((file) => fs.existsSync(file));
if (!cli) {
  console.log("e2e profile smoke: SKIP (dsh CLI not found)");
  process.exit(0);
}
const tarball = process.argv[2] ? path.resolve(process.argv[2]) : (() => {
  const dir = path.resolve("release");
  const files = fs.readdirSync(dir).filter((file) => /^dsh-desktop-kit-.*\.tgz$/u.test(file)).sort();
  return files.length ? path.join(dir, files.at(-1)) : "";
})();
if (!tarball || !fs.existsSync(tarball)) throw new Error("e2e profile smoke: tarball not found; run npm run release");
const home = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-e2e-"));
const env = { ...process.env, DSH_HOME: home };
const run = (args) => execFileSync("cmd.exe", ["/d", "/c", cli, ...args], { env, encoding: "utf8", timeout: 180_000 });
try {
  run(["--profile", "e2e", "--from-default-profile", "web", "--dump-config"]);
  run(["plugin", "--profile", "e2e", "add", tarball]);
  const output = run(["--profile", "e2e", "--dump-config"]);
  if (!output.includes("dsh-desktop-kit")) throw new Error("kit is missing from the composed profile");
  console.log(`e2e profile smoke: OK · ${path.basename(tarball)}`);
} finally {
  fs.rmSync(home, { recursive: true, force: true });
}
