#!/usr/bin/env bash
# Build the Linux .deb reproducibly from the pinned official source plus the pinned Linux port.
#
# Inputs (environment):
#   DSH_BUILD_REPO   this repository's root            (default /repo)
#   DSH_BUILD_ROOT   writable workspace volume          (default /build)
#   DSH_BUILD_OUT    artifact output directory          (default /out)
#   UPSTREAM_TAG     upstream git tag                   (default dsh-v0.2.3-alpha.4)
#   UPSTREAM_COMMIT  expected upstream commit           (default da0d9842…)
#   DSH_LINUX_RELEASE  release stamp, e.g. 0.2.3-alpha.4-linux.2
#                      (default: upstream version + -linux.1)
#   DSH_BUILD_NUMBER   appended to the default release stamp (default 1)
#   DSH_BUILD_FORMATS  comma list of package formats to build: deb, rpm, appimage, arch
#                      (default: deb — the historic single-format output;
#                       release CI builds deb,rpm,arch for the full Linux matrix. `arch` packages
#                       the same payload as deb: it requires deb to be requested as well)
#
# The script is the single source of truth for both local Docker builds and CI.
set -euo pipefail

REPO="${DSH_BUILD_REPO:-/repo}"
ROOT="${DSH_BUILD_ROOT:-/build}"
OUT="${DSH_BUILD_OUT:-/out}"
UPSTREAM_TAG="${UPSTREAM_TAG:-dsh-v0.2.3-alpha.4}"
UPSTREAM_COMMIT="${UPSTREAM_COMMIT:-da0d9842537f4ce472691d53ad9467eaa5a0b0a8}"
BUILD_NUMBER="${DSH_BUILD_NUMBER:-1}"
BUILD_FORMATS="${DSH_BUILD_FORMATS:-deb}"

log() { printf '\n=== [%s] %s ===\n' "$(date -u +%H:%M:%S)" "$*"; }

command -v node >/dev/null || { echo 'node is required' >&2; exit 1; }
command -v pnpm >/dev/null || { echo 'pnpm is required' >&2; exit 1; }
command -v git >/dev/null || { echo 'git is required' >&2; exit 1; }

# One machine architecture per release; the package managers spell it differently.
case "$(uname -m)" in
  x86_64|amd64)  DEB_ARCH="amd64"; RPM_ARCH="x86_64"; APPIMAGE_ARCH="x86_64"; PKG_ARCH="x86_64" ;;
  aarch64|arm64) DEB_ARCH="arm64"; RPM_ARCH="aarch64"; APPIMAGE_ARCH="aarch64"; PKG_ARCH="aarch64" ;;
  *) echo "unsupported build architecture: $(uname -m)" >&2; exit 1 ;;
esac

# Normalise and validate the requested formats. electron-builder spells AppImage with a capital A.
BUILD_FORMATS="$(printf '%s' "$BUILD_FORMATS" | tr '[:upper:]' '[:lower:]' | tr -d '[:space:]')"
[[ -n "$BUILD_FORMATS" ]] || { echo 'DSH_BUILD_FORMATS is empty' >&2; exit 1; }
TARGET_FORMATS=""
for format in ${BUILD_FORMATS//,/ }; do
  case "$format" in
    deb|rpm|arch) TARGET_FORMATS="${TARGET_FORMATS:+$TARGET_FORMATS,}$format" ;;
    appimage)  TARGET_FORMATS="${TARGET_FORMATS:+$TARGET_FORMATS,}AppImage" ;;
    *) echo "unsupported format in DSH_BUILD_FORMATS: $format (use deb, rpm, appimage, arch)" >&2; exit 2 ;;
  esac
done

# The pacman package is assembled from the .deb payload of the very same build: one application tree,
# one set of bytes, several installers. Asking for arch alone would silently invent a second build.
if [[ ",$BUILD_FORMATS," == *",arch,"* && ",$BUILD_FORMATS," != *",deb,"* ]]; then
  echo 'DSH_BUILD_FORMATS: `arch` packages the .deb payload, so it must be requested with `deb`' >&2
  exit 2
fi

# electron-builder knows deb/rpm/AppImage only; `arch` is a packaging stage over the built payload.
# Strip it before handing the format list to the vendored build script.
TARGET_UPSTREAM="$TARGET_FORMATS"
TARGET_UPSTREAM="${TARGET_UPSTREAM//,arch/}"
TARGET_UPSTREAM="${TARGET_UPSTREAM//arch,/}"
[[ "$TARGET_UPSTREAM" == "arch" ]] && TARGET_UPSTREAM=""
[[ -n "$TARGET_UPSTREAM" ]] || { echo 'no electron-builder formats left after stripping arch' >&2; exit 2; }

WORK="$ROOT/dsh-linux-build"
PORT="$WORK/port"
mkdir -p "$WORK" "$OUT/artifacts"

log 'stage the pinned Linux port (patches + build scripts)'
rm -rf "$PORT"
mkdir -p "$PORT"
cp -a "$REPO/vendor/port/." "$PORT/"

log "fetch official upstream $UPSTREAM_TAG"
if [[ ! -d "$PORT/upstream/.git" ]]; then
  bash "$PORT/scripts/fetch-upstream.sh" "$UPSTREAM_TAG"
fi
ACTUAL_COMMIT="$(git -C "$PORT/upstream" rev-parse HEAD)"
if [[ "$ACTUAL_COMMIT" != "$UPSTREAM_COMMIT" ]]; then
  echo "upstream commit mismatch: expected $UPSTREAM_COMMIT, got $ACTUAL_COMMIT" >&2
  exit 1
fi

log 'apply Linux port patches'
bash "$PORT/scripts/apply-patches.sh"

log 'apply this project overlay'
cp -a "$REPO/overlay/files/." "$PORT/upstream/"

UPSTREAM_VERSION="$(node -p "require('$PORT/upstream/apps/desktop/package.json').version")"
RELEASE="${DSH_LINUX_RELEASE:-${UPSTREAM_VERSION}-linux.${BUILD_NUMBER}}"
if ! [[ "$RELEASE" =~ ^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?$ ]]; then
  echo "release stamp is not valid semver: $RELEASE" >&2
  exit 1
fi
log "stamp release $RELEASE"
sed -i "s/__LINUX_RELEASE__/$RELEASE/g" "$PORT/upstream/apps/desktop/src/linux-update-key.ts"

log 'apply in-app updater patch'
git -C "$PORT/upstream" apply "$REPO/overlay/patches/0100-linux-update.patch"
git -C "$PORT/upstream" apply "$REPO/overlay/patches/0101-linux-editor-packaging.patch"
git -C "$PORT/upstream" apply "$REPO/overlay/patches/0102-rpm-capabilities.patch"

# Some networks cannot reach files.pythonhosted.org. Every wheel keeps its pinned SHA-256, so a
# mirror only changes where the bytes come from; hashes still decide whether they are accepted.
if [[ -n "${DSH_PYPI_MIRROR:-}" ]]; then
  log "rewrite Python wheel host to $DSH_PYPI_MIRROR"
  sed -i "s|https://files.pythonhosted.org/|${DSH_PYPI_MIRROR%/}/|g" "$PORT/upstream/scripts/primary-runtime/lock.json"
fi

log 'install workspace dependencies'
export CI=1
export DSH_DESKTOP_LINUX_HOME="$ROOT/dsh-desktop-home"
rm -rf "$DSH_DESKTOP_LINUX_HOME"
mkdir -p "$DSH_DESKTOP_LINUX_HOME"
pnpm --dir "$PORT/upstream" install --frozen-lockfile

log "build packages ($BUILD_FORMATS)"
# Optional: reuse a downloaded runtime cache (Electron, Node, Python wheels) from an earlier build.
if [[ -n "${DSH_DESKTOP_LINUX_DOWNLOAD_CACHE:-}" ]]; then
  export DSH_DESKTOP_LINUX_DOWNLOAD_CACHE
  log "runtime download cache: $DSH_DESKTOP_LINUX_DOWNLOAD_CACHE"
fi
# Network fetches for the bundled runtime (Node, Python, wheels) are cached by hash; a transient
# TLS failure only needs the same command to run again.
BUILD_OK=0
for attempt in 1 2 3; do
  if bash "$PORT/scripts/build.sh" --formats "$TARGET_UPSTREAM"; then BUILD_OK=1; break; fi
  echo "build attempt $attempt failed; retrying in 20s" >&2
  sleep 20
done
if [[ "$BUILD_OK" != 1 ]]; then
  echo 'build failed after 3 attempts' >&2
  exit 1
fi

log 'collect artifacts'
ARTIFACTS_DIR="$PORT/upstream/apps/desktop/.desktop-build/targets/linux-x64/unsigned-artifacts"
declare -a ASSETS=()

# ALT's apt-rpm cannot resolve SONAME capability requirements, so a second RPM is built from the
# same tree with ALT package names (DSH_RPM_ALT_DEPS=1 read by overlay/patches/0102).
ALT_RPM_SRC=""
if [[ ",$BUILD_FORMATS," == *",rpm,"* ]]; then
  log 'build ALT Linux rpm variant'
  NORMAL_RPM_SRC="$(find "$PORT/upstream/apps/desktop/.desktop-build" -type f -name '*.rpm' | head -n 1)"
  [[ -n "$NORMAL_RPM_SRC" ]] || { echo 'no rpm produced by the primary build' >&2; exit 1; }
  cp "$NORMAL_RPM_SRC" /tmp/dsh-normal.rpm
  ALT_OK=0
  for attempt in 1 2 3; do
    if DSH_RPM_ALT_DEPS=1 bash "$PORT/scripts/build.sh" --formats rpm; then ALT_OK=1; break; fi
    echo "ALT rpm attempt $attempt failed; retrying in 20s" >&2
    sleep 20
  done
  [[ "$ALT_OK" == 1 ]] || { echo 'ALT rpm build failed' >&2; exit 1; }
  ALT_RPM_SRC="$(find "$PORT/upstream/apps/desktop/.desktop-build" -type f -name '*.rpm' | head -n 1)"
  [[ -n "$ALT_RPM_SRC" ]] || { echo 'no ALT rpm produced' >&2; exit 1; }
  cp "$ALT_RPM_SRC" /tmp/dsh-alt.rpm
  cp /tmp/dsh-normal.rpm "$NORMAL_RPM_SRC"
fi

# Copy one built package under its published name and record size/checksum for build-info.
publish_file() {
  local built="$1" asset="$2" format="$3"
  cp -v "$built" "$OUT/artifacts/$asset"
  chmod 0644 "$OUT/artifacts/$asset"
  sha256sum "$OUT/artifacts/$asset" > "$OUT/artifacts/$asset.sha256"
  case "$format" in
    deb)
      if command -v dpkg-deb >/dev/null; then dpkg-deb -f "$OUT/artifacts/$asset" Package Version Architecture >/dev/null; fi
      ;;
    rpm)
      if command -v rpm >/dev/null; then rpm -qip "$OUT/artifacts/$asset" >/dev/null; fi
      ;;
  esac
  ASSETS+=("$asset")
}

# Find the single package matching a pattern and publish it under its release name.
collect() {
  local format="$1" pattern="$2" arch="$3" asset built
  built="$(find "$PORT/upstream/apps/desktop/.desktop-build" -type f -name "$pattern" | head -n 1)"
  if [[ -z "$built" ]]; then
    echo "no $pattern produced by the build" >&2
    exit 1
  fi
  case "$format" in
    deb) asset="deepseek-harness-${RELEASE}-linux-${arch}.deb" ;;
    rpm) asset="deepseek-harness-${RELEASE}-linux-${arch}.rpm" ;;
    appimage) asset="deepseek-harness-${RELEASE}-linux-${arch}.AppImage" ;;
  esac
  publish_file "$built" "$asset" "$format"
}

DEB_ASSET=""
for format in ${BUILD_FORMATS//,/ }; do
  case "$format" in
    deb)      collect deb      '*.deb'      "$DEB_ARCH"
      DEB_ASSET="$OUT/artifacts/deepseek-harness-${RELEASE}-linux-${DEB_ARCH}.deb" ;;
    rpm)
      [[ -n "${NORMAL_RPM_SRC:-}" && -n "$ALT_RPM_SRC" ]] || { echo 'rpm variants were not built' >&2; exit 1; }
      publish_file /tmp/dsh-normal.rpm "deepseek-harness-${RELEASE}-linux-${RPM_ARCH}.rpm" rpm
      publish_file /tmp/dsh-alt.rpm "deepseek-harness-${RELEASE}-linux-alt-${RPM_ARCH}.rpm" rpm
      ;;
    appimage) collect appimage '*.AppImage' "$APPIMAGE_ARCH" ;;
    arch)
      [[ -n "$DEB_ASSET" && -f "$DEB_ASSET" ]] || { echo 'arch packaging needs the collected deb' >&2; exit 1; }
      bash "$REPO/build/arch/make-arch-package.sh" \
        --deb "$DEB_ASSET" --release "$RELEASE" --arch "$PKG_ARCH" --out "$OUT/artifacts"
      PKG_ASSET="deepseek-harness-${RELEASE}-linux-${PKG_ARCH}.pkg.tar.zst"
      [[ -f "$OUT/artifacts/$PKG_ASSET" ]] || { echo "arch package was not produced: $PKG_ASSET" >&2; exit 1; }
      [[ -f "$OUT/artifacts/$PKG_ASSET.sha256" ]] || sha256sum "$OUT/artifacts/$PKG_ASSET" > "$OUT/artifacts/$PKG_ASSET.sha256"
      ASSETS+=("$PKG_ASSET") ;;
  esac
done

I=0
while [[ "$I" -lt "${#ASSETS[@]}" ]]; do
  printf 'asset: %s\n' "${ASSETS[$I]}"
  I=$((I + 1))
done

RELEASE="$RELEASE" \
UPSTREAM_VERSION="$UPSTREAM_VERSION" \
UPSTREAM_TAG="$UPSTREAM_TAG" \
UPSTREAM_COMMIT="$UPSTREAM_COMMIT" \
BUILD_FORMATS="$BUILD_FORMATS" \
DEB_ARCH="$DEB_ARCH" \
RPM_ARCH="$RPM_ARCH" \
PKG_ARCH="$PKG_ARCH" \
ASSETS_JSON="$(printf '%s\n' "${ASSETS[@]}")" \
node - "$OUT/artifacts/build-info.json" <<'NODE'
const { writeFileSync } = require('node:fs')
// Values arrive through the environment: an unquoted heredoc would let bash expand
// `${JSON.stringify(...)}` and fail with "bad substitution" (it did in the first CI runs).
const assets = (process.env.ASSETS_JSON ?? '').split('\n').filter((line) => line.length > 0)
const info = {
  release: process.env.RELEASE,
  upstreamVersion: process.env.UPSTREAM_VERSION,
  upstreamTag: process.env.UPSTREAM_TAG,
  upstreamCommit: process.env.UPSTREAM_COMMIT,
  port: 'ffyfox/dsh-desktop-linux (vendored, MIT)',
  formats: process.env.BUILD_FORMATS,
  architecture: { deb: process.env.DEB_ARCH, rpm: process.env.RPM_ARCH, pkg: process.env.PKG_ARCH },
  artifacts: assets,
  builtAt: new Date().toISOString(),
  repository: process.env.GITHUB_REPOSITORY ?? 'local',
  commit: process.env.GITHUB_SHA ?? 'local',
  runId: process.env.GITHUB_RUN_ID ?? 'local',
}
writeFileSync(process.argv[2], JSON.stringify(info, null, 2) + '\n')
NODE
cp -v "$OUT/artifacts/build-info.json" "$OUT/build-info.json"
log "done: ${ASSETS[*]}"
