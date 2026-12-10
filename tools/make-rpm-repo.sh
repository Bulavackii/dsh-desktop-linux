#!/usr/bin/env bash
# Sign and lay out a static RPM repository for the Linux .rpm channel (RED OS, ALT Linux, ROSA, Fedora).
#
# Requires: createrepo_c (or createrepo), gnupg, rpm. Run on a machine with those tools (the release
# CI uses the same Ubuntu runner as the .deb channel plus the `rpm` and `createrepo-c` packages).
#
# Usage:
#   bash tools/make-rpm-repo.sh \
#     --rpm dist/artifacts/deepseek-harness-*.rpm \
#     --out dist/pages/rpm \
#     --base-url https://example.github.io/dsh-desktop-linux/rpm \
#     --gpg-key <fingerprint> \
#     [--gpg-home <dir>] [--origin "DSH Desktop Linux"]
#
# The generated tree is static: publish it as-is. Clients add the repository with
#   dnf config-manager --add-repo <base-url>/deepseek-harness.repo
# or run the generated install-rpm-repo.sh.
#
# Package-format security: community .rpm builds are unsigned, so `gpgcheck=0` skips the per-package
# signature. Integrity still comes from `repo_gpgcheck=1`: dnf verifies this repository's signed
# repomd.xml, whose checksums cover every package. In-app updates do not rely on this repository at
# all — they verify the Ed25519-signed manifest and the package SHA-256 before calling the installer.
set -euo pipefail

RPM_FILE=""
OUT="dist/pages/rpm"
BASE_URL=""
GPG_KEY="${DSH_RPM_GPG_KEY:-${DSH_APT_GPG_KEY:-}}"
GPG_HOME="${DSH_RPM_GPG_HOME:-${DSH_APT_GPG_HOME:-}}"
ORIGIN="DSH Desktop Linux"
ARCH=""

while [[ $# -gt 0 ]]; do
  case "$1" in
    --rpm) RPM_FILE="$2"; shift 2 ;;
    --out) OUT="$2"; shift 2 ;;
    --base-url) BASE_URL="$2"; shift 2 ;;
    --gpg-key) GPG_KEY="$2"; shift 2 ;;
    --gpg-home) GPG_HOME="$2"; shift 2 ;;
    --origin) ORIGIN="$2"; shift 2 ;;
    --arch) ARCH="$2"; shift 2 ;;
    *) echo "unknown option: $1" >&2; exit 2 ;;
  esac
done

[[ -n "$RPM_FILE" && -f "$RPM_FILE" ]] || { echo '--rpm must point at an existing .rpm' >&2; exit 2; }
[[ -n "$GPG_KEY" ]] || { echo '--gpg-key (or DSH_RPM_GPG_KEY) is required' >&2; exit 2; }
[[ -n "$BASE_URL" ]] || { echo '--base-url is required' >&2; exit 2; }

CREATEREPO=""
for candidate in createrepo_c createrepo; do
  if command -v "$candidate" >/dev/null 2>&1; then CREATEREPO="$candidate"; break; fi
done
[[ -n "$CREATEREPO" ]] || { echo 'missing tool: createrepo_c (or createrepo)' >&2; exit 1; }
for tool in gpg rpm; do
  command -v "$tool" >/dev/null 2>&1 || { echo "missing tool: $tool" >&2; exit 1; }
done

GPG_ARGS=(--batch --yes)
if [[ -n "$GPG_HOME" ]]; then GPG_ARGS+=(--homedir "$GPG_HOME"); fi

if [[ -z "$ARCH" ]]; then
  ARCH="$(rpm -qp --qf '%{ARCH}' "$RPM_FILE" 2>/dev/null || true)"
  [[ -n "$ARCH" ]] || { echo 'cannot read the package architecture; pass --arch' >&2; exit 1; }
fi

rm -rf "$OUT"
mkdir -p "$OUT/Packages"
cp -v "$RPM_FILE" "$OUT/Packages/"

echo '==> Repository metadata'
"$CREATEREPO" --quiet --database "$OUT"

echo '==> Sign repomd.xml (dnf verifies this signature, not the unsigned packages)'
gpg "${GPG_ARGS[@]}" --armor --detach-sign \
  --output "$OUT/repodata/repomd.xml.asc" \
  "$OUT/repodata/repomd.xml"

echo '==> Export repository key'
gpg "${GPG_ARGS[@]}" --export --armor "$GPG_KEY" > "$OUT/RPM-GPG-KEY-dsh-desktop"

cat > "$OUT/deepseek-harness.repo" <<REPO
[deepseek-harness]
name=DeepSeek Harness (DSH Desktop Linux)
baseurl=${BASE_URL}
enabled=1
gpgcheck=0
repo_gpgcheck=1
gpgkey=${BASE_URL}/RPM-GPG-KEY-dsh-desktop
metadata_expire=6h
REPO

cat > "$OUT/install-rpm-repo.sh" <<INSTALL
#!/usr/bin/env bash
# Enable the signed DSH Desktop Linux RPM channel.
set -euo pipefail
BASE_URL="\${DSH_RPM_BASE_URL:-$BASE_URL}"
KEY_URL="\$BASE_URL/RPM-GPG-KEY-dsh-desktop"
REPO_FILE=/etc/yum.repos.d/deepseek-harness.repo
command -v curl >/dev/null || { echo 'curl is required' >&2; exit 1; }
command -v rpm >/dev/null || { echo 'rpm is required' >&2; exit 1; }
curl -fsSL "\$KEY_URL" -o /tmp/dsh-desktop-rpm-key.asc
rpm --import /tmp/dsh-desktop-rpm-key.asc && rm -f /tmp/dsh-desktop-rpm-key.asc
curl -fsSL "\$BASE_URL/deepseek-harness.repo" -o "\$REPO_FILE"
if command -v dnf >/dev/null; then dnf makecache
elif command -v yum >/dev/null; then yum makecache
else echo 'Repository file installed; refresh your package manager cache manually.' >&2; fi
echo 'DSH Desktop RPM channel enabled. Future updates arrive with dnf upgrade.'
INSTALL
chmod 755 "$OUT/install-rpm-repo.sh"

echo '==> Self-check'
gpg "${GPG_ARGS[@]}" --verify "$OUT/repodata/repomd.xml.asc" "$OUT/repodata/repomd.xml" >/dev/null
rpm -qp --qf 'package: %{NAME} %{VERSION}-%{RELEASE} %{ARCH}\n' "$OUT/Packages/$(basename "$RPM_FILE")"
echo
echo "RPM repository ready: $OUT (base URL $BASE_URL, arch $ARCH)"
echo "Client enable: curl -fsSL $BASE_URL/install-rpm-repo.sh | sudo bash"
