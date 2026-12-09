#!/usr/bin/env bash
# One-command installer for the DSH Desktop Linux .deb.
#
#   curl -fsSL https://raw.githubusercontent.com/Bulavackii/dsh-desktop-linux/master/install.sh | sudo bash
#
# It downloads the current stable package from the latest GitHub Release, verifies its SHA-256
# against the published checksum, and installs it with apt (which resolves the desktop libraries).
# Supported: Debian/Ubuntu x86_64. Everything is user-visible below; nothing else runs.
set -euo pipefail

REPOSITORY="Bulavackii/dsh-desktop-linux"
ASSET="deepseek-harness-linux-amd64.deb"
BASE_URL="https://github.com/${REPOSITORY}/releases/latest/download"
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

say() { printf '\033[1m==> %s\033[0m\n' "$*"; }
fail() { printf '\033[1;31mERROR: %s\033[0m\n' "$*" >&2; exit 1; }

[[ "$(uname -s)" == "Linux" ]] || fail "this installer is for Linux"
case "$(uname -m)" in
  x86_64|amd64) ;;
  *) fail "only x86_64 packages are published so far; build from source or use the APT channel" ;;
esac

for tool in curl sha256sum apt-get; do
  command -v "$tool" >/dev/null 2>&1 || fail "missing required tool: $tool"
done

if [[ "$(id -u)" -ne 0 ]]; then
  command -v sudo >/dev/null 2>&1 || fail "run as root or install sudo"
  SUDO="sudo"
else
  SUDO=""
fi

say "Downloading $ASSET from the latest GitHub Release"
curl -fL --retry 3 --retry-delay 2 -o "$TMP_DIR/$ASSET" "$BASE_URL/$ASSET"
curl -fsSL --retry 3 -o "$TMP_DIR/$ASSET.sha256" "$BASE_URL/$ASSET.sha256"

say "Verifying SHA-256"
EXPECTED="$(awk '{print $1}' "$TMP_DIR/$ASSET.sha256" | tr -d '\r')"
ACTUAL="$(sha256sum "$TMP_DIR/$ASSET" | awk '{print $1}')"
[[ -n "$EXPECTED" && "$EXPECTED" == "$ACTUAL" ]] || fail "checksum mismatch: expected $EXPECTED, got $ACTUAL"
echo "    $ACTUAL"

say "Installing with apt (desktop dependencies are resolved automatically)"
$SUDO apt-get update -qq
$SUDO apt-get install -y "$TMP_DIR/$ASSET"

say "Installed"
dpkg -s deepseek-harness | awk '/^(Package|Version|Status):/'
echo
echo "Launch \"DeepSeek Harness\" from the application menu, or run: deepseek-harness"
echo "CLI: enable it from the application menu (\"Manage dsh command…\") or run"
echo "  \"/opt/DeepSeek Harness/resources/runtime/cli/bin/dsh\" --version"
echo "Updates: application menu -> Check for Updates… ; optional APT channel:"
echo "  curl -fsSL https://bulavackii.github.io/dsh-desktop-linux/install-apt-repo.sh | sudo bash"
