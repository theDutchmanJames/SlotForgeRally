#!/usr/bin/env bash
# Makes a Linux package inside a container without network. docs/BUILDING-FROM-SOURCE.md, "Linux packages in Docker", has the whole command.
#   bash /pack.sh AppImage AppImage      or, through deb.sh:      bash /pack.sh deb deb
# Mounted by docker run: /src (this repository, after npm run build), /work/node_modules, /electron (a folder with the ZIP of Electron for Linux),
# /tools (the AppImage tools, unpacked) and /out (where the package goes).
set -eo pipefail
cd /work
cp -r /src/app /src/build /src/package.json /src/LICENSE .
# (a folder of Windows comes in with every permission set)
find app build -type d -exec chmod 755 {} +
find app build -type f -exec chmod 644 {} +
export APPIMAGE_TOOLS_PATH=/tools ELECTRON_BUILDER_CACHE=/tmp/cache
node node_modules/electron-builder/cli.js --linux "$1" --x64 --publish never -c.electronDist=/electron -c.directories.output=/tmp/dist 2>&1 | tail -25
ls -la /tmp/dist
cp /tmp/dist/*."$2" /out/
