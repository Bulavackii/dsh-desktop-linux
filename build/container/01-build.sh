#!/usr/bin/env bash
# Build the Linux .deb from the patched upstream tree.
set -euo pipefail

PORT_DIR=/build/port
export PATH=/opt/node/bin:$PATH
export npm_config_prefix=/opt/node
export DSH_DESKTOP_LINUX_HOME=/tmp/dsh-desktop-home

log() { printf '\n=== [%s] %s ===\n' "$(date -u +%H:%M:%S)" "$*"; }

[[ -d "$PORT_DIR/upstream/apps/desktop" ]] || { echo 'missing prepared upstream tree' >&2; exit 1; }

log 'build .deb'
bash "$PORT_DIR/scripts/build.sh" --deb

log 'collect artifacts'
mkdir -p /out/artifacts
find "$PORT_DIR/upstream/apps/desktop/.desktop-build" -type f \( -name '*.deb' -o -name '*.AppImage' -o -name '*.sha256' \) -print
find "$PORT_DIR/upstream/apps/desktop/.desktop-build" -type f -name '*.deb' -exec cp -v {} /out/artifacts/ \;
ls -la /out/artifacts
