#!/usr/bin/env bash
# Rebuild the vendored CodeMirror bundle used by the Linux code editor window.
# Usage: bash editor-src/build.sh   (run from the repository root)
set -euo pipefail
cd "$(dirname "$0")"
npx esbuild entry.js \
  --bundle --format=iife --global-name=DshEditorKit --minify --target=chrome120 \
  --outfile=../overlay/files/apps/desktop/resources/editor/editor.bundle.js
ls -la ../overlay/files/apps/desktop/resources/editor/editor.bundle.js
