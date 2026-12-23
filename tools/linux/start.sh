#!/usr/bin/env bash
# Starts the AppImage once in a container without network, on a made-up screen and with an empty home folder, and takes a picture of it.
# Mounted: /out (with one AppImage), /look.mjs and /shots (where linux-start.png goes). The image needs Xvfb, Node.js 22 and a user "pwuser", as the
# Playwright image has them. It starts with --no-sandbox, because a container does not give Chromium its own sandbox: this says nothing about that sandbox.
set -e
cp /out/*.AppImage /home/pwuser/r.AppImage
chown pwuser /home/pwuser/r.AppImage
chmod 755 /home/pwuser/r.AppImage
su pwuser -c '
  cd ~ && ./r.AppImage --appimage-extract >/dev/null
  cat squashfs-root/*.desktop
  ldd squashfs-root/slotforge-rally | grep "not found"
  export HOME=/tmp/h XDG_CONFIG_HOME=/tmp/h/.config DISPLAY=:9
  mkdir -p /tmp/h/Documents
  Xvfb :9 -screen 0 1600x1000x24 >/dev/null 2>&1 &
  sleep 2
  timeout 60 /home/pwuser/squashfs-root/slotforge-rally --no-sandbox --remote-debugging-port=9333 >/tmp/app.log 2>&1 &
  sleep 25
  node /look.mjs; seen=$?
  pkill slotforge-rally; sleep 2
  head -20 /tmp/app.log
  exit $seen'
