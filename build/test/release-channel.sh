#!/usr/bin/env bash
# End-to-end test of the signed release channel: sign a mixed deb+rpm release with a throwaway
# Ed25519 key, verify it, and prove that tampering and architecture drift are rejected.
#
# Runs on any machine with Node.js; no package tooling, signing secrets or network required.
#   bash build/test/release-channel.sh
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
NODE="${NODE:-node}"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

pass() { printf 'PASS  %s\n' "$*"; }
fail() { printf 'FAIL  %s\n' "$*" >&2; exit 1; }

command -v "$NODE" >/dev/null 2>&1 || fail "node is required"
cd "$ROOT"

# --- throwaway keypair -------------------------------------------------------------------------
"$NODE" - "$WORK" <<'NODE'
const { generateKeyPairSync } = require('node:crypto')
const { writeFileSync } = require('node:fs')
const { join } = require('node:path')
const dir = process.argv[2]
const { privateKey, publicKey } = generateKeyPairSync('ed25519')
writeFileSync(join(dir, 'private.pem'), privateKey.export({ type: 'pkcs8', format: 'pem' }))
writeFileSync(join(dir, 'public.pem'), publicKey.export({ type: 'spki', format: 'pem' }))
NODE

# --- fake packages with realistic sizes --------------------------------------------------------
printf '!<arch>\ndebian package payload\n' > "$WORK/fake.deb"
printf '\xed\xab\xee\xdbrpm payload\n' > "$WORK/fake.rpm"

# --- mixed release -----------------------------------------------------------------------------
"$NODE" tools/sign-release.mjs \
  --deb "$WORK/fake.deb" --rpm "$WORK/fake.rpm" --arch amd64 \
  --release 0.2.3-alpha.4-linux.9 --upstream 0.2.3-alpha.4 \
  --notes 'test release' --key "$WORK/private.pem" --out "$WORK/out" > "$WORK/sign.json"
pass 'sign-release signs a deb+rpm release'

"$NODE" - "$WORK" <<'NODE'
const { readFileSync, existsSync } = require('node:fs')
const { join } = require('node:path')
const dir = process.argv[2]
const manifest = JSON.parse(readFileSync(join(dir, 'out/latest.json'), 'utf8'))
if (manifest.release !== '0.2.3-alpha.4-linux.9') throw new Error('release mismatch')
if (manifest.deb === undefined) throw new Error('legacy deb field is missing')
if (!Array.isArray(manifest.packages) || manifest.packages.length !== 2) throw new Error('packages missing')
const formats = manifest.packages.map(entry => entry.format).sort().join(',')
if (formats !== 'deb,rpm') throw new Error(`unexpected formats: ${formats}`)
for (const entry of manifest.packages) {
  if (!existsSync(join(dir, 'out', entry.name))) throw new Error(`missing asset ${entry.name}`)
  const expectedArch = entry.format === 'deb' ? 'amd64' : 'x86_64'
  if (entry.arch !== expectedArch) throw new Error(`unexpected ${entry.format} arch ${entry.arch}`)
}
for (const stable of ['deepseek-harness-linux-amd64.deb', 'deepseek-harness-linux-x86_64.rpm']) {
  if (!existsSync(join(dir, 'out', stable))) throw new Error(`missing stable asset ${stable}`)
  if (!existsSync(join(dir, 'out', `${stable}.sha256`))) throw new Error(`missing checksum for ${stable}`)
}
if (!existsSync(join(dir, 'out/SHA256SUMS'))) throw new Error('missing SHA256SUMS')
NODE
pass 'manifest carries legacy deb, both packages, stable assets and SHA256SUMS'

"$NODE" tools/verify-update.mjs --dir "$WORK/out" --pubkey "$WORK/public.pem" > "$WORK/verify.log"
grep -q "OK 0.2.3-alpha.4-linux.9 (deb + rpm)" "$WORK/verify.log" || fail 'verify summary is wrong'
pass 'verify-update accepts the signed mixed release'

# --- tampering is rejected ---------------------------------------------------------------------
cp -a "$WORK/out" "$WORK/tampered"
printf 'tampered\n' >> "$WORK/tampered/deepseek-harness-0.2.3-alpha.4-linux.9-linux-x86_64.rpm"
if "$NODE" tools/verify-update.mjs --dir "$WORK/tampered" --pubkey "$WORK/public.pem" >/dev/null 2>&1; then
  fail 'tampered package was accepted'
fi
pass 'verify-update rejects a tampered rpm'

# --- legacy single-deb release stays signable/verifiable ---------------------------------------
"$NODE" tools/sign-release.mjs \
  --deb "$WORK/fake.deb" --release 0.2.3-alpha.4-linux.10 --upstream 0.2.3-alpha.4 \
  --key "$WORK/private.pem" --out "$WORK/legacy" >/dev/null
"$NODE" tools/verify-update.mjs --dir "$WORK/legacy" --pubkey "$WORK/public.pem" >/dev/null
pass 'legacy deb-only release is still verifiable'

# --- the two spellings of one machine are one architecture; different machines are rejected ----
"$NODE" tools/sign-release.mjs \
  --package deb:amd64:"$WORK/fake.deb" --package rpm:x86_64:"$WORK/fake.rpm" \
  --release 1.0.0 --upstream 1.0.0 --key "$WORK/private.pem" --out "$WORK/one-machine" >/dev/null
pass 'amd64 deb and x86_64 rpm are accepted as one machine'

if "$NODE" tools/sign-release.mjs \
  --package deb:arm64:"$WORK/fake.deb" --package rpm:x86_64:"$WORK/fake.rpm" \
  --release 1.0.0 --upstream 1.0.0 --key "$WORK/private.pem" --out "$WORK/mixed" >/dev/null 2>&1; then
  fail 'mixed machine architectures were accepted in one manifest'
fi
pass 'mixed machine architectures are rejected'

# --- unsupported formats are rejected ----------------------------------------------------------
if "$NODE" tools/sign-release.mjs \
  --package appimage:x86_64:"$WORK/fake.deb" --release 1.0.0 --upstream 1.0.0 \
  --key "$WORK/private.pem" --out "$WORK/appimage" >/dev/null 2>&1; then
  fail 'unsupported package format was accepted'
fi
pass 'unsupported formats are rejected'

printf '\nAll release-channel checks passed.\n'
