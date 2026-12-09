#!/usr/bin/env bash
# Sign and lay out a static APT repository for the Linux .deb channel.
#
# Requires: dpkg-dev, apt-utils, gnupg. Run on Debian/Ubuntu (or in the project's builder image).
#
# Usage:
#   bash tools/make-apt-repo.sh \
#     --deb dist/artifacts/deepseek-harness-*.deb \
#     --out dist/apt \
#     --base-url https://example.github.io/dsh-desktop-linux/apt \
#     --gpg-key <fingerprint> \
#     [--gpg-home <dir>] [--origin "DSH Desktop Linux"]
#
# The generated tree is static: publish it as-is. Clients add:
#   deb [signed-by=/usr/share/keyrings/dsh-desktop.gpg] <base-url> stable main
set -euo pipefail

DEB=""
OUT="dist/apt"
BASE_URL=""
GPG_KEY="${DSH_APT_GPG_KEY:-}"
GPG_HOME="${DSH_APT_GPG_HOME:-}"
ORIGIN="DSH Desktop Linux"
LABEL="DSH Desktop Linux"
CODENAME="stable"
COMPONENT="main"
ARCH="amd64"
PACKAGE="deepseek-harness"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --deb) DEB="$2"; shift 2 ;;
    --out) OUT="$2"; shift 2 ;;
    --base-url) BASE_URL="$2"; shift 2 ;;
    --gpg-key) GPG_KEY="$2"; shift 2 ;;
    --gpg-home) GPG_HOME="$2"; shift 2 ;;
    --origin) ORIGIN="$2"; shift 2 ;;
    *) echo "unknown option: $1" >&2; exit 2 ;;
  esac
done

[[ -n "$DEB" && -f "$DEB" ]] || { echo '--deb must point at an existing .deb' >&2; exit 2; }
[[ -n "$GPG_KEY" ]] || { echo '--gpg-key (or DSH_APT_GPG_KEY) is required' >&2; exit 2; }
[[ -n "$BASE_URL" ]] || { echo '--base-url is required' >&2; exit 2; }
for tool in dpkg-scanpackages apt-ftparchive gpg gzip; do
  command -v "$tool" >/dev/null || { echo "missing tool: $tool" >&2; exit 1; }
done

GPG_ARGS=(--batch --yes)
if [[ -n "$GPG_HOME" ]]; then GPG_ARGS+=(--homedir "$GPG_HOME"); fi

rm -rf "$OUT"
POOL="$OUT/pool/$COMPONENT/d/$PACKAGE"
DIST="$OUT/dists/$CODENAME"
BINARY="$DIST/$COMPONENT/binary-$ARCH"
mkdir -p "$POOL" "$BINARY"

cp -v "$DEB" "$POOL/"
DEB_NAME="$(basename "$DEB")"

echo '==> Packages index'
(cd "$OUT" && dpkg-scanpackages --multiversion "pool" /dev/null > "dists/$CODENAME/$COMPONENT/binary-$ARCH/Packages")
gzip -kf "$BINARY/Packages"

echo '==> Release metadata'
apt-ftparchive \
  -o "APT::FTPArchive::Release::Origin=$ORIGIN" \
  -o "APT::FTPArchive::Release::Label=$LABEL" \
  -o "APT::FTPArchive::Release::Suite=$CODENAME" \
  -o "APT::FTPArchive::Release::Codename=$CODENAME" \
  -o "APT::FTPArchive::Release::Architectures=$ARCH" \
  -o "APT::FTPArchive::Release::Components=$COMPONENT" \
  release "$DIST" > "$DIST/Release"

echo '==> Sign Release'
gpg "${GPG_ARGS[@]}" --clearsign -o "$DIST/InRelease" "$DIST/Release"
gpg "${GPG_ARGS[@]}" -abs -o "$DIST/Release.gpg" "$DIST/Release"

echo '==> Export archive key'
mkdir -p "$OUT/keyring"
gpg "${GPG_ARGS[@]}" --export --armor "$GPG_KEY" > "$OUT/keyring/dsh-desktop-archive-keyring.asc"

cat > "$OUT/install-apt-repo.sh" <<INSTALL
#!/usr/bin/env bash
# Enable the signed DSH Desktop Linux APT channel.
set -euo pipefail
BASE_URL="\${DSH_APT_BASE_URL:-$BASE_URL}"
KEY_URL="\$BASE_URL/keyring/dsh-desktop-archive-keyring.asc"
KEYRING=/usr/share/keyrings/dsh-desktop.gpg
command -v curl >/dev/null || { echo 'curl is required' >&2; exit 1; }
curl -fsSL "\$KEY_URL" | gpg --dearmor -o "\$KEYRING"
echo "deb [signed-by=\$KEYRING] \$BASE_URL $CODENAME $COMPONENT" > /etc/apt/sources.list.d/dsh-desktop.list
apt-get update
echo 'DSH Desktop APT channel enabled. Future updates arrive with apt upgrade.'
INSTALL
chmod 755 "$OUT/install-apt-repo.sh"

echo '==> Self-check'
gpg "${GPG_ARGS[@]}" --verify "$DIST/InRelease" >/dev/null 2>&1 || true
cat "$DIST/Release"
echo
echo "APT repository ready: $OUT (package $DEB_NAME, base URL $BASE_URL)"
echo "Client enable: curl -fsSL $BASE_URL/install-apt-repo.sh | sudo bash"
