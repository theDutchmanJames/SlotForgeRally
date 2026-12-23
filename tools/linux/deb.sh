#!/usr/bin/env bash
# Makes the .deb inside a container without network, and lists what is in it. Mounted beside what pack.sh needs: /fpm (with fpm.tar) and /pack.sh.
set -eo pipefail
mkdir -p /opt/fpm
tar -xf /fpm/fpm.tar -C /opt/fpm
CUSTOM_FPM_PATH="$(find /opt/fpm -maxdepth 3 -type f -name fpm | head -n 1)"
chmod 755 "$CUSTOM_FPM_PATH"
export CUSTOM_FPM_PATH
bash /pack.sh deb deb
dpkg-deb -I /tmp/dist/*.deb
dpkg-deb -c /tmp/dist/*.deb | awk '{print $1,$2,$6}' | grep -E 'sandbox|slotforge-rally$|\.desktop|16x16|app.asar'
