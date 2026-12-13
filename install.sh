#!/usr/bin/env bash
# One-command installer for the DSH Desktop Linux client.
#
#   curl -fsSL https://raw.githubusercontent.com/Bulavackii/dsh-desktop-linux/master/install.sh | sudo bash
#
# The script detects the distribution family and architecture, downloads the matching package from
# the latest GitHub Release, verifies its SHA-256 against the published checksum and installs it with
# the system package manager:
#
#   Debian, Ubuntu, Astra Linux and other Debian derivatives  ->  .deb via apt
#   RED OS, ALT Linux, ROSA, Fedora and other RPM systems      ->  .rpm via dnf/yum/apt-rpm/rpm
#   Arch Linux, Manjaro, EndeavourOS and other Arch systems    ->  .pkg.tar.zst via pacman
#
# Supporting a new distribution means adding its ID to the lists below — nothing else.
# Test hooks (used by build/test/install-detection.sh): DSH_INSTALL_DRY_RUN=1, DSH_INSTALL_OS_RELEASE,
# DSH_INSTALL_UNAME_M, DSH_INSTALL_FAMILY, DSH_INSTALL_BASE_URL.
set -euo pipefail

REPOSITORY="Bulavackii/dsh-desktop-linux"
BASE_URL="${DSH_INSTALL_BASE_URL:-https://github.com/${REPOSITORY}/releases/latest/download}"
OS_RELEASE_FILE="${DSH_INSTALL_OS_RELEASE:-/etc/os-release}"
MACHINE="${DSH_INSTALL_UNAME_M:-$(uname -m)}"
DRY_RUN="${DSH_INSTALL_DRY_RUN:-0}"
FAMILY_OVERRIDE="${DSH_INSTALL_FAMILY:-}"
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

say() { printf '\033[1m==> %s\033[0m\n' "$*"; }
warn() { printf '\033[1;33m%s\033[0m\n' "$*"; }
fail() { printf '\033[1;31mERROR: %s\033[0m\n' "$*" >&2; exit 1; }

[[ "$(uname -s)" == "Linux" ]] || fail "this installer is for Linux"

# --- architecture ------------------------------------------------------------------------------
case "$MACHINE" in
  x86_64|amd64)
    DEB_ARCH="amd64"; RPM_ARCH="x86_64"; PKG_ARCH="x86_64"; HUMAN_ARCH="x86_64" ;;
  aarch64|arm64)
    DEB_ARCH="arm64"; RPM_ARCH="aarch64"; PKG_ARCH="aarch64"; HUMAN_ARCH="arm64" ;;
  *)
    fail "unsupported architecture: $MACHINE (packages are published for x86_64 and arm64)" ;;
esac

# --- distribution family -----------------------------------------------------------------------
# Field values are quotes-stripped by hand instead of `source`-ing os-release: the file is data, not
# a script, and an installer that runs as root should not execute whatever it contains.
os_field() {
  local field="$1" value=""
  [[ -r "$OS_RELEASE_FILE" ]] || return 0
  value="$(sed -n "s/^${field}=//p" "$OS_RELEASE_FILE" | head -n 1)"
  value="${value%\"}"; value="${value#\"}"
  value="${value%\'}"; value="${value#\'}"
  printf '%s' "$value"
}

OS_ID="$(os_field ID | tr '[:upper:]' '[:lower:]')"
OS_LIKE="$(os_field ID_LIKE | tr '[:upper:]' '[:lower:]')"
OS_NAME="$(os_field PRETTY_NAME)"
OS_VERSION="$(os_field VERSION_ID)"
[[ -n "$OS_NAME" ]] || OS_NAME="${OS_ID:-unknown distribution}"

# ALT's apt-rpm cannot resolve SONAME capability Requires, so ALT gets its own RPM variant whose
# dependencies are spelled with ALT package names (libgtk+3, libalsa, …).
ALT_VARIANT=0
case " $OS_LIKE $OS_ID " in
  *" alt "*|*" altlinux "*|*" alt-linux "*) ALT_VARIANT=1 ;;
esac

DEB_FAMILY_IDS=" debian ubuntu astra mos moses linuxmint pop kali astra-linux debian-gnu-linux "
RPM_FAMILY_IDS=" rhel redhat redos red-os fedora centos almalinux rocky ol altlinux alt rosa opensuse opensuse-leap opensuse-tumbleweed suse basalt "
PKG_FAMILY_IDS=" arch archlinux manjaro endeavouros garuda artix cachyos arcolinux "

detect_family() {
  local token
  if [[ -n "$FAMILY_OVERRIDE" ]]; then
    printf '%s' "$FAMILY_OVERRIDE"
    return
  fi
  for token in $OS_LIKE $OS_ID; do
    [[ -z "$token" ]] && continue
    case "$DEB_FAMILY_IDS" in *" $token "*) printf 'deb'; return ;; esac
    case "$RPM_FAMILY_IDS" in *" $token "*) printf 'rpm'; return ;; esac
    case "$PKG_FAMILY_IDS" in *" $token "*) printf 'pkg'; return ;; esac
  done
  # os-release without ID (some minimal images) still has the package manager installed. An ID that
  # is present but not in the lists is reported as unknown: guessing there would install the wrong
  # package format on a distribution nobody tested.
  if [[ -z "$OS_ID" ]]; then
    if command -v dpkg >/dev/null 2>&1; then printf 'deb'; return; fi
    if command -v rpm >/dev/null 2>&1; then printf 'rpm'; return; fi
  fi
  printf 'unknown'
}

FAMILY="$(detect_family)"
case "$FAMILY" in
  deb)
    ASSET="deepseek-harness-linux-${DEB_ARCH}.deb"
    PACKAGE_MANAGER="apt" ;;
  rpm)
    if [[ "$ALT_VARIANT" == "1" ]]; then
      ASSET="deepseek-harness-linux-alt-${RPM_ARCH}.rpm"
    else
      ASSET="deepseek-harness-linux-${RPM_ARCH}.rpm"
    fi
    if command -v dnf >/dev/null 2>&1; then PACKAGE_MANAGER="dnf"
    elif command -v yum >/dev/null 2>&1; then PACKAGE_MANAGER="yum"
    elif command -v apt-get >/dev/null 2>&1; then PACKAGE_MANAGER="apt-rpm"
    else PACKAGE_MANAGER="rpm"; fi ;;
  pkg)
    ASSET="deepseek-harness-linux-${PKG_ARCH}.pkg.tar.zst"
    PACKAGE_MANAGER="pacman" ;;
  *)
    fail "cannot detect the package family of '$OS_NAME'. Supported: Debian/Ubuntu/Astra, RED OS/ALT/ROSA/Fedora, Arch Linux/Manjaro. Report the output of 'cat /etc/os-release' at https://github.com/${REPOSITORY}/issues" ;;
esac

say "Detected ${OS_NAME}${OS_VERSION:+ ${OS_VERSION}} (${FAMILY}/${PACKAGE_MANAGER}, ${HUMAN_ARCH})"
say "Package: ${ASSET}"

if [[ "$DRY_RUN" == "1" ]]; then
  echo "DRY RUN  family=${FAMILY}"
  echo "DRY RUN  os_id=${OS_ID:-unknown}"
  echo "DRY RUN  asset=${ASSET}"
  echo "DRY RUN  package_manager=${PACKAGE_MANAGER}"
  echo "DRY RUN  base_url=${BASE_URL}"
  exit 0
fi

# --- prerequisites -----------------------------------------------------------------------------
for tool in curl sha256sum; do
  command -v "$tool" >/dev/null 2>&1 || fail "missing required tool: $tool"
done
if [[ "$(id -u)" -ne 0 ]]; then
  command -v sudo >/dev/null 2>&1 || fail "run as root or install sudo"
  SUDO="sudo"
else
  SUDO=""
fi

# --- signed manifest ---------------------------------------------------------------------------
# The in-app updater always verifies the Ed25519 signature; this installer does the same when the
# system OpenSSL can verify Ed25519 (3.x). Debian 12, Ubuntu 22.04+ and Astra 1.8 have OpenSSL 3;
# Astra 1.7 ships 1.1.1, where `pkeyutl` cannot verify Ed25519 one-shot, so the script falls back to
# the published .sha256 and says so. Set DSH_INSTALL_REQUIRE_SIGNATURE=1 to refuse that fallback.
REQUIRE_SIGNATURE="${DSH_INSTALL_REQUIRE_SIGNATURE:-0}"
VERIFY_ONLY="${DSH_INSTALL_VERIFY_ONLY:-0}"
ED25519_VERIFY=0
if command -v openssl >/dev/null 2>&1; then
  OPENSSL_MAJOR="$(openssl version 2>/dev/null | sed -n 's/^OpenSSL \([0-9][0-9]*\).*/\1/p')"
  if [[ -n "$OPENSSL_MAJOR" && "$OPENSSL_MAJOR" -ge 3 ]]; then ED25519_VERIFY=1; fi
fi

MANIFEST="${DSH_INSTALL_MANIFEST_FILE:-}"
SIG="${DSH_INSTALL_SIG_FILE:-}"
if [[ -z "$MANIFEST" ]]; then
  MANIFEST="$TMP_DIR/latest.json"
  SIG="$TMP_DIR/latest.json.sig"
  curl -fsSL --retry 3 -o "$MANIFEST" "$BASE_URL/latest.json" \
    || fail "cannot download the signed release manifest (latest.json)"
  curl -fsSL --retry 3 -o "$SIG" "$BASE_URL/latest.json.sig" \
    || fail "cannot download the release signature (latest.json.sig)"
elif [[ -z "$SIG" ]]; then
  fail "DSH_INSTALL_SIG_FILE is required together with DSH_INSTALL_MANIFEST_FILE"
fi

PUBKEY_FILE="${DSH_INSTALL_PUBKEY_FILE:-}"
if [[ -z "$PUBKEY_FILE" ]]; then
  PUBKEY_FILE="$TMP_DIR/update-public.pem"
  cat > "$PUBKEY_FILE" <<'PEM'
-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAmS9pielidHS7Ilbsm/tc1GwKSRj4kfgKFRCaL2Y4Nn0=
-----END PUBLIC KEY-----
PEM
fi

if [[ "$ED25519_VERIFY" == "1" ]]; then
  openssl base64 -d -A -in "$SIG" -out "$TMP_DIR/latest.sig.bin" 2>/dev/null \
    || fail "release signature is not valid base64"
  openssl pkeyutl -verify -pubin -inkey "$PUBKEY_FILE" -rawin \
    -in "$MANIFEST" -sigfile "$TMP_DIR/latest.sig.bin" >/dev/null 2>&1 \
    || fail "release signature is invalid: refusing to install an unverified package"
  say "Ed25519 signature verified"
elif [[ "$REQUIRE_SIGNATURE" == "1" ]]; then
  fail "OpenSSL 3 is required to verify the release signature (DSH_INSTALL_REQUIRE_SIGNATURE=1)"
else
  warn "OpenSSL 3 not found: the Ed25519 signature cannot be verified here, falling back to the checksum file"
fi

# The signed manifest names one package per family and architecture; the record is found by format
# and arch, because the release-named asset differs from the version-free name used here.
manifest_sha() {
  local want_format="$1" want_arch="$2"
  awk -v fmt="$want_format" -v arch="$want_arch" '
    /"format":[[:space:]]*"/ { f = $0; sub(/.*"format":[[:space:]]*"/, "", f); sub(/".*/, "", f) }
    /"arch":[[:space:]]*"/   { a = $0; sub(/.*"arch":[[:space:]]*"/, "", a); sub(/".*/, "", a) }
    /"sha256":[[:space:]]*"/ { s = $0; sub(/.*"sha256":[[:space:]]*"/, "", s); sub(/".*/, "", s);
                               if (f == fmt && a == arch) { print s; exit } }
  ' "$MANIFEST"
}

if [[ "$ALT_VARIANT" == "1" ]]; then
  # The ALT variant is published beside the manifest; its checksum comes from the release asset.
  EXPECTED=""
elif [[ "$FAMILY" == "deb" ]]; then
  EXPECTED="$(manifest_sha deb "$DEB_ARCH")"
elif [[ "$FAMILY" == "pkg" ]]; then
  EXPECTED="$(manifest_sha pkg "$PKG_ARCH")"
else
  EXPECTED="$(manifest_sha rpm "$RPM_ARCH")"
fi
if [[ -z "$EXPECTED" ]] && ! grep -q '"packages"' "$MANIFEST"; then
  # Manifest written before multi-package releases: the single deb object is the only package.
  EXPECTED="$(grep -o '"sha256": "[0-9a-f]*"' "$MANIFEST" 2>/dev/null | head -n 1 | cut -d'"' -f4)"
fi
if [[ -n "$EXPECTED" && "$ED25519_VERIFY" != "1" ]]; then
  # Without a signature check the manifest itself is not trusted; ignore its hash.
  EXPECTED=""
fi
if [[ -z "$EXPECTED" && "$ED25519_VERIFY" == "1" && "$ALT_VARIANT" != "1" ]]; then
  # A multi-package manifest that has no entry for this machine must fail loudly: silently falling
  # back to the first hash used to make an unsupported architecture try to download a missing asset.
  if grep -q '"packages"' "$MANIFEST"; then
    AVAILABLE="$(grep -oE '"format": "[a-z]+"|"arch": "[a-z0-9_]+"' "$MANIFEST" | paste - - | sed 's/"format": //; s/"arch": //; s/"//g; s/\t/\//' | tr '\n' ' ')"
    fail "release ${ASSET} does not contain a package for ${FAMILY}/${HUMAN_ARCH}. Published: ${AVAILABLE:-unknown}. Build for this architecture from source or report it in the issue tracker."
  fi
  fail "the signed manifest has no ${FAMILY} package named ${ASSET}"
fi

if [[ "$VERIFY_ONLY" == "1" ]]; then
  echo "VERIFY OK  asset=${ASSET} sha256=${EXPECTED:-checksum-file}"
  exit 0
fi

# --- download and verify -----------------------------------------------------------------------
if [[ -n "${DSH_INSTALL_PACKAGE_FILE:-}" ]]; then
  say "Using the local package ${DSH_INSTALL_PACKAGE_FILE}"
  cp "$DSH_INSTALL_PACKAGE_FILE" "$TMP_DIR/$ASSET"
else
  say "Downloading ${ASSET} from the latest GitHub Release"
  curl -fL --retry 3 --retry-delay 2 -o "$TMP_DIR/$ASSET" "$BASE_URL/$ASSET"
fi
if [[ -z "$EXPECTED" ]]; then
  curl -fsSL --retry 3 -o "$TMP_DIR/$ASSET.sha256" "$BASE_URL/$ASSET.sha256"
  EXPECTED="$(awk '{print $1}' "$TMP_DIR/$ASSET.sha256" | tr -d '\r')"
fi

say "Verifying SHA-256"
ACTUAL="$(sha256sum "$TMP_DIR/$ASSET" | awk '{print $1}')"
[[ -n "$EXPECTED" && "$EXPECTED" == "$ACTUAL" ]] || fail "checksum mismatch: expected $EXPECTED, got $ACTUAL"
echo "    $ACTUAL"

# --- install -----------------------------------------------------------------------------------
say "Installing with ${PACKAGE_MANAGER} (desktop dependencies are resolved automatically)"
case "$PACKAGE_MANAGER" in
  apt)
    $SUDO apt-get update -qq
    $SUDO apt-get install -y "$TMP_DIR/$ASSET" ;;
  dnf)
    # The package is an unsigned community build; its bytes were verified against the signed release
    # checksum above, so the RPM signature gate is skipped on purpose.
    $SUDO dnf install -y --nogpgcheck "$TMP_DIR/$ASSET" ;;
  yum)
    $SUDO yum install -y --nogpgcheck "$TMP_DIR/$ASSET" ;;
  apt-rpm)
    $SUDO apt-get install -y "$TMP_DIR/$ASSET" ;;
  rpm)
    $SUDO rpm -Uvh --replacepkgs "$TMP_DIR/$ASSET" || warn "rpm reported missing dependencies; install them and rerun, or use dnf" ;;
  pacman)
    $SUDO pacman -U --noconfirm --noprogressbar "$TMP_DIR/$ASSET" ;;
esac

say "Installed"
if command -v dpkg >/dev/null 2>&1; then
  dpkg -s deepseek-harness 2>/dev/null | awk '/^(Package|Version|Status):/' || true
fi
if command -v rpm >/dev/null 2>&1; then
  rpm -q deepseek-harness 2>/dev/null || true
fi
echo
echo "Launch \"DeepSeek Harness\" from the application menu, or run: deepseek-harness"
echo "CLI: enable it from the application menu (\"Manage dsh command…\") or run"
echo "  \"/opt/DeepSeek Harness/resources/runtime/cli/bin/dsh\" --version"
echo "Updates: application menu -> Check for Updates… ; optional package channel:"
echo "  Debian/Ubuntu/Astra: curl -fsSL https://bulavackii.github.io/${REPOSITORY#*/}/install-apt-repo.sh | sudo bash"
echo "  RED OS/ALT/ROSA:     curl -fsSL https://bulavackii.github.io/${REPOSITORY#*/}/rpm/install-rpm-repo.sh | sudo bash"
echo "  Arch/Manjaro:        application menu -> Check for Updates… ; or re-run this installer"
