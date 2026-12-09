#!/usr/bin/env bash
# Install the build toolchain inside the persistent /build volume so it survives between containers.
set -euo pipefail

NODE_VERSION=24.22.3
PNPM_VERSION=11.28.5
NODE_ROOT=/build/toolchain/node24

log() { printf '\n=== [%s] %s ===\n' "$(date -u +%H:%M:%S)" "$*"; }

log "install Node $NODE_VERSION into $NODE_ROOT"
if [[ ! -x "$NODE_ROOT/bin/node" ]]; then
  mkdir -p "$NODE_ROOT"
  curl -fsSL "https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-linux-x64.tar.xz" -o /tmp/node.tar.xz
  tar -xJf /tmp/node.tar.xz -C "$NODE_ROOT" --strip-components=1
  rm -f /tmp/node.tar.xz
fi
export PATH="$NODE_ROOT/bin:$PATH"
export npm_config_prefix="$NODE_ROOT"
node -v
npm -v

log "install pnpm $PNPM_VERSION"
if [[ "$(pnpm -v 2>/dev/null || true)" != "$PNPM_VERSION" ]]; then
  npm install -g "pnpm@${PNPM_VERSION}" --silent
fi
pnpm -v
echo 'toolchain ready'
