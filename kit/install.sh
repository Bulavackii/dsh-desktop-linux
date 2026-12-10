#!/bin/sh
# Install dsh-desktop-kit into a DeepSeek Harness profile (Linux, macOS, Windows via Git Bash/WSL).
#
#   ./install.sh --plan           show the environment and the plan, write nothing
#   ./install.sh                  interactive install
#   ./install.sh --yes            unattended install for scripts and CI
#
# Every flag of tools/install.mjs is passed through. Node.js 20+ is required; the script reuses the
# Node runtime bundled with the DeepSeek Harness desktop client when Node is not on PATH.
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
  exec "$node_bin" "$here/tools/install.mjs" "$@"
fi

printf '%s\n' "Node.js 20+ не найден." >&2
printf '%s\n' "Поставьте Node.js или запустите DeepSeek Harness один раз (у него есть встроенный Node)," >&2
printf '%s\n' "затем повторите: ./install.sh" >&2
exit 1
