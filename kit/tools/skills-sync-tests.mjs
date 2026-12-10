import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { hashSkillDir, hashSkillDirRaw, loadSkillState, readSkillMarker, syncSkills, writeSkillMarker, STATE_FILE } from "../lib/skills-sync.js";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-skills-sync-"));
const source = path.join(root, "source");
const target = path.join(root, "target");
fs.mkdirSync(source, { recursive: true });
fs.mkdirSync(target, { recursive: true });

function writeSkill(base, name, text) {
  const dir = path.join(base, name);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "SKILL.md"), text, "utf8");
  fs.mkdirSync(path.join(dir, "references"), { recursive: true });
  fs.writeFileSync(path.join(dir, "references", "notes.md"), `${name} notes\n`, "utf8");
}
writeSkill(source, "alpha", "# alpha v1\n");
writeSkill(source, "beta", "# beta v1\n");

const first = syncSkills({ source, target, kitVersion: "test-1", manifest: null, baseline: {} });
assert.deepEqual(first.added.sort(), ["alpha", "beta"]);
assert.equal(fs.existsSync(path.join(target, STATE_FILE)), true);
assert.equal(loadSkillState(target).skills.alpha.hash, hashSkillDir(path.join(source, "alpha")).hash);
/* Every installed skill carries provenance: the hash the kit wrote. */
assert.equal(readSkillMarker(path.join(target, "alpha")).hash, hashSkillDir(path.join(source, "alpha")).hash);

/* Update alpha, edit beta as a user */
writeSkill(source, "alpha", "# alpha v2 with a new rule\n");
writeSkill(source, "beta", "# beta v2 from package\n");
fs.appendFileSync(path.join(target, "beta", "SKILL.md"), "\nUSER EDIT: keep me\n", "utf8");
const second = syncSkills({ source, target, kitVersion: "test-2", manifest: null, baseline: {} });
assert.deepEqual(second.updated, ["alpha"]);
assert.deepEqual(second.conflicts, ["beta"]);
assert.match(fs.readFileSync(path.join(target, "alpha", "SKILL.md"), "utf8"), /v2 with a new rule/);
assert.match(fs.readFileSync(path.join(target, "beta", "SKILL.md"), "utf8"), /USER EDIT: keep me/);
assert.ok(fs.readdirSync(path.join(target, ".dsh-kit-backups", "skills")).some((name) => name.startsWith("alpha-")));

/* Force updates the user-edited skill, but keeps a backup */
const forced = syncSkills({ source, target, kitVersion: "test-3", manifest: null, baseline: {}, force: true });
assert.deepEqual(forced.updated.sort(), ["beta"]);
assert.match(fs.readFileSync(path.join(target, "beta", "SKILL.md"), "utf8"), /v2 from package/);
assert.ok(fs.readdirSync(path.join(target, ".dsh-kit-backups", "skills")).some((name) => name.startsWith("beta-")));

/* No state, but the installed copy matches a known baseline: update it */
const oldSource = path.join(root, "old-source");
writeSkill(oldSource, "alpha", "# alpha v1 baseline\n");
const oldHash = hashSkillDir(path.join(oldSource, "alpha")).hash;
const target2 = path.join(root, "target2");
fs.mkdirSync(target2, { recursive: true });
fs.cpSync(path.join(oldSource, "alpha"), path.join(target2, "alpha"), { recursive: true });
const baseline = { "old": { alpha: oldHash } };
const based = syncSkills({ source, target: target2, kitVersion: "test-4", manifest: null, baseline });
assert.deepEqual(based.updated, ["alpha"]);
assert.match(fs.readFileSync(path.join(target2, "alpha", "SKILL.md"), "utf8"), /v2 with a new rule/);

/* No state and unknown content: adopt nothing, never overwrite */
const target3 = path.join(root, "target3");
fs.mkdirSync(target3, { recursive: true });
writeSkill(target3, "alpha", "# locally authored\n");
const unknown = syncSkills({ source, target: target3, kitVersion: "test-5", manifest: null, baseline: {} });
assert.deepEqual(unknown.kept, ["alpha"]);
assert.match(fs.readFileSync(path.join(target3, "alpha", "SKILL.md"), "utf8"), /locally authored/);

/* Deterministic hash */
assert.equal(hashSkillDir(path.join(source, "alpha")).hash, hashSkillDir(path.join(source, "alpha")).hash);

/* A Windows checkout rewrites text to CRLF; the hash must still match the LF
 * manifest or the release gate and skills-sync invent a drift that is not real. */
const crlfSource = path.join(root, "crlf-source");
const lfSource = path.join(root, "lf-source");
writeSkill(crlfSource, "gamma", "# gamma v1\n");
writeSkill(lfSource, "gamma", "# gamma v1\n");
fs.writeFileSync(path.join(crlfSource, "gamma", "SKILL.md"), "# gamma v1\r\n", "utf8");
fs.writeFileSync(path.join(crlfSource, "gamma", "references", "notes.md"), "gamma notes\r\n", "utf8");
assert.equal(hashSkillDir(path.join(crlfSource, "gamma")).hash, hashSkillDir(path.join(lfSource, "gamma")).hash);

/* Binary content keeps its bytes: a NUL byte means "not text", so CRLF inside a
 * blob stays data and changes the hash. */
fs.writeFileSync(path.join(crlfSource, "gamma", "blob.bin"), Buffer.from([0x00, 0x0d, 0x0a]));
const binaryCrlf = hashSkillDir(path.join(crlfSource, "gamma")).hash;
fs.writeFileSync(path.join(crlfSource, "gamma", "blob.bin"), Buffer.from([0x00, 0x0a]));
assert.notEqual(hashSkillDir(path.join(crlfSource, "gamma")).hash, binaryCrlf);

/* A provenance marker proves the copy came from the kit. Content from a version
 * the baseline does not know still heals instead of staying "user-owned". */
const target4 = path.join(root, "target4");
writeSkill(target4, "alpha", "# alpha from an untagged dev tree\n");
const devHash = hashSkillDir(path.join(target4, "alpha")).hash;
writeSkillMarker(path.join(target4, "alpha"), devHash, "dev");
const healed = syncSkills({ source, target: target4, kitVersion: "test-6", manifest: null, baseline: {} });
assert.deepEqual(healed.updated, ["alpha"]);
assert.match(fs.readFileSync(path.join(target4, "alpha", "SKILL.md"), "utf8"), /v2 with a new rule/);
assert.equal(readSkillMarker(path.join(target4, "alpha")).hash, hashSkillDir(path.join(source, "alpha")).hash);
assert.ok(fs.readdirSync(path.join(target4, ".dsh-kit-backups", "skills")).some((name) => name.startsWith("alpha-")));

/* ...but a user edit made after the kit copy is still sacred. */
const target5 = path.join(root, "target5");
writeSkill(target5, "alpha", "# alpha from an untagged dev tree\n");
writeSkillMarker(path.join(target5, "alpha"), hashSkillDir(path.join(target5, "alpha")).hash, "dev");
fs.appendFileSync(path.join(target5, "alpha", "SKILL.md"), "\nUSER EDIT: keep me\n", "utf8");
const edited = syncSkills({ source, target: target5, kitVersion: "test-7", manifest: null, baseline: {} });
assert.deepEqual(edited.conflicts, ["alpha"]);
assert.match(fs.readFileSync(path.join(target5, "alpha", "SKILL.md"), "utf8"), /USER EDIT: keep me/);

/* Copies installed by a kit that hashed raw bytes carry the raw hash in the
 * marker. After the EOL fix a Windows checkout must still heal as kit content,
 * not be kept as a user edit. */
const target9 = path.join(root, "target9");
writeSkill(target9, "alpha", "# alpha v1\n");
fs.writeFileSync(path.join(target9, "alpha", "SKILL.md"), "# alpha v1 from kit\r\n", "utf8");
writeSkillMarker(path.join(target9, "alpha"), hashSkillDirRaw(path.join(target9, "alpha")).hash, "old-kit");
const healedRawMarker = syncSkills({ source, target: target9, kitVersion: "test-11", manifest: null, baseline: {} });
assert.deepEqual(healedRawMarker.updated, ["alpha"]);
assert.equal(readSkillMarker(path.join(target9, "alpha")).hash, hashSkillDir(path.join(source, "alpha")).hash);

/* The same goes for a released version recorded with the raw hash. */
const target10 = path.join(root, "target10");
writeSkill(target10, "alpha", "# alpha v1\n");
fs.writeFileSync(path.join(target10, "alpha", "SKILL.md"), "# alpha v1 from kit\r\n", "utf8");
const rawBaseline = { old: { alpha: hashSkillDirRaw(path.join(target10, "alpha")).hash } };
const healedRawBaseline = syncSkills({ source, target: target10, kitVersion: "test-12", manifest: null, baseline: rawBaseline });
assert.deepEqual(healedRawBaseline.updated, ["alpha"]);

/* Content of a released version heals even when a stale state entry points at
 * some newer hash (restored profile, manual copy, interrupted update). */
const target6 = path.join(root, "target6");
writeSkill(target6, "alpha", "# alpha from an old release\n");
const oldReleaseHash = hashSkillDir(path.join(target6, "alpha")).hash;
fs.writeFileSync(
  path.join(target6, STATE_FILE),
  JSON.stringify({ schema: 1, skills: { alpha: { hash: "stale-entry" } }, conflicts: { alpha: { reason: "modified-since-last-sync", hash: "stale-entry", at: "" } }, updatedAt: "", kitVersion: "test" }),
  "utf8",
);
const healedBaseline = syncSkills({ source, target: target6, kitVersion: "test-8", manifest: null, baseline: { old: { alpha: oldReleaseHash } } });
assert.deepEqual(healedBaseline.updated, ["alpha"]);
assert.deepEqual(loadSkillState(target6).conflicts, {});

/* Conflict records for skills the bundle no longer ships are dropped: no sync
 * could ever resolve them. */
const target7 = path.join(root, "target7");
fs.mkdirSync(target7, { recursive: true });
fs.writeFileSync(
  path.join(target7, STATE_FILE),
  JSON.stringify({ schema: 1, skills: {}, conflicts: { ghost: { reason: "modified-unknown-base", hash: "x", at: "" } }, updatedAt: "", kitVersion: "test" }),
  "utf8",
);
syncSkills({ source, target: target7, kitVersion: "test-9", manifest: null, baseline: {} });
assert.deepEqual(loadSkillState(target7).conflicts, {});

/* The marker never changes the directory hash, so it cannot fake an edit. */
const markerProbe = path.join(root, "marker-probe");
fs.cpSync(path.join(source, "alpha"), markerProbe, { recursive: true });
const beforeMarker = hashSkillDir(markerProbe).hash;
writeSkillMarker(markerProbe, beforeMarker, "test");
assert.equal(hashSkillDir(markerProbe).hash, beforeMarker);

/* A version may carry several hashes when the git tree and the published
 * tarball drifted; any of them marks the copy as kit content. */
const target8 = path.join(root, "target8");
writeSkill(target8, "alpha", "# alpha from a drifted release\n");
const driftHash = hashSkillDir(path.join(target8, "alpha")).hash;
const drifted = syncSkills({
  source,
  target: target8,
  kitVersion: "test-10",
  manifest: null,
  baseline: { drifted: { alpha: ["unrelated-hash", driftHash] } },
});
assert.deepEqual(drifted.updated, ["alpha"]);

console.log("skills sync tests: OK");
fs.rmSync(root, { recursive: true, force: true });
