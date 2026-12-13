#!/usr/bin/env bash
# Turn the built Debian package into an Arch Linux pacman package (.pkg.tar.zst).
#
# The Linux client is compiled once from the pinned upstream source plus the Linux port
# (build/ci-build.sh). The .deb produced by that build is the payload of record: the Arch package is
# assembled from exactly the same files, so every distribution ships the same application tree and
# the signed update manifest can point each family at its own package.
#
# This is deliberate: the release pipeline is Ubuntu-based (electron-builder, fpm, Node 24), and
# recompiling the Electron tree inside an Arch container would produce different bytes for no user-
# visible benefit. Detecting drift is cheap (the payload is compared with the .deb in CI), while the
# source-build path through vendor/port/PKGBUILD stays available for people who want a native build.
#
# Usage:
#   bash build/arch/make-arch-package.sh \
#     --deb dist/artifacts/deepseek-harness-0.2.3-alpha.4-linux.6-linux-amd64.deb \
#     --release 0.2.3-alpha.4-linux.6 --arch x86_64 --out dist/artifacts
#
# Output: <out>/deepseek-harness-<release>-linux-<arch>.pkg.tar.zst and its .sha256.
#
# Requirements: dpkg-deb, tar, zstd. bsdtar is optional (package metadata inspection).
set -euo pipefail

DEB=""
RELEASE=""
PKGARCH="x86_64"
OUT=""
PKGREL="${DSH_PKGREL:-1}"
WORK=""

log() { printf '\n=== [%s] %s ===\n' "$(date -u +%H:%M:%S)" "$*"; }
die() { printf 'ERROR: %s\n' "$*" >&2; exit 1; }

while [[ $# -gt 0 ]]; do
  case "$1" in
    --deb) DEB="${2:?--deb needs a path}"; shift 2 ;;
    --release) RELEASE="${2:?--release needs a value}"; shift 2 ;;
    --arch) PKGARCH="${2:?--arch needs a value}"; shift 2 ;;
    --out) OUT="${2:?--out needs a path}"; shift 2 ;;
    --work) WORK="${2:?--work needs a path}"; shift 2 ;;
    -h|--help) sed -n '2,26p' "$0"; exit 0 ;;
    *) die "unknown argument: $1" ;;
  esac
done

[[ -n "$DEB" ]] || die "--deb is required"
[[ -f "$DEB" ]] || die "deb not found: $DEB"
[[ -n "$RELEASE" ]] || die "--release is required"
[[ -n "$OUT" ]] || die "--out is required"
case "$PKGARCH" in
  x86_64|aarch64) ;;
  *) die "unsupported package architecture: $PKGARCH (use x86_64 or aarch64)" ;;
esac
for tool in dpkg-deb tar zstd; do
  command -v "$tool" >/dev/null 2>&1 || die "missing required tool: $tool"
done

# Arch package versions cannot contain hyphens: the hyphen separates pkgver from pkgrel in file
# names. Release stamps (0.2.3-alpha.4-linux.6) use them as separators, so map the same separators
# to underscores, which pacman's vercmp treats like dots.
PKGVER="${RELEASE//-/_}"
[[ "$PKGVER" =~ ^[0-9][0-9A-Za-z._+~]*$ ]] || die "release '$RELEASE' does not map to a valid pacman pkgver '$PKGVER'"
[[ "$PKGREL" =~ ^[0-9]+([.][0-9]+)?$ ]] || die "invalid pkgrel: $PKGREL"

if [[ -z "$WORK" ]]; then
  WORK="$(mktemp -d)"
  CLEAN_WORK=1
else
  mkdir -p "$WORK"
  CLEAN_WORK=0
fi
trap 'if [[ "${CLEAN_WORK:-0}" == 1 ]]; then rm -rf "$WORK"; fi' EXIT

ROOTFS="$WORK/rootfs"
PKGROOT="$WORK/pkgroot"
rm -rf "$ROOTFS" "$PKGROOT"
mkdir -p "$ROOTFS" "$PKGROOT" "$OUT"

log "extract the deb payload: $DEB"
dpkg-deb -x "$DEB" "$ROOTFS"

APP_NAME="$(find "$ROOTFS/opt" -mindepth 1 -maxdepth 1 -type d -printf '%f\n' 2>/dev/null | head -n 1)"
[[ -n "$APP_NAME" ]] || die "the deb payload has no /opt/<app> directory"
APP_PREFIX="/opt/$APP_NAME"
[[ -x "$ROOTFS$APP_PREFIX/deepseek-harness" ]] || die "missing executable: $ROOTFS$APP_PREFIX/deepseek-harness"
[[ -f "$ROOTFS$APP_PREFIX/chrome-sandbox" ]] || die "missing chrome-sandbox in $APP_PREFIX"
log "application prefix: $APP_PREFIX"

log "assemble the pacman payload"
cp -a "$ROOTFS/opt" "$PKGROOT/"
if [[ -d "$ROOTFS/usr" ]]; then
  cp -a "$ROOTFS/usr" "$PKGROOT/"
fi

# The deb's postinst creates this link through update-alternatives. pacman has no alternatives for a
# regular package, so ship a plain symlink: the same command name and the same target as the deb.
mkdir -p "$PKGROOT/usr/bin"
if [[ -L "$PKGROOT/usr/bin/deepseek-harness" ]]; then
  :
elif [[ -e "$PKGROOT/usr/bin/deepseek-harness" ]]; then
  die "the deb payload already contains a non-symlink /usr/bin/deepseek-harness"
else
  ln -s "$APP_PREFIX/deepseek-harness" "$PKGROOT/usr/bin/deepseek-harness"
fi

INSTALLED_SIZE="$(du -sb "$PKGROOT" | awk '{print $1}')"
BUILD_DATE="$(date -u +%s)"

log "write package metadata (.PKGINFO, .INSTALL)"
cat > "$PKGROOT/.PKGINFO" <<EOF
pkgname = deepseek-harness
pkgbase = deepseek-harness
pkgver = $PKGVER-$PKGREL
pkgdesc = Electron desktop shell for the bundled dsh runtime (unofficial DeepSeek Harness Linux build)
url = https://github.com/Bulavackii/dsh-desktop-linux
builddate = $BUILD_DATE
packager = DSH Desktop Linux <dsh-desktop-linux@users.noreply.github.com>
size = $INSTALLED_SIZE
arch = $PKGARCH
license = MIT
depend = gtk3
depend = nss
depend = libnotify
depend = libxtst
depend = xdg-utils
depend = at-spi2-core
depend = libsecret
depend = alsa-lib
depend = dbus
depend = libxcrypt-compat
depend = libdbusmenu-glib
conflict = deepseek-harness-desktop
EOF

# The install script mirrors the deb's postinst/postrm: chrome-sandbox permissions depend on whether
# the kernel allows unprivileged user namespaces, caches are refreshed, and the bundled AppArmor
# profile is installed only when the running parser supports it (Arch does not enable AppArmor by
# default; the profile is inert then and is removed with the package).
cat > "$PKGROOT/.INSTALL" <<'EOF'
post_install() {
  _dsh_set_sandbox_mode
  _dsh_refresh_caches
  _dsh_install_apparmor
}

post_upgrade() {
  _dsh_set_sandbox_mode
  _dsh_refresh_caches
  _dsh_install_apparmor
}

pre_remove() {
  _dsh_remove_apparmor
}

post_remove() {
  _dsh_refresh_caches
}

_dsh_set_sandbox_mode() {
  _sandbox="@APP_PREFIX@/chrome-sandbox"
  if command -v unshare >/dev/null 2>&1 && [ -L /proc/self/ns/user ] && unshare --user true 2>/dev/null; then
    chmod 0755 "$_sandbox" 2>/dev/null || true
  else
    chmod 4755 "$_sandbox" 2>/dev/null || true
  fi
}

_dsh_refresh_caches() {
  command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database -q /usr/share/applications 2>/dev/null || true
  command -v update-mime-database >/dev/null 2>&1 && update-mime-database /usr/share/mime 2>/dev/null || true
}

_dsh_install_apparmor() {
  _profile="@APP_PREFIX@/resources/apparmor-profile"
  _dest=/etc/apparmor.d/deepseek-harness
  [ -f "$_profile" ] || return 0
  [ -d /etc/apparmor.d ] || return 0
  command -v apparmor_parser >/dev/null 2>&1 || return 0
  # Newer profiles use abi/4.0; the parser rejects them with a clear exit status on older systems,
  # which is exactly the deb behaviour: skip silently instead of failing the transaction.
  apparmor_parser --skip-kernel-load --debug "$_profile" >/dev/null 2>&1 || return 0
  cp -f "$_profile" "$_dest"
  # Live parsing is meaningless in a chroot; /run/systemd/system exists only on a booted system.
  [ -d /run/systemd/system ] || return 0
  apparmor_parser --replace --write-cache --skip-read-cache "$_dest" 2>/dev/null || true
}

_dsh_remove_apparmor() {
  _dest=/etc/apparmor.d/deepseek-harness
  [ -f "$_dest" ] || return 0
  command -v apparmor_parser >/dev/null 2>&1 && apparmor_parser --remove "$_dest" 2>/dev/null || true
  rm -f "$_dest"
}
EOF
sed -i "s|@APP_PREFIX@|$APP_PREFIX|g" "$PKGROOT/.INSTALL"

# A .MTREE index is optional for pacman but lets `pacman -Qkk` verify file integrity. Generate it when
# bsdtar is available; the package stays valid without one.
if command -v bsdtar >/dev/null 2>&1; then
  ( cd "$PKGROOT" && bsdtar -czf .MTREE --format=mtree \
      --options='!all,use-set,type,uid,gid,mode,time,size,md5,sha256,link' \
      .PKGINFO .INSTALL opt usr ) || rm -f "$PKGROOT/.MTREE"
fi

ASSET="deepseek-harness-${RELEASE}-linux-${PKGARCH}.pkg.tar.zst"
OUTPKG="$OUT/$ASSET"

log "compress the package (zstd, all CPUs): $ASSET"
(
  cd "$PKGROOT"
  MTREE_ARG=""
  [[ -f .MTREE ]] && MTREE_ARG=".MTREE"
  tar --numeric-owner --owner=0 --group=0 --mtime="@$BUILD_DATE" -cf - \
    .PKGINFO .INSTALL $MTREE_ARG opt usr \
    | zstd -q -T0 -19 -o "$OUTPKG"
)

log "verify the archive"
zstd -t "$OUTPKG" >/dev/null
tar --use-compress-program=unzstd -tf "$OUTPKG" >/dev/null
[[ "$(tar --use-compress-program=unzstd -xOf "$OUTPKG" .PKGINFO | grep -c '^pkgname = deepseek-harness$')" == 1 ]] \
  || die "the package metadata does not name the package deepseek-harness"

sha256sum "$OUTPKG" > "$OUTPKG.sha256"

log "done"
printf 'asset:     %s\n' "$ASSET"
printf 'installed: %s bytes\n' "$INSTALLED_SIZE"
printf 'package:   %s bytes\n' "$(stat -c %s "$OUTPKG")"
