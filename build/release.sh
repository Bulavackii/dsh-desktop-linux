#!/usr/bin/env bash
# Sign the locally built packages (.deb and/or .rpm, one or both machine architectures) into a
# publishable update channel directory.
#
# Usage: bash build/release.sh [release-stamp]
# Produces: releases/update/{latest.json,latest.json.sig,<assets>,SHA256SUMS}
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RELEASE="${1:-0.2.3-alpha.4-linux.1}"
NOTES="$ROOT/docs/release-notes/$RELEASE.md"
[[ -f "$NOTES" ]] || NOTES="$ROOT/docs/release-notes/DEFAULT.md"
KEY="$ROOT/secrets/linux-update-private.pem"
[[ -f "$KEY" ]] || { echo 'missing release signing key' >&2; exit 1; }

# One release may carry amd64 and arm64 packages in the same signed manifest; the updater and the
# one-command installer select the entry for their own machine.
ARGS=(--release "$RELEASE" --upstream "0.2.3-alpha.4" --notes-file "$NOTES"
      --key "$KEY" --out "$ROOT/releases/update")
COUNT=0
for pkg in "$ROOT"/releases/artifacts/*; do
  name="$(basename "$pkg")"
  case "$name" in
    deepseek-harness-*-linux-amd64.deb)         ARGS+=(--package "deb:amd64:$pkg") ;;
    deepseek-harness-*-linux-arm64.deb)         ARGS+=(--package "deb:arm64:$pkg") ;;
    deepseek-harness-*-linux-alt-x86_64.rpm)    ARGS+=(--package "rpm-alt:x86_64:$pkg") ;;
    deepseek-harness-*-linux-alt-aarch64.rpm)   ARGS+=(--package "rpm-alt:aarch64:$pkg") ;;
    deepseek-harness-*-linux-x86_64.rpm)        ARGS+=(--package "rpm:x86_64:$pkg") ;;
    deepseek-harness-*-linux-aarch64.rpm)       ARGS+=(--package "rpm:aarch64:$pkg") ;;
    *) continue ;;
  esac
  COUNT=$((COUNT + 1))
done
[[ "$COUNT" -gt 0 ]] || { echo 'no built .deb/.rpm in releases/artifacts' >&2; exit 1; }

rm -rf "$ROOT/releases/update"
node "$ROOT/tools/sign-release.mjs" "${ARGS[@]}"
node "$ROOT/tools/verify-update.mjs" --dir "$ROOT/releases/update"
echo "signed channel: $ROOT/releases/update ($COUNT packages)"
