#!/usr/bin/env bash
# Sign the locally built .deb into a publishable update channel directory.
#
# Usage: bash build/release.sh [release-stamp]
# Produces: releases/update/{latest.json,latest.json.sig,<asset>.deb,SHA256SUMS}
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RELEASE="${1:-0.2.3-alpha.4-linux.1}"
NOTES="$ROOT/docs/release-notes/$RELEASE.md"
[[ -f "$NOTES" ]] || NOTES="$ROOT/docs/release-notes/DEFAULT.md"
DEB="$(find "$ROOT/releases/artifacts" -name '*.deb' | head -n 1)"
[[ -n "$DEB" ]] || { echo 'no built .deb in releases/artifacts' >&2; exit 1; }
KEY="$ROOT/secrets/linux-update-private.pem"
[[ -f "$KEY" ]] || { echo 'missing release signing key' >&2; exit 1; }

rm -rf "$ROOT/releases/update"
node "$ROOT/tools/sign-release.mjs" \
  --deb "$DEB" \
  --release "$RELEASE" \
  --upstream "0.2.3-alpha.4" \
  --notes-file "$NOTES" \
  --key "$KEY" \
  --out "$ROOT/releases/update"

node "$ROOT/tools/verify-update.mjs" --dir "$ROOT/releases/update"
echo "signed channel: $ROOT/releases/update"
