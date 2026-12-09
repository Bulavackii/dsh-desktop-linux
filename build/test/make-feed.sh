#!/usr/bin/env bash
# Build a local signed update feed for acceptance tests and offline demos.
#
# Creates:
#   <out>/latest.json, latest.json.sig, the .deb  — a valid feed for release <release>
#   <out>-tampered/                               — the same manifests with one byte changed
#
# Usage: bash build/test/make-feed.sh [--deb path] [--out releases/feed-test] [--release stamp]
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
DEB="${1:-}"
OUT="$ROOT/releases/feed-test"
RELEASE="0.2.3-alpha.4-linux.999"
while [[ $# -gt 0 ]]; do
  case "$1" in
    --deb) DEB="$2"; shift 2 ;;
    --out) OUT="$2"; shift 2 ;;
    --release) RELEASE="$2"; shift 2 ;;
    *) echo "unknown option: $1" >&2; exit 2 ;;
  esac
done
if [[ -z "$DEB" ]]; then
  DEB="$(find "$ROOT/releases/artifacts" -name '*.deb' | head -n 1)"
fi
[[ -f "$DEB" ]] || { echo 'no .deb; build first or pass --deb' >&2; exit 1; }
KEY="$ROOT/secrets/linux-update-private.pem"
[[ -f "$KEY" ]] || { echo "missing signing key: $KEY" >&2; exit 1; }

rm -rf "$OUT" "$OUT-tampered"
mkdir -p "$OUT"
node "$ROOT/tools/sign-release.mjs" \
  --deb "$DEB" \
  --release "$RELEASE" \
  --upstream "0.2.3-alpha.4" \
  --notes "Local acceptance feed. This release only exercises the signed update flow." \
  --key "$KEY" \
  --out "$OUT"

cp -a "$OUT" "$OUT-tampered"
# Flip one character inside the signed JSON without re-signing it.
node - "$OUT-tampered/latest.json" <<'NODE'
const { readFileSync, writeFileSync } = require('node:fs')
const path = process.argv[2]
const text = readFileSync(path, 'utf8')
const marker = '"notes":'
const at = text.indexOf(marker)
if (at < 0) throw new Error('manifest shape changed')
const next = text.slice(0, at + marker.length) + text.slice(at + marker.length + 1)
writeFileSync(path, next === text ? text.replace('"notes":', '"notes" :') : next)
NODE

echo "valid feed: $OUT"
echo "tampered feed: $OUT-tampered"
