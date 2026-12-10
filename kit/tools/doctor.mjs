#!/usr/bin/env node
/**
 * Report whether dsh-desktop-kit is installed and enabled, on Linux, macOS and Windows.
 *
 *   node tools/doctor.mjs             # human-readable report
 *   node tools/doctor.mjs --json      # machine-readable environment + plan (exit 1 when blocked)
 *   node tools/doctor.mjs --skip-external   # do not probe dsh/processes (tests)
 */
import path from "node:path";
import { detectEnvironment, formatDoctor } from "./kit-env.mjs";
import { parseArgs } from "./install.mjs";

const { options, flags } = parseArgs(process.argv.slice(2));
const environment = detectEnvironment({
  repoPath: options["repo-path"],
  dshHome: options["dsh-home"],
  profile: options.profile,
  skipExternal: flags.has("skip-external"),
});

if (flags.has("json")) {
  process.stdout.write(`${JSON.stringify({ environment, plan: environment.plan }, null, 2)}\n`);
} else {
  console.log(formatDoctor(environment));
}
process.exit(environment.ok ? 0 : 1);
