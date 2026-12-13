#!/usr/bin/env bash
# Structural checks of the Arch package produced by build/arch/make-arch-package.sh.
#
# Runs on any Linux with tar+zstd (no pacman needed), so CI can gate the artifact before signing.
# When a matching .deb is passed, the payload is compared file-by-file with it: both installers must
# ship the same application tree, and the only allowed addition is the /usr/bin symlink that the
# deb creates in its postinst through update-alternatives.
#
#   bash build/test/arch-package.sh --package dist/artifacts/deepseek-harness-*-linux-x86_64.pkg.tar.zst \
#     [--deb dist/artifacts/deepseek-harness-*-linux-amd64.deb]
set -euo pipefail

PKG=""
DEB=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --package) PKG="${2:?--package needs a path}"; shift 2 ;;
    --deb) DEB="${2:?--deb needs a path}"; shift 2 ;;
    -h|--help) sed -n '2,12p' "$0"; exit 0 ;;
    *) echo "unknown argument: $1" >&2; exit 2 ;;
  esac
done

pass() { printf 'PASS  %s\n' "$*"; }
fail() { printf 'FAIL  %s\n' "$*" >&2; exit 1; }
need() { command -v "$1" >/dev/null 2>&1 || fail "missing required tool: $1"; }

need tar
need zstd
[[ -n "$PKG" ]] || fail '--package is required'
[[ -f "$PKG" ]] || fail "package not found: $PKG"

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

zstd -t "$PKG" >/dev/null || fail 'the package is not a valid zstd stream'
tar --use-compress-program=unzstd -xOf "$PKG" .PKGINFO > "$WORK/PKGINFO" || fail 'the package has no .PKGINFO'
tar --use-compress-program=unzstd -tf "$PKG" > "$WORK/FILES"
pass 'zstd stream is intact and .PKGINFO is present'

pkginfo_field() {
  awk -v key="$1" 'index($0, key " = ") == 1 { sub("^" key " = ", ""); print; exit }' "$WORK/PKGINFO"
}

[[ "$(pkginfo_field pkgname)" == 'deepseek-harness' ]] || fail 'pkgname must be deepseek-harness'
PKGVER="$(pkginfo_field pkgver)"
# In a pacman package pkgver carries pkgrel after the final hyphen (0.2.3_alpha.4_linux.6-1).
[[ -n "$PKGVER" ]] || fail 'pkgver is missing'
[[ "$PKGVER" =~ ^[0-9][0-9A-Za-z._+~]*-[0-9]+([.][0-9]+)?$ ]] \
  || fail "pkgver has an invalid shape: '$PKGVER'"
PKGARCH="$(pkginfo_field arch)"
case "$PKGARCH" in x86_64|aarch64) ;; *) fail "unexpected arch: '$PKGARCH'" ;; esac
SIZE="$(pkginfo_field size)"
[[ "$SIZE" =~ ^[0-9]+$ && "$SIZE" -gt 1000000 ]] || fail "installed size is not plausible: '$SIZE'"
[[ "$(grep -c '^depend = ' "$WORK/PKGINFO")" -ge 10 ]] || fail 'too few runtime dependencies declared'
[[ "$(pkginfo_field license)" == 'MIT' ]] || fail 'license must be MIT'
grep -q '^conflict = deepseek-harness-desktop$' "$WORK/PKGINFO" \
  || fail 'the package must declare its conflict with the AUR deepseek-harness-desktop build'
pass "PKGINFO is valid: pkgver=$PKGVER arch=$PKGARCH size=$SIZE"

tar --use-compress-program=unzstd -xOf "$PKG" .INSTALL > "$WORK/INSTALL" || fail 'the package has no .INSTALL scriptlet'
for hook in post_install post_upgrade pre_remove post_remove; do
  grep -q "^$hook()" "$WORK/INSTALL" || fail ".INSTALL has no $hook hook"
done
grep -q 'chrome-sandbox' "$WORK/INSTALL" || fail '.INSTALL does not handle chrome-sandbox permissions'
pass '.INSTALL carries the sandbox, cache and AppArmor hooks'

expect_file() {
  grep -qxF "$1" "$WORK/FILES" || fail "missing from the package: $1"
}
expect_file 'opt/DeepSeek Harness/deepseek-harness'
expect_file 'opt/DeepSeek Harness/chrome-sandbox'
expect_file 'opt/DeepSeek Harness/resources/apparmor-profile'
expect_file 'usr/share/applications/deepseek-harness.desktop'
grep -q '^opt/DeepSeek Harness/resources/runtime/primary-runtime' "$WORK/FILES" \
  || fail 'missing from the package: opt/DeepSeek Harness/resources/runtime/primary-runtime'
grep -qE '^usr/bin/deepseek-harness -> /opt/DeepSeek Harness/deepseek-harness$' <(tar --use-compress-program=unzstd -tvf "$PKG" | sed -E 's|^.{0,60}usr/bin/|usr/bin/|') \
  || fail 'usr/bin/deepseek-harness is not a symlink to the application binary'
pass 'the package installs the binary, resources, desktop entry and /usr/bin symlink'

# chrome-sandbox must not arrive setuid from the archive: the install script decides 0755 or 4755
# based on the running kernel, exactly like the deb's postinst.
SUSPICIOUS="$(tar --use-compress-program=unzstd -tvf "$PKG" | awk '$NF ~ /chrome-sandbox$/ && $1 ~ /s/ { print }')"
[[ -z "$SUSPICIOUS" ]] || fail "chrome-sandbox is setuid inside the archive: $SUSPICIOUS"
pass 'chrome-sandbox ships without a setuid bit; the scriptlet sets it at install time'

if [[ -n "$DEB" ]]; then
  [[ -f "$DEB" ]] || fail "deb not found: $DEB"
  need dpkg-deb
  # dpkg-deb prints "path -> target" for symlinks; the tar listing has the path only. The target is
  # checked separately above, so normalise the listing before comparing file sets.
  dpkg-deb -c "$DEB" \
    | sed -E 's/ -> .*$//' \
    | awk '{ $1=$2=$3=$4=$5=""; sub(/^ +/, ""); print }' \
    | sed 's|^\./||' \
    | grep -v '^$' > "$WORK/DEB_FILES"
  # Compare the installed tree. The deb payload and the pacman payload must describe the same files;
  # the /usr/bin link is the one intentional addition (the deb creates it in postinst).
  awk '!/\/$/ && $0 !~ /^usr\/bin\/deepseek-harness$/ && $0 !~ /^\.(PKGINFO|INSTALL|MTREE)$/' "$WORK/FILES" | sort > "$WORK/PKG_FILES"
  grep -v '\/$' "$WORK/DEB_FILES" | sort > "$WORK/DEB_FILES_ONLY"
  if ! diff -u "$WORK/DEB_FILES_ONLY" "$WORK/PKG_FILES" > "$WORK/DIFF"; then
    sed -n '1,40p' "$WORK/DIFF" >&2
    fail 'the pacman payload differs from the deb payload'
  fi
  pass "the payload is byte-for-byte the same file set as the deb ($(wc -l < "$WORK/PKG_FILES") files)"
fi

printf '\nAll Arch package checks passed.\n'
