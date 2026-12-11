#!/usr/bin/env bash
# Build the macOS Intel (x86_64) desktop client from the pinned upstream source.
#
# This is the same upstream deepseek-harness monorepo the Linux port builds from,
# but the macOS target needs no Linux port patches: it is packaged by the
# upstream macOS tooling and left UNSIGNED, so it runs after the user allows it
# in System Settings (Gatekeeper) — signing needs an Apple Developer account.
#
# Usage:
#   bash build/macos/build-macos-intel.sh
#   UPSTREAM_TAG=dsh-v0.2.3-alpha.4 bash build/macos/build-macos-intel.sh
#
# Requirements (host): macOS on Intel, Xcode command line tools, Node 24.22.3,
# pnpm 11.28.5, git, network access. Apple Silicon works too when Rosetta is
# installed (upstream requires `arch -x86_64` to execute).
#
# Output: .build/macos-intel/artifacts/{*.dmg,*.zip,SHA256SUMS,build-info.json}
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
UPSTREAM_TAG="${UPSTREAM_TAG:-dsh-v0.2.3-alpha.4}"
UPSTREAM_COMMIT="${UPSTREAM_COMMIT:-da0d9842537f4ce472691d53ad9467eaa5a0b0a8}"
UPSTREAM_REPO="${UPSTREAM_REPO:-https://github.com/deepseek-ai/deepseek-harness.git}"
export UPSTREAM_TAG UPSTREAM_COMMIT UPSTREAM_REPO
OUT_ROOT="${OUT_ROOT:-$REPO_ROOT/.build/macos-intel}"
WORK="$OUT_ROOT/upstream"
ARTIFACTS="$OUT_ROOT/artifacts"

log() { printf '\n=== [%s] %s ===\n' "$(date -u +%H:%M:%S)" "$*"; }
fail() { echo "error: $*" >&2; exit 1; }

[[ "$(uname -s)" == "Darwin" ]] || fail "macOS build must run on Darwin (got $(uname -s))"
case "$(uname -m)" in
  x86_64) host_arch="x64" ;;
  arm64)  host_arch="arm64" ;;
  *) fail "unsupported host architecture $(uname -m)" ;;
esac
command -v node >/dev/null || fail "node is required"
command -v pnpm >/dev/null || fail "pnpm is required (11.28.5)"
command -v git >/dev/null || fail "git is required"
command -v hdiutil >/dev/null || fail "hdiutil is required (macOS)"
if [[ "$host_arch" == "arm64" ]]; then
  arch -x86_64 /usr/bin/true || fail "Apple Silicon host needs Rosetta 2 to build the x64 target"
fi

rm -rf "$ARTIFACTS"
mkdir -p "$ARTIFACTS"

log "fetch upstream $UPSTREAM_TAG"
rm -rf "$WORK"
git clone --depth 1 --branch "$UPSTREAM_TAG" "$UPSTREAM_REPO" "$WORK"
actual_commit="$(git -C "$WORK" rev-parse HEAD)"
if [[ -n "$UPSTREAM_COMMIT" && "$actual_commit" != "$UPSTREAM_COMMIT" ]]; then
  fail "upstream commit mismatch: expected $UPSTREAM_COMMIT, got $actual_commit"
fi
upstream_version="$(node -p "require('$WORK/apps/desktop/package.json').version")"
log "upstream $UPSTREAM_TAG ($actual_commit), desktop $upstream_version"

# The upstream runtime smoke exercises native LibreOffice conversion. That check needs a signed,
# notarized macOS session (Apple Developer account); an unsigned CI artifact cannot run it, and on
# the hosted Intel runner it times out inside LibreOffice. Skip only that conversion assertion — the
# rest of the runtime smoke (Host boot, frontend, plugins, skills, install) still runs. Set
# SKIP_OFFICE_SMOKE=0 on a signed local build to keep the full check.
if [[ "${SKIP_OFFICE_SMOKE:-1}" == "1" ]]; then
  log "patch upstream smoke: skip native Office conversion for the unsigned artifact"
  node - "$WORK/apps/desktop/scripts/smoke-runtime.ts" <<'NODE'
const fs = require('node:fs')
const [file] = process.argv.slice(2)
let text = fs.readFileSync(file, 'utf8')
const plain = '    for (const { extension } of inputs) {'
const guarded = "    if (process.env.DSH_DESKTOP_SMOKE_OFFICE !== '0') for (const { extension } of inputs) {"
const count = text.split(plain).length - 1
if (count !== 2) {
  console.error(`smoke-runtime.ts: expected 2 Office loops, found ${count}; upstream changed the smoke`)
  process.exit(1)
}
text = text.split(plain).join(guarded)
const success = "console.log('desktop runtime: DOCX, XLSX, PPTX to PDF, image rendering, conversion, and recalculation passed')"
if (!text.includes(success)) {
  console.error('smoke-runtime.ts: Office success log line not found; upstream changed the smoke')
  process.exit(1)
}
text = text.replace(
  success,
  "console.log(process.env.DSH_DESKTOP_SMOKE_OFFICE === '0' ? 'desktop runtime: Office conversion smoke skipped (unsigned build)' : 'desktop runtime: DOCX, XLSX, PPTX to PDF, image rendering, conversion, and recalculation passed')",
)
fs.writeFileSync(file, text)
console.log('smoke-runtime.ts: Office conversion guarded by DSH_DESKTOP_SMOKE_OFFICE')
NODE
  export DSH_DESKTOP_SMOKE_OFFICE=0
fi

log "install locked workspace dependencies"
(cd "$WORK" && pnpm install --frozen-lockfile)

log "package mac-x64 (unsigned)"
export DSH_DESKTOP_TARGET_PLATFORM=darwin
export DSH_DESKTOP_TARGET_ARCH=x64
export DSH_TELEMETRY_DISABLED=1
(cd "$WORK" && pnpm --dir apps/desktop run package:mac:x64:unsigned)

SRC="$WORK/apps/desktop/.desktop-build/targets/mac-x64/unsigned-artifacts"
[[ -d "$SRC" ]] || fail "packaging produced no artifact directory at $SRC"
dmgs=()
while IFS= read -r dmg_line; do
  dmgs+=("$dmg_line")
done < <(find "$SRC" -maxdepth 2 -type f -name '*.dmg' | sort)
[[ ${#dmgs[@]} -ge 1 ]] || fail "no .dmg found in $SRC"
dmg="${dmgs[0]}"

log "verify the DMG and the x86_64 application inside"
mount_point="$OUT_ROOT/mnt"
rm -rf "$mount_point"
mkdir -p "$mount_point"
hdiutil attach "$dmg" -nobrowse -readonly -mountpoint "$mount_point" >/dev/null
cleanup_mount() { hdiutil detach "$mount_point" >/dev/null 2>&1 || true; }
trap cleanup_mount EXIT
app="$(find "$mount_point" -maxdepth 2 -type d -name '*.app' | head -n 1)"
[[ -n "$app" ]] || fail "no .app inside the DMG"
app_binary="$(find "$app/Contents/MacOS" -maxdepth 1 -type f | head -n 1)"
[[ -n "$app_binary" ]] || fail "no application binary inside $app"
archs="$(lipo -archs "$app_binary")"
echo "  app binary: $app_binary"
echo "  architectures: $archs"
[[ "$archs" == "x86_64" ]] || fail "expected an x86_64-only application, got: $archs"
plutil -extract CFBundleShortVersionString raw -o - "$app/Contents/Info.plist" || true
codesign --verify --deep --strict "$app" 2>&1 | head -n 5 || true
cleanup_mount
trap - EXIT

log "collect artifacts and checksums"
for dmg_file in "${dmgs[@]}"; do
  cp "$dmg_file" "$ARTIFACTS/"
done
find "$SRC" -maxdepth 2 -type f -name '*.zip' -exec cp {} "$ARTIFACTS/" \;
(cd "$ARTIFACTS" && shasum -a 256 ./* > SHA256SUMS)

log "write build-info.json"
node - "$ARTIFACTS/build-info.json" <<'NODE'
const { writeFileSync } = require('node:fs')
const { createHash } = require('node:crypto')
const { readdirSync, readFileSync } = require('node:fs')
const path = require('node:path')
const [target] = process.argv.slice(2)
const dir = path.dirname(target)
const artifacts = readdirSync(dir)
  .filter((name) => name !== 'SHA256SUMS' && name !== 'build-info.json')
  .map((name) => ({
    name,
    bytes: readFileSync(path.join(dir, name)).length,
    sha256: createHash('sha256').update(readFileSync(path.join(dir, name))).digest('hex'),
  }))
writeFileSync(
  target,
  JSON.stringify(
    {
      product: 'DeepSeek Harness Desktop',
      platform: 'darwin',
      arch: 'x64',
      upstreamTag: process.env.UPSTREAM_TAG,
      upstreamCommit: process.env.UPSTREAM_COMMIT,
      signed: false,
      notarized: false,
      note: 'Unsigned build: open with right-click → Open or allow it in System Settings → Privacy & Security.',
      builtAt: new Date().toISOString(),
      runner: { platform: process.platform, arch: process.arch, node: process.versions.node },
      artifacts,
    },
    null,
    2,
  ) + '\n',
)
NODE

log "done: $(ls -1 "$ARTIFACTS" | tr '\n' ' ')"
