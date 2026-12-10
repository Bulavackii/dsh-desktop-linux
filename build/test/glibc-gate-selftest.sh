#!/usr/bin/env bash
# Self-test of build/test/glibc-gate.sh: a binary built for this host must fail a lower budget and
# pass a budget above the host's glibc. Fast, no packages or network.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
mkdir -p "$WORK/bin"
TRUE_BIN="$(type -P true || echo /bin/true)"
cp "$TRUE_BIN" "$WORK/bin/core"
cp "$TRUE_BIN" "$WORK/bin/speech-engine"

if bash "$ROOT/build/test/glibc-gate.sh" --dir "$WORK" --max-glibc 2.0 >"$WORK/low.log" 2>&1; then
  echo 'FAIL  gate accepted a budget below the binary requirement' >&2
  exit 1
fi
grep -q 'glibc budget exceeded' "$WORK/low.log" || { cat "$WORK/low.log" >&2; echo 'FAIL  wrong low-budget message' >&2; exit 1; }
echo 'PASS  gate rejects a budget below the binary requirement'

if ! bash "$ROOT/build/test/glibc-gate.sh" --dir "$WORK" --max-glibc 99.0 --speech-max-glibc 99.0 >"$WORK/high.log" 2>&1; then
  cat "$WORK/high.log" >&2
  echo 'FAIL  gate rejected a generous budget' >&2
  exit 1
fi
grep -q 'glibc budget respected' "$WORK/high.log" || { cat "$WORK/high.log" >&2; echo 'FAIL  wrong high-budget message' >&2; exit 1; }
echo 'PASS  gate accepts a generous budget'

# A directory with only the speech engine: a strict core budget must not reject it.
mkdir -p "$WORK/speech-only"
cp "$TRUE_BIN" "$WORK/speech-only/libspeech-engine.so"
if ! bash "$ROOT/build/test/glibc-gate.sh" --dir "$WORK/speech-only" --max-glibc 2.0 --speech-max-glibc 99.0 >"$WORK/speech.log" 2>&1; then
  cat "$WORK/speech.log" >&2
  echo 'FAIL  speech budget did not exempt the speech engine' >&2
  exit 1
fi
grep -q 'glibc budget respected' "$WORK/speech.log" || { cat "$WORK/speech.log" >&2; echo 'FAIL  speech exemption broken' >&2; exit 1; }
echo 'PASS  speech budget exempts only speech binaries'
