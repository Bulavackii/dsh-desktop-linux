#!/usr/bin/env bash
# Live end-to-end check of the anonymous update channel against the public GitHub Release.
set -uo pipefail
mkdir -p /out
apt-get install -y -qq --no-download /debs/*.deb >/tmp/install.log 2>&1 || apt-get install -y -qq /debs/*.deb >>/tmp/install.log 2>&1
useradd -m -s /bin/bash tester 2>/dev/null || true
chown -R tester:tester /out
cat > /tmp/update.json <<'JSON'
{"source":{"kind":"github","owner":"Bulavackii","repo":"dsh-desktop-linux"},"channel":"stable","autoCheck":false,"intervalHours":24}
JSON
chmod 644 /tmp/update.json
cat > /tmp/live.sh <<'SH'
#!/usr/bin/env bash
set -uo pipefail
export HOME=/home/tester
openbox >/dev/null 2>&1 &
sleep 1
export DSH_DESKTOP_LINUX_UPDATE_CONFIG=/tmp/update.json
export DSH_DESKTOP_CHECK_UPDATES=1
deepseek-harness --no-sandbox --disable-gpu >/tmp/live.log 2>&1 &
APP=$!
for i in $(seq 1 120); do
  if xdotool search --name 'Check for Updates' >/dev/null 2>&1; then break; fi
  sleep 1
done
sleep 3
xdotool search --name 'Check for Updates' getwindowname %@ 2>/dev/null | head -3
import -window root /out/live-update.png 2>/dev/null
kill $APP 2>/dev/null
sleep 2
wait $APP 2>/dev/null
exit 0
SH
chmod 755 /tmp/live.sh
chown tester:tester /tmp/live.sh
su tester -c 'xvfb-run -a -s "-screen 0 1440x900x24" bash /tmp/live.sh' >/tmp/run.log 2>&1
cat /tmp/run.log
echo '--- app log ---'
grep -iE 'update|error|signature|feed' /tmp/live.log | head -10
ls -la /out
