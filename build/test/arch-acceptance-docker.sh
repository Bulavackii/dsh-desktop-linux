#!/usr/bin/env bash
# Run the Arch acceptance test in a disposable archlinux container.
#
# The container is disposable: dependencies are installed with pacman, the package under test is
# mounted read-only, and nothing leaks to the host. This is the same environment a user on Arch
# Linux gets, minus their kernel and desktop session.
#
#   bash build/test/arch-acceptance-docker.sh --package dist/artifacts/...pkg.tar.zst \
#     [--old dist/artifacts/...pkg.tar.zst]
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
PKG=""
OLD=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --package) PKG="${2:?--package needs a path}"; shift 2 ;;
    --old) OLD="${2:?--old needs a path}"; shift 2 ;;
    -h|--help) sed -n '2,11p' "$0"; exit 0 ;;
    *) echo "unknown argument: $1" >&2; exit 2 ;;
  esac
done

[[ -n "$PKG" ]] || { echo '--package is required' >&2; exit 2; }
[[ -f "$PKG" ]] || { echo "package not found: $PKG" >&2; exit 2; }
PKG="$(cd "$(dirname "$PKG")" && pwd)/$(basename "$PKG")"
PKG_DIR="$(dirname "$PKG")"
OLD_NAME=""
if [[ -n "$OLD" ]]; then
  [[ -f "$OLD" ]] || { echo "old package not found: $OLD" >&2; exit 2; }
  OLD="$(cd "$(dirname "$OLD")" && pwd)/$(basename "$OLD")"
  [[ "$(dirname "$OLD")" == "$PKG_DIR" ]] || { echo 'both packages must live in the same directory' >&2; exit 2; }
  OLD_NAME="$(basename "$OLD")"
fi

command -v docker >/dev/null 2>&1 || { echo 'docker is required' >&2; exit 2; }

echo "==> archlinux:latest, disposing after the run"
docker run --rm \
  -e PKG_NAME="$(basename "$PKG")" \
  -e OLD_NAME="$OLD_NAME" \
  -v "$ROOT:/repo:ro" \
  -v "$PKG_DIR:/pkgs:ro" \
  archlinux:latest bash -c '
    set -euo pipefail
    # A fresh Arch image can be days behind; update first so pacman can resolve current dependencies.
    pacman -Syu --noconfirm --needed >/dev/null
    pacman -S --noconfirm --needed --quiet \
      gtk3 nss libnotify libxtst xdg-utils at-spi2-core libsecret alsa-lib dbus \
      libxcrypt-compat libdbusmenu-glib mesa xorg-server-xvfb xorg-xwininfo xdotool \
      desktop-file-utils shared-mime-info >/dev/null
    if [ -n "${OLD_NAME:-}" ]; then
      exec bash /repo/build/test/arch-acceptance.sh --package "/pkgs/$PKG_NAME" --old "/pkgs/$OLD_NAME"
    else
      exec bash /repo/build/test/arch-acceptance.sh --package "/pkgs/$PKG_NAME"
    fi
'
