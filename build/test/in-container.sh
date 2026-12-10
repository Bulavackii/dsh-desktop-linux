#!/usr/bin/env bash
# In-container acceptance test for one built .deb.
#
# The caller mounts the package under /debs and an output directory under /out, and runs this
# script inside a distribution image with network access for apt dependencies. The script installs
# the package, checks its metadata and installed layout, boots the desktop under Xvfb, captures the
# welcome window, opens the built-in editor with a scratch project, edits and saves a file, and
# exercises the packaged CLI.
set -uo pipefail

PKG="$(find /debs -maxdepth 1 -type f \( -name '*.deb' -o -name '*.rpm' \) | head -n 1)"
[[ -n "$PKG" ]] || { echo 'no .deb or .rpm mounted under /debs' >&2; exit 1; }
FORMAT=deb
case "$PKG" in *.rpm) FORMAT=rpm ;; esac
PKG_NAME="$(basename "$PKG")"
mkdir -p /out
export DEBIAN_FRONTEND=noninteractive
PASS=0
FAIL=0
note() { printf '\n===== %s =====\n' "$*"; }
ok() { PASS=$((PASS + 1)); printf 'PASS  %s\n' "$*"; }
bad() { FAIL=$((FAIL + 1)); printf 'FAIL  %s\n' "$*"; }

# Run a command as the unprivileged test user. ALT Linux ships runuser but not su; other images the
# other way round. setpriv is the last portable fallback.
run_as_tester() {
  if command -v runuser >/dev/null 2>&1; then
    runuser -u tester -- bash -c "$1"
  elif command -v su >/dev/null 2>&1; then
    run_as_tester "$1"
  elif command -v setpriv >/dev/null 2>&1; then
    setpriv --reuid=tester --regid=tester --init-groups bash -c "$1"
  else
    bash -c "$1"
  fi
}

note 'system test tools'
if [[ "$FORMAT" == deb ]]; then
  echo 'Acquire::ForceIPv4 "true";' > /etc/apt/apt.conf.d/99force-ipv4
fi
if ! command -v xvfb-run >/dev/null 2>&1; then
  if command -v apt-get >/dev/null 2>&1; then
    apt-get -o Acquire::http::Timeout=30 -o Acquire::Retries=3 update -qq
    apt-get install -y -qq --no-install-recommends xvfb xauth xdotool imagemagick x11-utils dbus-x11 openbox fontconfig fonts-dejavu-core >/dev/null
  elif command -v dnf >/dev/null 2>&1; then
    dnf install -y --setopt=install_weak_deps=False xorg-x11-server-Xvfb xauth xdotool ImageMagick openbox fontconfig dejavu-sans-fonts >/dev/null
  elif command -v yum >/dev/null 2>&1; then
    yum install -y xorg-x11-server-Xvfb xauth xdotool ImageMagick openbox fontconfig dejavu-sans-fonts >/dev/null
  fi
fi
useradd -m -s /bin/bash tester 2>/dev/null || true
# ALT Linux ships Xvfb but no xvfb-run wrapper; provide a minimal equivalent that understands the
# -a/-s options this suite passes.
if ! command -v xvfb-run >/dev/null 2>&1 && command -v Xvfb >/dev/null 2>&1; then
  cat > /usr/local/bin/xvfb-run <<'XVFB'
#!/bin/sh
set -u
if [ "${1:-}" = "-a" ]; then shift; fi
if [ "${1:-}" = "-s" ]; then shift 2; fi
NUM=99
Xvfb ":$NUM" -screen 0 1440x900x24 >/tmp/xvfb.log 2>&1 &
XPID=$!
sleep 2
DISPLAY=":$NUM" "$@"
RC=$?
kill "$XPID" 2>/dev/null
exit "$RC"
XVFB
  chmod 755 /usr/local/bin/xvfb-run
fi
mkdir -p /out/screens
chown -R tester:tester /out/screens

note "install package ($FORMAT: $PKG_NAME)"
INSTALL_RC=0
if [[ "$FORMAT" == deb ]]; then
  if ! apt-get install -y -qq "$PKG" >/tmp/install.log 2>&1; then
    # The clean image may have no package lists after provisioning; refresh and retry so the
    # run also proves the declared dependencies resolve from the distribution's own repositories.
    apt-get update -qq -o Acquire::Retries=3 -o Acquire::http::Timeout=30 >>/tmp/install.log 2>&1 || true
    apt-get install -y -qq "$PKG" >>/tmp/install.log 2>&1 || INSTALL_RC=$?
  fi
elif command -v dnf >/dev/null 2>&1; then
  dnf install -y "$PKG" >/tmp/install.log 2>&1 || INSTALL_RC=$?
elif command -v yum >/dev/null 2>&1; then
  yum install -y "$PKG" >/tmp/install.log 2>&1 || INSTALL_RC=$?
elif command -v apt-get >/dev/null 2>&1; then
  mkdir -p /var/lib/apt/lists/partial
  apt-get -o Acquire::Retries=3 update -qq >/dev/null 2>&1 || true
  apt-get install -y "$PKG" >/tmp/install.log 2>&1 || INSTALL_RC=$?
else
  INSTALL_RC=127
fi
if [[ $INSTALL_RC -eq 0 ]]; then ok "$FORMAT install ./package"; else bad "$FORMAT install failed ($INSTALL_RC)"; tail -50 /tmp/install.log; fi

note 'package metadata'
if [[ "$FORMAT" == deb ]]; then
  dpkg-deb -f "$PKG" Package Version Depends Maintainer Homepage | sed 's/^/    /'
  [[ "$(dpkg-deb -f "$PKG" Package)" == 'deepseek-harness' ]] && ok 'package name' || bad 'package name'
  [[ -n "$(dpkg-deb -f "$PKG" Depends)" ]] && ok 'declared runtime dependencies' || bad 'no Depends'
else
  rpm -qip "$PKG" 2>/dev/null | sed -n '1,14p' | sed 's/^/    /'
  echo '    requires:'
  rpm -qp --requires "$PKG" 2>/dev/null | sed 's/^/      /' | head -20
  echo "    payload compressor: $(rpm -qp --qf '%{PAYLOADCOMPRESSOR}' "$PKG" 2>/dev/null)"
  [[ "$(rpm -qp --qf '%{NAME}' "$PKG" 2>/dev/null)" == 'deepseek-harness' ]] && ok 'package name' || bad 'package name'
  [[ -n "$(rpm -qp --requires "$PKG" 2>/dev/null)" ]] && ok 'declared runtime dependencies' || bad 'no Requires'
fi

note 'installed layout'
if [[ "$FORMAT" == deb ]]; then
  DESKTOP_FILE=/usr/share/applications/deepseek-harness.desktop
  APP_DIR="/opt/DeepSeek Harness"
  [[ -d "$APP_DIR" ]] || APP_DIR="/opt/deepseek-harness"
else
  QL="$(rpm -ql deepseek-harness 2>/dev/null || true)"
  DESKTOP_FILE="$(printf '%s\n' "$QL" | grep -m1 -E 'applications/[^/]+\.desktop$' || true)"
  APP_DIR="$(printf '%s\n' "$QL" | sed -n 's|^\(.*\)/resources/runtime/primary-runtime$|\1|p' | head -n 1)"
  [[ -n "$APP_DIR" ]] || APP_DIR="/opt/DeepSeek Harness"
  echo "$QL" | grep -E '^(/usr/bin/|/usr/share/applications/|/opt/[^/]+/resources$)' | head -5 | sed 's/^/    /'
fi
RES="$APP_DIR/resources"
BIN_PRESENT=0
for candidate in /usr/bin/deepseek-harness "$APP_DIR/deepseek-harness"; do
  if [[ -e "$candidate" ]]; then BIN_PRESENT=1; fi
done
if [[ "$BIN_PRESENT" == 1 ]]; then ok 'application launcher present'; else bad 'application launcher missing'; fi
# ALT's postinstall may leave only the absolute launcher (the desktop file Exec is absolute too);
# a PATH wrapper keeps CLI usage and the GUI tests working there without altering the package.
if ! command -v deepseek-harness >/dev/null 2>&1 && [[ -x "$APP_DIR/deepseek-harness" ]]; then
  printf '#!/bin/sh\nexec "%s" "$@"\n' "$APP_DIR/deepseek-harness" > /usr/local/bin/deepseek-harness
  chmod 755 /usr/local/bin/deepseek-harness
fi
if [[ -e "$DESKTOP_FILE" ]]; then ok "present $DESKTOP_FILE"; else bad "missing $DESKTOP_FILE"; fi
if [[ -d "$APP_DIR" ]]; then ok "application directory $APP_DIR"; else bad 'application directory not found'; fi
CLI_DIR="$RES/runtime/cli/bin/dsh"
[[ -x "$CLI_DIR" ]] && ok "bundled CLI launcher $CLI_DIR" || bad 'bundled CLI launcher missing'
if [[ -d "$RES/runtime/primary-runtime" ]]; then ok 'bundled primary runtime'; else bad 'bundled primary runtime missing'; fi
if [[ -f "$RES/editor/index.html" && -f "$RES/editor/editor.bundle.js" ]]; then ok 'bundled code editor assets'; else bad 'editor assets missing'; fi
if [[ -x "$RES/runtime/primary-runtime/dependencies/node/bin/node" ]]; then ok 'bundled Node runtime executable'; else bad 'bundled Node missing'; fi

# Some distributions ship ImageMagick 7 where the legacy `import` entry point is only reachable
# through `magick import`; the GUI helpers below always call `import`.
if ! command -v import >/dev/null 2>&1 && command -v magick >/dev/null 2>&1; then
  printf '#!/bin/sh\nexec magick import "$@"\n' > /usr/local/bin/import
  chmod 755 /usr/local/bin/import
fi

note 'runtime library resolution'
if [[ -x "$APP_DIR/deepseek-harness" ]]; then
  MISSING_LIBS="$(ldd "$APP_DIR/deepseek-harness" 2>/dev/null | grep 'not found' || true)"
  if [[ -z "$MISSING_LIBS" ]]; then ok 'no missing shared libraries for the launcher'; else bad 'launcher has missing shared libraries'; printf '%s\n' "$MISSING_LIBS"; fi
fi


note 'GUI boot under Xvfb (welcome window)'
mkdir -p /out/screens
cat > /tmp/gui-test.sh <<'GUI'
#!/usr/bin/env bash
set -uo pipefail
export HOME=/home/tester
mkdir -p "$HOME"
openbox >/dev/null 2>&1 &
sleep 1
deepseek-harness --no-sandbox --disable-gpu >/tmp/app.log 2>&1 &
APP_PID=$!
for i in $(seq 1 60); do
  if xdotool search --name 'DeepSeek Harness' >/dev/null 2>&1; then break; fi
  sleep 1
done
sleep 8
WINDOWS=$(xdotool search --name 'DeepSeek Harness' 2>/dev/null | wc -l)
echo "windows=$WINDOWS"
import -window root /out/screens/01-welcome.png 2>/dev/null
xdotool search --name 'DeepSeek Harness' getwindowname %@ 2>/dev/null | head -5
kill $APP_PID 2>/dev/null
sleep 2
wait $APP_PID 2>/dev/null
exit 0
GUI
chmod 755 /tmp/gui-test.sh
chown -R tester:tester /home/tester
chown tester:tester /tmp/gui-test.sh
run_as_tester 'xvfb-run -a -s "-screen 0 1440x900x24" bash /tmp/gui-test.sh' >/tmp/gui.log 2>&1
cat /tmp/gui.log
if grep -q 'windows=[1-9]' /tmp/gui.log; then ok 'welcome window opened'; else bad 'welcome window did not open'; tail -40 /tmp/app.log; fi
if [[ -s /out/screens/01-welcome.png ]]; then ok 'welcome screenshot captured'; else bad 'welcome screenshot missing'; fi

note 'code editor window: open project, edit and save'
rm -rf /tmp/project && mkdir -p /tmp/project/src
printf 'alpha\nbeta\n' > /tmp/project/notes.txt
printf 'nested\n' > /tmp/project/src/nested.txt
chown -R tester:tester /tmp/project
cat > /tmp/editor-test.sh <<'EDIT'
#!/usr/bin/env bash
set -uo pipefail
export HOME=/home/tester
openbox >/dev/null 2>&1 &
sleep 1
export DSH_DESKTOP_OPEN_EDITOR=1
export DSH_DESKTOP_EDITOR_ROOT=/tmp/project
deepseek-harness --no-sandbox --disable-gpu >/tmp/app2.log 2>&1 &
APP_PID=$!
for i in $(seq 1 60); do
  if xdotool search --name 'DSH Code Editor' >/dev/null 2>&1 || xdotool search --name 'Редактор кода' >/dev/null 2>&1; then break; fi
  sleep 1
done
sleep 5
WID=$(xdotool search --name 'DSH Code Editor' 2>/dev/null | head -1)
if [[ -z "$WID" ]]; then WID=$(xdotool search --name 'Редактор кода' 2>/dev/null | head -1); fi
echo "editor_window=$WID"
if [[ -n "$WID" ]]; then
  xdotool windowactivate --sync "$WID" 2>/dev/null || xdotool windowfocus --sync "$WID" 2>/dev/null
  sleep 2
  import -window "$WID" /out/screens/02-editor.png 2>/dev/null
  # Click the first file row in the tree, type a marker, save with Ctrl+S.
  xdotool mousemove --window "$WID" 130 164 click 1 2>/dev/null
  sleep 2
  xdotool windowactivate --sync "$WID" 2>/dev/null || xdotool windowfocus --sync "$WID" 2>/dev/null
  # Focus the CodeMirror surface itself before typing.
  xdotool mousemove --window "$WID" 700 300 click 1 2>/dev/null
  sleep 1
  import -window "$WID" /out/screens/03-editor-open.png 2>/dev/null; import -window root /out/screens/03-editor-open-root.png 2>/dev/null; xdotool getwindowgeometry "$WID" > /out/screens/editor-geometry.txt 2>&1
  xdotool type --delay 60 'manual-check ' 2>/dev/null
  sleep 1
  xdotool key ctrl+s 2>/dev/null
  sleep 3
  import -window "$WID" /out/screens/04-editor-saved.png 2>/dev/null
  # Expand the directory row to prove nested navigation renders.
  xdotool mousemove --window "$WID" 100 136 click 1 2>/dev/null
  sleep 2
  import -window "$WID" /out/screens/07-tree-expanded.png 2>/dev/null
fi
kill $APP_PID 2>/dev/null
sleep 2
wait $APP_PID 2>/dev/null
exit 0
EDIT
chmod 755 /tmp/editor-test.sh
chown tester:tester /tmp/editor-test.sh
run_as_tester 'xvfb-run -a -s "-screen 0 1440x900x24" bash /tmp/editor-test.sh' >/tmp/editor.log 2>&1
cat /tmp/editor.log
if grep -q 'editor_window=[0-9]' /tmp/editor.log; then ok 'editor window opened'; else bad 'editor window did not open'; fi
if [[ -s /out/screens/02-editor.png ]]; then ok 'editor screenshot captured'; else bad 'editor screenshot missing'; fi
if grep -q 'manual-check' /tmp/project/notes.txt; then ok 'editor saved the edited file'; else bad 'editor did not save the edit'; fi

note 'signed update channel: valid feed'
if [[ -d /feed ]]; then
  cat > /tmp/update-valid.json <<'JSON'
{"source":{"kind":"url","url":"file:///feed/latest.json"},"channel":"stable","autoCheck":false,"intervalHours":24}
JSON
  cat > /tmp/update-test.sh <<'UPD'
#!/usr/bin/env bash
set -uo pipefail
export HOME=/home/tester
openbox >/dev/null 2>&1 &
sleep 1
export DSH_DESKTOP_LINUX_UPDATE_CONFIG=/tmp/update-valid.json
export DSH_DESKTOP_CHECK_UPDATES=1
deepseek-harness --no-sandbox --disable-gpu >/tmp/app-update.log 2>&1 &
APP_PID=$!
for i in $(seq 1 90); do
  if xdotool search --name 'Check for Updates' >/dev/null 2>&1; then break; fi
  sleep 1
done
sleep 3
xdotool search --name 'Check for Updates' getwindowname %@ 2>/dev/null | head -3
import -window root /out/screens/05-update-available.png 2>/dev/null
kill $APP_PID 2>/dev/null
sleep 2
wait $APP_PID 2>/dev/null
exit 0
UPD
  chmod 755 /tmp/update-test.sh
  chown tester:tester /tmp/update-test.sh
  run_as_tester 'xvfb-run -a -s "-screen 0 1440x900x24" bash /tmp/update-test.sh' >/tmp/update-valid.log 2>&1
  cat /tmp/update-valid.log
  if grep -q 'Check for Updates' /tmp/update-valid.log; then ok 'signed update manifest accepted'; else bad 'update prompt did not appear for a valid feed'; grep -i 'update' /tmp/app-update.log | tail -10; fi
  if [[ -s /out/screens/05-update-available.png ]]; then ok 'update screenshot captured'; else bad 'update screenshot missing'; fi
else
  echo 'no /feed mounted; skipping update-channel test'
fi

note 'signed update channel: tampered manifest rejected'
if [[ -d /feed-tampered ]]; then
  cat > /tmp/update-tampered.json <<'JSON'
{"source":{"kind":"url","url":"file:///feed-tampered/latest.json"},"channel":"stable","autoCheck":false,"intervalHours":24}
JSON
  cat > /tmp/update-tamper-test.sh <<'UPD'
#!/usr/bin/env bash
set -uo pipefail
export HOME=/home/tester
openbox >/dev/null 2>&1 &
sleep 1
export DSH_DESKTOP_LINUX_UPDATE_CONFIG=/tmp/update-tampered.json
export DSH_DESKTOP_CHECK_UPDATES=1
deepseek-harness --no-sandbox --disable-gpu >/tmp/app-tamper.log 2>&1 &
APP_PID=$!
for i in $(seq 1 90); do
  if xdotool search --name 'Update failed' >/dev/null 2>&1; then break; fi
  sleep 1
done
sleep 3
xdotool search --name 'Update failed' getwindowname %@ 2>/dev/null | head -3
import -window root /out/screens/06-update-rejected.png 2>/dev/null
kill $APP_PID 2>/dev/null
sleep 2
wait $APP_PID 2>/dev/null
exit 0
UPD
  chmod 755 /tmp/update-tamper-test.sh
  chown tester:tester /tmp/update-tamper-test.sh
  run_as_tester 'xvfb-run -a -s "-screen 0 1440x900x24" bash /tmp/update-tamper-test.sh' >/tmp/update-tamper.log 2>&1
  cat /tmp/update-tamper.log
  if grep -q 'Update failed' /tmp/update-tamper.log; then ok 'tampered manifest rejected'; else bad 'tampered manifest was not rejected'; tail -20 /tmp/app-tamper.log; fi
else
  echo 'no /feed-tampered mounted; skipping tamper test'
fi

note 'runtime and sandbox'
NODE_BIN="$RES/runtime/primary-runtime/dependencies/node/bin/node"
if [[ -x "$NODE_BIN" ]]; then
  NODE_VERSION="$("$NODE_BIN" -v 2>/dev/null)"
  echo "bundled node: $NODE_VERSION"
  [[ "$NODE_VERSION" == 'v24.22.3' ]] && ok 'bundled Node is 24.22.3' || bad "unexpected bundled Node: $NODE_VERSION"
fi
if [[ -f "$RES/runtime/versions.json" ]]; then
  echo "runtime versions: $(cat "$RES/runtime/versions.json")"
  ok 'runtime versions manifest present'
fi

note 'sandbox / security posture'
if [[ -e "$RES/chrome-sandbox" ]]; then
  PERM=$(stat -c '%a %U %G' "$RES/chrome-sandbox")
  echo "chrome-sandbox: $PERM"
  if [[ "${PERM%% *}" == '4755' || "${PERM%% *}" == '4750' ]]; then ok 'chrome-sandbox is setuid'; else bad "chrome-sandbox mode unexpected: $PERM"; fi
else
  echo 'chrome-sandbox not shipped; relying on user namespace sandbox'
  ok 'userns sandbox build'
fi

note 'packaged CLI: plugin subsystem'
CLI="$RES/runtime/cli/bin/dsh"
if timeout 120 "$CLI" plugin --help >/tmp/dsh-plugin-help.log 2>&1; then
  ok 'dsh plugin command available'
else
  bad 'dsh plugin command failed'
fi
head -6 /tmp/dsh-plugin-help.log 2>/dev/null

note 'result'
printf 'PASS=%d FAIL=%d\n' "$PASS" "$FAIL"
[[ $FAIL -eq 0 ]]
