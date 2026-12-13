#!/usr/bin/env bash
# Verify the distribution detection of install.sh without touching the system.
#
# install.sh has a dry-run mode (DSH_INSTALL_DRY_RUN=1) that prints the detected family, package
# manager and asset, then exits before downloading anything. This test feeds it synthetic os-release
# documents for every distribution in the support matrix, including Russian OSes, and asserts the
# decision. It also proves that an unsupported distribution fails loudly instead of half-installing.
#
#   bash build/test/install-detection.sh
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

pass() { printf 'PASS  %s\n' "$*"; }
fail() { printf 'FAIL  %s\n' "$*" >&2; exit 1; }

# run_case <name> <os-release body> <machine> <expected family> <expected asset> [expected manager]
run_case() {
  local name="$1" body="$2" machine="$3" family="$4" asset="$5" manager="${6:-}"
  printf '%s\n' "$body" > "$WORK/os-release"
  local out
  if ! out="$(DSH_INSTALL_DRY_RUN=1 DSH_INSTALL_OS_RELEASE="$WORK/os-release" \
      DSH_INSTALL_UNAME_M="$machine" bash "$ROOT/install.sh" 2>&1)"; then
    printf '%s\n' "$out" >&2
    fail "$name: installer exited non-zero"
  fi
  grep -q "DRY RUN  family=${family}$" <<<"$out" || { printf '%s\n' "$out" >&2; fail "$name: expected family $family"; }
  grep -q "DRY RUN  asset=${asset}$" <<<"$out" || { printf '%s\n' "$out" >&2; fail "$name: expected asset $asset"; }
  if [[ -n "$manager" ]]; then
    grep -q "DRY RUN  package_manager=${manager}\$" <<<"$out" || { printf '%s\n' "$out" >&2; fail "$name: expected manager $manager"; }
  fi
  pass "$name"
}

# --- Debian family -----------------------------------------------------------------------------
run_case 'Ubuntu 24.04' 'NAME="Ubuntu"
ID=ubuntu
ID_LIKE=debian
PRETTY_NAME="Ubuntu 24.04.3 LTS"
VERSION_ID="24.04"' x86_64 deb deepseek-harness-linux-amd64.deb apt

run_case 'Debian 12' 'PRETTY_NAME="Debian GNU/Linux 12 (bookworm)"
ID=debian
VERSION_ID="12"' x86_64 deb deepseek-harness-linux-amd64.deb apt

run_case 'Astra Linux SE 1.8 (no ID_LIKE)' 'PRETTY_NAME="Astra Linux (1.8.0)"
ID=astra
VERSION_ID="1.8.0"' x86_64 deb deepseek-harness-linux-amd64.deb apt

run_case 'Astra Linux SE 1.7 arm64' 'PRETTY_NAME="Astra Linux (1.7)"
ID=astra
VERSION_ID="1.7"' aarch64 deb deepseek-harness-linux-arm64.deb apt

# --- RPM family --------------------------------------------------------------------------------
run_case 'RED OS 8' 'PRETTY_NAME="RED OS 8.0"
ID=redos
ID_LIKE="rhel centos fedora"
VERSION_ID="8.0"' x86_64 rpm deepseek-harness-linux-x86_64.rpm

run_case 'ALT Linux 10.4' 'PRETTY_NAME="ALT Linux 10.4"
ID=altlinux
VERSION_ID="10.4"' x86_64 rpm deepseek-harness-linux-alt-x86_64.rpm apt-rpm

run_case 'ROSA Linux 12.5' 'PRETTY_NAME="ROSA Linux 12.5"
ID=rosa
ID_LIKE="rhel fedora"
VERSION_ID="12.5"' x86_64 rpm deepseek-harness-linux-x86_64.rpm

run_case 'Fedora 41' 'PRETTY_NAME="Fedora Linux 41"
ID=fedora
VERSION_ID=41' x86_64 rpm deepseek-harness-linux-x86_64.rpm

run_case 'openSUSE Leap 15.6' 'PRETTY_NAME="openSUSE Leap 15.6"
ID="opensuse-leap"
VERSION_ID="15.6"' x86_64 rpm deepseek-harness-linux-x86_64.rpm

run_case 'RED OS aarch64' 'PRETTY_NAME="RED OS 8.0"
ID=redos
ID_LIKE="rhel fedora"' aarch64 rpm deepseek-harness-linux-aarch64.rpm

# --- Arch family -------------------------------------------------------------------------------
run_case 'Arch Linux' 'NAME="Arch Linux"
ID=arch' x86_64 pkg deepseek-harness-linux-x86_64.pkg.tar.zst pacman

run_case 'Manjaro (ID_LIKE=arch)' 'PRETTY_NAME="Manjaro Linux"
ID=manjaro
ID_LIKE=arch' x86_64 pkg deepseek-harness-linux-x86_64.pkg.tar.zst pacman

run_case 'EndeavourOS aarch64' 'PRETTY_NAME="EndeavourOS"
ID=endeavouros
ID_LIKE=arch' aarch64 pkg deepseek-harness-linux-aarch64.pkg.tar.zst pacman

# --- explicit override and failure modes -------------------------------------------------------
printf 'PRETTY_NAME="Mystery Linux"\nID=mystery\n' > "$WORK/os-release"
out="$(DSH_INSTALL_DRY_RUN=1 DSH_INSTALL_OS_RELEASE="$WORK/os-release" DSH_INSTALL_UNAME_M=x86_64 \
  DSH_INSTALL_FAMILY=rpm bash "$ROOT/install.sh" 2>&1)" || fail 'forced family override failed'
grep -q 'DRY RUN  family=rpm$' <<<"$out" || fail 'forced family override was ignored'
pass 'DSH_INSTALL_FAMILY overrides detection'

printf 'NAME="Alpine Linux"\nID=alpine\n' > "$WORK/os-release"
if DSH_INSTALL_DRY_RUN=1 DSH_INSTALL_OS_RELEASE="$WORK/os-release" DSH_INSTALL_UNAME_M=x86_64 \
    bash "$ROOT/install.sh" >"$WORK/out" 2>&1; then
  fail 'unsupported distribution was accepted'
fi
grep -q 'cannot detect the package family' "$WORK/out" || fail 'unsupported distribution error message is unclear'
pass 'unsupported distribution fails with a clear message'

if DSH_INSTALL_DRY_RUN=1 DSH_INSTALL_OS_RELEASE="$WORK/os-release" DSH_INSTALL_UNAME_M=ppc64le \
    bash "$ROOT/install.sh" >"$WORK/out" 2>&1; then
  fail 'unsupported architecture was accepted'
fi
grep -q 'unsupported architecture' "$WORK/out" || fail 'unsupported architecture error message is unclear'
pass 'unsupported architecture fails with a clear message'

printf '\nAll installer detection checks passed.\n'
