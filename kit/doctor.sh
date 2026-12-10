#!/bin/sh
# Report whether dsh-desktop-kit is installed and enabled (Linux, macOS, Windows via Git Bash/WSL).
#
#   ./doctor.sh             human-readable report, exit 1 when a blocking problem exists
#   ./doctor.sh --json      machine-readable environment + plan
#   ./doctor.sh --skip-external   do not probe dsh/processes (tests)
set -eu

here=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)

find_node() {
  if command -v node >/dev/null 2>&1; then
    command -v node
    return 0
  fi
  for candidate in \
    "/opt/DeepSeek Harness/resources/runtime/primary-runtime/dependencies/node/bin/node" \
    "/Applications/DeepSeek Harness.app/Contents/Resources/runtime/primary-runtime/dependencies/node/bin/node" \
    "$HOME/.dsh"/dsh-runtimes/*/dependencies/node/bin/node \
    "/usr/local/bin/node" \
    "/usr/bin/node"; do
    if [ -x "$candidate" ]; then
      printf '%s' "$candidate"
      return 0
    fi
  done
  return 1
}

if node_bin=$(find_node); then
  exec "$node_bin" "$here/tools/doctor.mjs" "$@"
fi

printf '%s\n' "Node.js 20+ не найден; диагностику можно посмотреть в окне DeepSeek Harness командой /kit doctor." >&2
exit 1
