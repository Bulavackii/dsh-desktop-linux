#!/usr/bin/env bash
# Install, run and remove the pacman package inside a real Arch Linux environment.
#
# The script is meant to run inside an Arch container/VM that already has the runtime dependencies
# and Xvfb installed (see build/test/arch-acceptance-docker.sh for the disposable setup). It covers
# the parts that structural checks cannot: pacman resolves and installs the package, the scriptlets
# run, the bundled runtime and the GUI start, an older release upgrades in place, and removal leaves
# no files behind.
#
#   bash build/test/arch-acceptance.sh --package /pkgs/dsh.pkg.tar.zst [--old /pkgs/older.pkg.tar.zst]
set -euo pipefail

PKG=""
OLD=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --package) PKG="${2:?--package needs a path}"; shift 2 ;;
    --old) OLD="${2:?--old needs a path}"; shift 2 ;;
    -h|--help) sed -n '2,11p' "$0"; exit 0 ;;
    *) echo "unknown argument: $1" >&2; exit 2 ;;
  esac
done

pass() { printf 'PASS  %s\n' "$*"; }
fail() { printf 'FAIL  %s\n' "$*" >&2; exit 1; }
warn() { printf 'WARN  %s\n' "$*" >&2; }

[[ -n "$PKG" ]] || fail '--package is required'
[[ -f "$PKG" ]] || fail "package not found: $PKG"
command -v pacman >/dev/null 2>&1 || fail 'this acceptance test must run on Arch Linux (pacman is missing)'

APP_PREFIX='/opt/DeepSeek Harness'
APP_BIN="$APP_PREFIX/deepseek-harness"
DESKTOP_FILE='/usr/share/applications/deepseek-harness.desktop'
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
export HOME="$WORK/home"
export DSH_HOME="$WORK/dsh-home"
export XDG_CONFIG_HOME="$WORK/config"
export XDG_DATA_HOME="$WORK/data"
mkdir -p "$HOME" "$DSH_HOME" "$XDG_CONFIG_HOME" "$XDG_DATA_HOME"

# The package must install from a clean state: the acceptance runner guarantees that, and this guard
# makes a leftover installation loud instead of silently testing an upgrade.
if pacman -Q deepseek-harness >/dev/null 2>&1; then
  fail 'deepseek-harness is already installed: run this test in a clean container'
fi

if [[ -n "$OLD" ]]; then
  [[ -f "$OLD" ]] || fail "old package not found: $OLD"
  pacman -U --noconfirm --noprogressbar "$OLD" > "$WORK/install-old.log" 2>&1 || { tail -n 40 "$WORK/install-old.log" >&2; fail 'the older package failed to install'; }
  OLD_VERSION="$(pacman -Q deepseek-harness | awk '{print $2}')"
  [[ -n "$OLD_VERSION" ]] || fail 'pacman does not report the older package'
  pass "baseline release installs: $OLD_VERSION"
fi

if ! pacman -U --noconfirm --noprogressbar "$PKG" > "$WORK/install.log" 2>&1; then
  tail -n 60 "$WORK/install.log" >&2
  fail 'pacman -U failed'
fi
NEW_VERSION="$(pacman -Q deepseek-harness | awk '{print $2}')"
[[ -n "$NEW_VERSION" ]] || fail 'pacman does not report the installed package'
pass "package installs: deepseek-harness $NEW_VERSION"

if [[ -n "$OLD" ]]; then
  [[ "$NEW_VERSION" != "$OLD_VERSION" ]] || fail "upgrade did not change the version ($NEW_VERSION)"
  pass "in-place upgrade works: $OLD_VERSION -> $NEW_VERSION"
fi

# Metadata: name, version, declared dependencies and the conflict with the AUR build.
pacman -Qi deepseek-harness > "$WORK/qi.txt"
grep -q '^Name *: deepseek-harness$' "$WORK/qi.txt" || fail 'pacman -Qi reports a different package name'
grep -q '^Depends On *:.*gtk3' "$WORK/qi.txt" || fail 'pacman -Qi does not list the gtk3 dependency'
grep -q '^Conflicts With *:.*deepseek-harness-desktop' "$WORK/qi.txt" || fail 'pacman -Qi does not list the AUR conflict'
pass "pacman metadata is valid (version $NEW_VERSION, dependencies and conflict declared)"

[[ -x "$APP_BIN" ]] || fail "application binary is missing: $APP_BIN"
[[ -e "$APP_PREFIX/resources/runtime/primary-runtime" ]] || fail 'bundled primary runtime is missing'
[[ -f "$DESKTOP_FILE" ]] || fail "desktop entry is missing: $DESKTOP_FILE"
[[ "$(readlink -f /usr/bin/deepseek-harness)" == "$APP_BIN" ]] || fail '/usr/bin/deepseek-harness does not resolve to the application binary'
pass 'binary, bundled runtime, desktop entry and /usr/bin symlink are in place'

SANDBOX_MODE="$(stat -c '%a' "$APP_PREFIX/chrome-sandbox")"
case "$SANDBOX_MODE" in
  755|4755) pass "chrome-sandbox mode is $SANDBOX_MODE (scriptlet chose it for this kernel)" ;;
  *) fail "unexpected chrome-sandbox mode: $SANDBOX_MODE" ;;
esac

if command -v desktop-file-validate >/dev/null 2>&1; then
  desktop-file-validate "$DESKTOP_FILE" || fail 'the desktop entry does not validate'
  pass 'desktop entry validates'
else
  warn 'desktop-file-validate is not installed; skipping the desktop entry check'
fi

CLI="$APP_PREFIX/resources/runtime/cli/bin/dsh"
[[ -x "$CLI" ]] || fail "bundled CLI is missing: $CLI"
CLI_VERSION="$("$CLI" --version 2>&1 | tail -n 1)"
[[ -n "$CLI_VERSION" ]] || fail 'the bundled CLI printed no version'
grep -q '^[0-9]' <<<"$CLI_VERSION" || fail "the bundled CLI version looks wrong: $CLI_VERSION"
pass "bundled CLI runs: $CLI_VERSION"

# GUI smoke test under Xvfb: the window must actually map, not just the process stay alive.
command -v xvfb-run >/dev/null 2>&1 || fail 'xvfb-run is missing'
command -v xdotool >/dev/null 2>&1 || fail 'xdotool is missing'
command -v xwininfo >/dev/null 2>&1 || fail 'xwininfo is missing'
GUI_LOG="$WORK/gui.log"
if ! xvfb-run -a -s '-screen 0 1280x800x24' bash -s -- "$APP_BIN" "$GUI_LOG" "$WORK" <<'RUN' >/dev/null 2>&1
set -u
BIN="$1"; LOG="$2"; TMP="$3"
"$BIN" --no-sandbox --disable-gpu >"$LOG" 2>&1 &
PID=$!
FOUND=0
for _ in $(seq 1 30); do
  if xdotool search --name 'DeepSeek' >/dev/null 2>&1 || xdotool search --class 'deepseek' >/dev/null 2>&1; then
    FOUND=1; break
  fi
  kill -0 "$PID" 2>/dev/null || break
  sleep 1
done
if [ "$FOUND" = 1 ]; then
  timeout 10 xwininfo -root -tree >"$TMP/windows.txt" 2>&1 || true
fi
kill "$PID" 2>/dev/null || true
for _ in $(seq 1 10); do
  kill -0 "$PID" 2>/dev/null || break
  sleep 1
done
kill -9 "$PID" 2>/dev/null || true
wait "$PID" 2>/dev/null || true
[ "$FOUND" = 1 ]
RUN
then
  tail -n 40 "$GUI_LOG" >&2 || true
  grep -i 'deepseek' "$WORK/windows.txt" >&2 || true
  fail 'the application window did not appear under Xvfb'
fi
grep -qs 'DeepSeek' "$WORK/windows.txt" || fail 'the mapped window is not the DeepSeek Harness window'
pass 'GUI starts under Xvfb and maps its window'

if pacman -R --noconfirm deepseek-harness > "$WORK/remove.log" 2>&1; then
  [[ ! -e "$APP_PREFIX" ]] || fail "removal left files behind: $APP_PREFIX"
  [[ ! -e /usr/bin/deepseek-harness ]] || fail 'removal left /usr/bin/deepseek-harness behind'
  [[ ! -e "$DESKTOP_FILE" ]] || fail 'removal left the desktop entry behind'
  pacman -Q deepseek-harness >/dev/null 2>&1 && fail 'pacman still reports the package after removal'
  pass 'removal is clean'
else
  tail -n 40 "$WORK/remove.log" >&2
  fail 'pacman -R failed'
fi

printf '\nAll Arch acceptance checks passed.\n'
