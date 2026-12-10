#!/usr/bin/env bash
# Build environment inside Ubuntu 22.04 container: toolchain, Node 24.22.3, pnpm 11.
# Idempotent: re-running skips completed steps.
set -euo pipefail

NODE_VERSION=24.22.3
PNPM_VERSION=11.28.5
PORT_DIR=/build/port
UPSTREAM=$PORT_DIR/upstream

log() { printf '\n=== [%s] %s ===\n' "$(date -u +%H:%M:%S)" "$*"; }

log 'apt bootstrap'
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq --no-install-recommends \
  ca-certificates curl xz-utils git python3 python3-venv build-essential pkg-config \
  fakeroot dpkg-dev file unzip xvfb libgtk-3-0 libnotify4 libnss3 libxtst6 xdg-utils \
  libatspi2.0-0 libuuid1 libsecret-1-0 libgbm1 libasound2 libxss1 rpm >/dev/null
echo ok

NODE_ROOT=/opt/node
if [[ ! -x "$NODE_ROOT/bin/node" ]]; then
  log "install Node $NODE_VERSION into $NODE_ROOT"
  mkdir -p "$NODE_ROOT"
  curl -fsSL "https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-linux-x64.tar.xz" -o /tmp/node.tar.xz
  tar -xJf /tmp/node.tar.xz -C "$NODE_ROOT" --strip-components=1
  rm -f /tmp/node.tar.xz
fi
export PATH="$NODE_ROOT/bin:$PATH"
export npm_config_prefix="$NODE_ROOT"
node -v
npm -v

if [[ "$(pnpm -v 2>/dev/null || true)" != "$PNPM_VERSION" ]]; then
  log "install pnpm $PNPM_VERSION"
  npm install -g "pnpm@${PNPM_VERSION}" --silent
fi
pnpm -v

if [[ ! -d "$PORT_DIR/.git" ]]; then
  log 'clone Linux port patch series'
  git clone --depth 1 https://github.com/ffyfox/dsh-desktop-linux.git "$PORT_DIR"
fi
git -C "$PORT_DIR" log -1 --format='port commit: %H %s'

if [[ ! -d "$UPSTREAM/.git" ]]; then
  log 'fetch official upstream source (pinned tag)'
  bash "$PORT_DIR/scripts/fetch-upstream.sh"
fi
git -C "$UPSTREAM" log -1 --format='upstream commit: %H %s'

log 'apply Linux port patches'
pushd "$PORT_DIR" >/dev/null
bash scripts/apply-patches.sh
popd >/dev/null

log 'write Linux release settings'
cat > "$UPSTREAM/apps/desktop/.env.linux" <<'EOF'
DSH_DESKTOP_APP_ID=com.dshcommunity.desktop
DSH_DESKTOP_LINUX_MAINTAINER="DSH Desktop Linux <dsh-desktop-linux@users.noreply.github.com>"
DSH_DESKTOP_LINUX_HOMEPAGE="https://github.com/deepseek-ai/deepseek-harness"
EOF
echo ok

log 'pnpm install (workspace)'
export CI=1
export DSH_DESKTOP_LINUX_HOME=/tmp/dsh-desktop-home
pnpm --dir "$UPSTREAM" install --frozen-lockfile
echo 'setup complete'
