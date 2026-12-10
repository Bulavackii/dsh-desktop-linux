#!/bin/sh
# Remove dsh-desktop-kit from a DeepSeek Harness profile (Linux, macOS, Windows via Git Bash/WSL).
#
#   ./uninstall.sh                 disable the bundle and remove the package
#   ./uninstall.sh --remove-skills also delete the bundled skill folders
#   ./uninstall.sh --plan          show what would change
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
  exec "$node_bin" "$here/tools/uninstall.mjs" "$@"
fi

printf '%s\n' "Node.js 20+ не найден." >&2
exit 1
