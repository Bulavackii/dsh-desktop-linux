import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const home = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-kit-upgrade-"));
process.env.DSH_HOME = home;
const kit = await import("../index.js");

const manifest = JSON.parse(fs.readFileSync(new URL("../skills/manifest.json", import.meta.url), "utf8"));
const first = kit.installSkills(console);
assert.equal(first.added.length, Object.keys(manifest.skills).length);
assert.equal(first.conflicts.length, 0);
assert.ok(fs.existsSync(path.join(home, "skills", ".dsh-kit-skills.json")));

/* A user edit must survive a later sync. */
const edited = path.join(home, "skills", "skills-router", "SKILL.md");
fs.appendFileSync(edited, "\n<!-- user edit must survive -->\n", "utf8");
const second = kit.installSkills(console);
assert.deepEqual(second.conflicts, ["skills-router"]);
assert.match(fs.readFileSync(edited, "utf8"), /user edit must survive/);

/* A forced sync overwrites only after a backup. */
const third = kit.installSkills(console, { force: true });
assert.deepEqual(third.updated, ["skills-router"]);
assert.equal(fs.readFileSync(edited, "utf8").includes("user edit must survive"), false);
const backups = path.join(home, "skills", ".dsh-kit-backups", "skills");
assert.ok(fs.readdirSync(backups).some((name) => name.startsWith("skills-router-")));

/* The /kit command is registered and reports the same state. */
let command = null;
const fakeCtx = {
  logger: console,
  plugin() {},
  effect(fn) {
    const dispose = fn();
    return typeof dispose === "function" ? dispose : () => {};
  },
  inject(services, callback) {
    if (!services.includes("commands")) return;
    callback({
      commands: {
        register(config) {
          command = config;
          return () => {};
        },
      },
    });
  },
};
kit.apply(fakeCtx);
assert.equal(command?.name, "kit");
const status = await command.handler({ rawInput: "status" });
const packageVersion = JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8")).version;
assert.match(status.text, new RegExp(`DSH Desktop Kit ${packageVersion.replaceAll(".", "\\.")}`));
const plugins = status.text.match(/Плагины: (\d+)\/(\d+)/u);
assert.ok(plugins, "status reports the plugin count");
assert.equal(plugins[1], plugins[2], "every bundled plugin must mount");

console.log("kit upgrade tests: OK");
fs.rmSync(home, { recursive: true, force: true });




