#!/usr/bin/env bash
# Apply this project's overlay onto the prepared upstream tree inside the build volume.
# Idempotent: safe to re-run after editing overlay files.
set -euo pipefail

REPO="${DSH_BUILD_REPO:-/repo}"
PORT="${DSH_PORT_DIR:-/build/port}"
UPSTREAM="$PORT/upstream"
export PATH=/opt/node/bin:$PATH

[[ -d "$UPSTREAM/apps/desktop" ]] || { echo 'upstream tree is not prepared' >&2; exit 1; }

echo '==> copy overlay files'
cp -a "$REPO/overlay/files/." "$UPSTREAM/"

UPSTREAM_VERSION="$(node -p "require('$UPSTREAM/apps/desktop/package.json').version")"
RELEASE="${DSH_LINUX_RELEASE:-${UPSTREAM_VERSION}-linux.1}"
sed -i "s/__LINUX_RELEASE__/$RELEASE/g" "$UPSTREAM/apps/desktop/src/linux-update-key.ts"
echo "==> release stamp $RELEASE"

echo '==> apply overlay patches'
for patch in "$REPO"/overlay/patches/*.patch; do
  name="$(basename "$patch")"
  if git -C "$UPSTREAM" apply --reverse --check "$patch" 2>/dev/null; then
    echo "    already applied: $name"
  else
    git -C "$UPSTREAM" apply "$patch"
    echo "    applied: $name"
  fi
done

if [[ -n "${DSH_PYPI_MIRROR:-}" ]]; then
  echo "==> rewrite Python wheel host to $DSH_PYPI_MIRROR"
  sed -i "s|https://files.pythonhosted.org/|${DSH_PYPI_MIRROR%/}/|g" "$UPSTREAM/scripts/primary-runtime/lock.json"
fi

echo '==> typecheck desktop host'
cd "$UPSTREAM/apps/desktop"
pnpm exec tsc-compat -b
echo 'overlay prepared'
