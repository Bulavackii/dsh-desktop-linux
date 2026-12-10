#!/usr/bin/env bash
# Gate the minimum glibc of a built package, so a release cannot silently raise the system
# requirement above the Russian-OS support matrix.
#
# Astra Linux SE 1.7 is Debian 10 based (glibc 2.28), RED OS 7.x is EL7 based (glibc 2.28). Node.js 24
# binaries are built on RHEL 8 and require glibc >= 2.28, which is exactly that floor. The bundled
# speech-recognition engine is the one component allowed to need more (2.32); everything else must
# stay at the floor.
#
#   bash build/test/glibc-gate.sh --package dist/artifacts/*.deb --max-glibc 2.28 --speech-max-glibc 2.32
#   bash build/test/glibc-gate.sh --dir /tmp/unpacked --max-glibc 2.40        # tests, host binaries
#
# Requires: readelf (binutils), file; dpkg-deb for .deb input or rpm2cpio+cpio for .rpm input.
set -euo pipefail

PACKAGE=""
DIR=""
MAX_GLIBC="2.28"
SPEECH_MAX_GLIBC="2.32"
SPEECH_PATTERN="sherpa|onnx|speech|vosk|whisper|stt|recogni"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --package) PACKAGE="$2"; shift 2 ;;
    --dir) DIR="$2"; shift 2 ;;
    --max-glibc) MAX_GLIBC="$2"; shift 2 ;;
    --speech-max-glibc) SPEECH_MAX_GLIBC="$2"; shift 2 ;;
    --speech-pattern) SPEECH_PATTERN="$2"; shift 2 ;;
    *) echo "unknown option: $1" >&2; exit 2 ;;
  esac
done

fail() { printf 'FAIL  %s\n' "$*" >&2; exit 1; }
pass() { printf 'PASS  %s\n' "$*"; }

command -v readelf >/dev/null 2>&1 || fail 'readelf is required (binutils)'

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

unpack_package() {
  local package="$1" target="$2"
  # The rpm branch cd's into the target directory, so the package path must be absolute first:
  # dist/artifacts/... is relative to the repository root, not to the extraction directory.
  package="$(cd "$(dirname "$package")" && pwd)/$(basename "$package")"
  mkdir -p "$target"
  case "$package" in
    *.deb)
      command -v dpkg-deb >/dev/null 2>&1 || fail 'dpkg-deb is required to unpack .deb'
      dpkg-deb -x "$package" "$target" ;;
    *.rpm)
      command -v rpm2cpio >/dev/null 2>&1 || fail 'rpm2cpio is required to unpack .rpm'
      command -v cpio >/dev/null 2>&1 || fail 'cpio is required to unpack .rpm'
      (cd "$target" && rpm2cpio "$package" | cpio -idm --quiet) ;;
    *) fail "unsupported package type: $package" ;;
  esac
}

if [[ -n "$DIR" ]]; then
  ROOT="$DIR"
elif [[ -n "$PACKAGE" ]]; then
  unpack_package "$PACKAGE" "$WORK/unpacked"
  ROOT="$WORK/unpacked"
else
  fail 'pass --package <deb|rpm> or --dir <unpacked-tree>'
fi

[[ -d "$ROOT" ]] || fail "not a directory: $ROOT"

pass "scanning $ROOT (core <= $MAX_GLIBC, speech <= $SPEECH_MAX_GLIBC)"

# Highest GLIBC_x.y symbol version referenced by one ELF file; empty for non-ELF.
max_glibc() {
  # `grep` returns 1 when a binary references no GLIBC symbols (static or non-glibc ELF); under
  # `set -euo pipefail` that must not abort the gate — an empty answer is data, not an error.
  readelf --version-info "$1" 2>/dev/null | grep -o 'GLIBC_[0-9][0-9.]*' | sed 's/^GLIBC_//' | sort -Vu | tail -1 || true
}

version_gt() {
  [[ "$1" != "$2" ]] && [[ "$(printf '%s\n%s\n' "$1" "$2" | sort -V | tail -1)" == "$1" ]]
}

core_failures=0
speech_failures=0
scanned=0
worst_core=""
worst_speech=""

while IFS= read -r -d '' file; do
  if ! file -b "$file" 2>/dev/null | grep -q 'ELF'; then
    continue
  fi
  scanned=$((scanned + 1))
  required="$(max_glibc "$file")"
  [[ -n "$required" ]] || continue
  relative="${file#"$ROOT"}"
  if grep -Eqi "$SPEECH_PATTERN" <<<"$relative"; then
    if version_gt "$required" "$SPEECH_MAX_GLIBC"; then
      printf '  speech over budget: %s needs %s (limit %s)\n' "$relative" "$required" "$SPEECH_MAX_GLIBC" >&2
      speech_failures=$((speech_failures + 1))
    fi
    if [[ -z "$worst_speech" ]] || version_gt "$required" "$worst_speech"; then worst_speech="$required"; fi
  else
    if version_gt "$required" "$MAX_GLIBC"; then
      printf '  core over budget:   %s needs %s (limit %s)\n' "$relative" "$required" "$MAX_GLIBC" >&2
      core_failures=$((core_failures + 1))
    fi
    if [[ -z "$worst_core" ]] || version_gt "$required" "$worst_core"; then worst_core="$required"; fi
  fi
done < <(find "$ROOT" -type f -print0)

if [[ "$scanned" -eq 0 ]]; then
  fail 'no ELF binaries found; the package layout changed or unpacking failed'
fi

echo "scanned $scanned ELF binaries; worst core ${worst_core:-none}, worst speech ${worst_speech:-none}"

if [[ "$core_failures" -gt 0 || "$speech_failures" -gt 0 ]]; then
  fail "glibc budget exceeded ($core_failures core, $speech_failures speech). Raise the support matrix or downgrade the component."
fi
pass 'glibc budget respected'
