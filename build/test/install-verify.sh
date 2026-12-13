#!/usr/bin/env bash
# Test the signed-manifest verification of install.sh with a throwaway Ed25519 key.
#
# The one-command installer must not trust a package hash that is not covered by the release
# signature. This test signs a manifest with a temporary key, verifies install.sh accepts it, and
# proves a tampered manifest is rejected. No network, package manager or root needed.
#
#   bash build/test/install-verify.sh
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
NODE="${NODE:-node}"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

pass() { printf 'PASS  %s\n' "$*"; }
fail() { printf 'FAIL  %s\n' "$*" >&2; exit 1; }

command -v "$NODE" >/dev/null 2>&1 || fail "node is required"
cd "$ROOT"

"$NODE" - "$WORK" <<'NODE'
const { generateKeyPairSync } = require('node:crypto')
const { writeFileSync } = require('node:fs')
const { join } = require('node:path')
const dir = process.argv[2]
const { privateKey, publicKey } = generateKeyPairSync('ed25519')
writeFileSync(join(dir, 'private.pem'), privateKey.export({ type: 'pkcs8', format: 'pem' }))
writeFileSync(join(dir, 'public.pem'), publicKey.export({ type: 'spki', format: 'pem' }))
NODE
printf 'fake deb payload\n' > "$WORK/fake.deb"
printf 'fake arch payload\n' > "$WORK/fake.pkg.tar.zst"
"$NODE" tools/sign-release.mjs --deb "$WORK/fake.deb" --arch amd64 \
  --pkg "$WORK/fake.pkg.tar.zst" \
  --release 9.9.9-linux.1 --upstream 9.9.9 --key "$WORK/private.pem" --out "$WORK/out" >/dev/null
printf 'NAME="Debian GNU/Linux 12"\nID=debian\n' > "$WORK/os-release"
printf 'NAME="Arch Linux"\nID=arch\n' > "$WORK/os-release-arch"

run_installer() {
  DSH_INSTALL_VERIFY_ONLY=1 DSH_INSTALL_MANIFEST_FILE="$WORK/out/latest.json" \
    DSH_INSTALL_SIG_FILE="$WORK/out/latest.json.sig" DSH_INSTALL_PUBKEY_FILE="$WORK/public.pem" \
    DSH_INSTALL_OS_RELEASE="$WORK/os-release" DSH_INSTALL_UNAME_M=x86_64 \
    bash install.sh
}

EXPECTED="$("$NODE" -e 'const m=require(process.argv[1]); console.log(m.packages[0].sha256)' "$WORK/out/latest.json")"
OUT="$(run_installer 2>&1)" || { printf '%s\n' "$OUT" >&2; fail 'installer rejected a valid signed manifest'; }
grep -q 'Ed25519 signature verified' <<<"$OUT" || fail 'installer did not report signature verification'
grep -q "sha256=$EXPECTED" <<<"$OUT" || { printf '%s\n' "$OUT" >&2; fail 'installer picked the wrong package hash'; }
pass 'install.sh verifies the Ed25519 manifest and reads the package hash from it'

EXPECTED_PKG="$("$NODE" -e "const m=require(process.argv[1]); const p=m.packages.find(e=>e.format==='pkg'); console.log(p.sha256)" "$WORK/out/latest.json")"
OUT_ARCH="$(DSH_INSTALL_VERIFY_ONLY=1 DSH_INSTALL_MANIFEST_FILE="$WORK/out/latest.json" \
  DSH_INSTALL_SIG_FILE="$WORK/out/latest.json.sig" DSH_INSTALL_PUBKEY_FILE="$WORK/public.pem" \
  DSH_INSTALL_OS_RELEASE="$WORK/os-release-arch" DSH_INSTALL_UNAME_M=x86_64 \
  bash install.sh 2>&1)" || { printf '%s\n' "$OUT_ARCH" >&2; fail 'installer rejected a valid signed manifest on Arch'; }
grep -q "asset=deepseek-harness-linux-x86_64.pkg.tar.zst" <<<"$OUT_ARCH" || {
  printf '%s\n' "$OUT_ARCH" >&2; fail 'installer picked the wrong asset on Arch'; }
grep -q "sha256=$EXPECTED_PKG" <<<"$OUT_ARCH" || { printf '%s\n' "$OUT_ARCH" >&2; fail 'installer picked the wrong pkg hash'; }
pass 'install.sh picks the pacman package and its signed hash on Arch'

printf ' ' >> "$WORK/out/latest.json"
if run_installer >"$WORK/tampered.log" 2>&1; then
  fail 'installer accepted a tampered manifest'
fi
grep -q 'release signature is invalid' "$WORK/tampered.log" || {
  cat "$WORK/tampered.log" >&2
  fail 'tampered manifest was rejected for the wrong reason'
}
pass 'install.sh rejects a tampered manifest'

printf '\nAll installer signature checks passed.\n'
