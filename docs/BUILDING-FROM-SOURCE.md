# Build or run SlotForge Rally from source

You need [Node.js](https://nodejs.org/) 22.18 or newer, with npm (24.x was used here), and the source in a normal folder, not inside a ZIP. The first build needs
the internet, for the building blocks.

| | Windows | macOS | Linux |
| --- | --- | --- | --- |
| Make the programs, with all tests | `build-windows.bat` | `build-mac.command` | `build-linux.sh` |
| Make them without the tests | `build-windows-quick.bat` | `build-mac-quick.command` | `build-linux-quick.sh` |
| What you get, in `dist` | `SlotForgeRally-x.y.z-Setup-x64.exe`, `…-Portable-x64.exe` | `…-mac-universal.dmg`, `…-mac-universal.zip` | `…-linux-x86_64.AppImage`, `…-linux-amd64.deb` |

Build on the system the program is for: a Mac program needs a Mac, a Linux program needs Linux or [a container](#linux-packages-in-docker).

## Windows

Double-click `build-windows-quick.bat`. It opens the `dist` folder when it is ready. The portable program runs without installing; the Setup program asks for a
folder and makes a shortcut on the desktop and in the Start menu. The programs are not signed: Windows shows "Windows protected your PC"; choose **More info**,
then **Run anyway**.

If PowerShell refuses `npm.ps1`, type `npm.cmd` instead of `npm`.

## macOS

Double-click `build-mac.command`, or run it in Terminal. It makes one app for Intel and Apple Silicon and asks whether to install it. `--install`, `--no-install`,
`--uninstall` and `--quick` answer that beforehand. Without a certificate the app has a local signature only: on another Mac, open it the first time through System
Settings, Privacy & Security, **Open Anyway**.

If the file came out of a ZIP without its permission to run: `chmod +x build-mac.command build-mac-quick.command`.

## Linux

Run `./build-linux.sh` (the same options as on a Mac). "Install" copies the AppImage to `~/.local/share/slotforge-rally` and makes a menu entry; it needs no password.

- **Serial ports**: your account must be in the group `dialout` (Debian, Ubuntu, Fedora) or `uucp` (Arch): `sudo usermod -aG dialout $USER`, then log out and in.
  Without it the boards and boxes are not in the list of ports, or do not open.
- **AppImage** needs `libfuse2`. Without it, start it with `APPIMAGE_EXTRACT_AND_RUN=1`; the menu entry of the script does that by itself.
- **Sandbox**: some systems (Ubuntu 24.04) do not let a program start its own sandbox. The menu entry of the script then uses `--no-sandbox`; the `.deb` sets it up.

## Linux packages in Docker

The Linux packages can be made on Windows or a Mac with Docker, in a container **without network**: everything it needs is fetched and checked beforehand.

**1. Fetch once**, into a folder of your own (`linux-tools` here). Look at the fingerprint of each file: `sha256sum <file>`, or `Get-FileHash <file>` in PowerShell.

| File | Size in bytes | SHA-256 |
| --- | --- | --- |
| [electron-v45.0.0-linux-x64.zip](https://github.com/electron/electron/releases/download/v45.0.0/electron-v45.0.0-linux-x64.zip) | 123,909,792 | `22f6a10bd3f7fef987ddbb379d3375ce664ad0c98a9a50f80c89f1718a0c3e3a` |
| [appimage-12.0.1.7z](https://github.com/electron-userland/electron-builder-binaries/releases/download/appimage-12.0.1/appimage-12.0.1.7z) | 1,573,447 | `d12ff7eb8f1d1ec4652ca5237a7fbdca33acc0c758045636feca62dc6ecb8ec4` |
| [fpm-1.17.0-ruby-3.4.3-linux-amd64.7z](https://github.com/electron-userland/electron-builder-binaries/releases/download/fpm%402.1.4/fpm-1.17.0-ruby-3.4.3-linux-amd64.7z) (only for the .deb) | 9,762,595 | `44b0ec6025c14ec137f56180e62675c0eae36233cdce53d0953d9c73ced8989f` |

Another version of Electron or electron-builder wants other files. The fingerprints of the two tools are also in
`node_modules/app-builder-lib/out/toolsets/linux.js`, that of Electron in `node_modules/electron/checksums.json`. And the two images:

```text
docker pull electronuserland/builder:20
docker pull mcr.microsoft.com/playwright:v1.61.1-jammy
```

**2. Put them in place.** The container has no 7-Zip, so unpack the two `.7z` files beforehand:

| Folder | What is in it |
| --- | --- |
| `linux-tools/electron` | The ZIP of Electron, as it is |
| `linux-tools/appimage-tools` | What is in `appimage-12.0.1.7z` (`linux-x64`, `lib`, `runtime-x64`, …) |
| `linux-tools/fpm` | `fpm.tar`: what is in the fpm file, in one tar, without compression (`tar -cf fpm.tar ruby-3.4.3-portable`). Thousands of small files are slow in a mounted folder |
| `linux-tools/out` | Empty: the packages come here |

**3. Pack.** First `npm ci` and `npm run build`. Then, in Git Bash on Windows or in a terminal on a Mac, in the folder of the source:

```text
export MSYS_NO_PATHCONV=1
S="$(pwd -W 2>/dev/null || pwd)"
T=/full/path/to/linux-tools

docker run --rm --network none --memory 4g --cpus 2 -v "$S:/src:ro" -v "$S/node_modules:/work/node_modules:ro" -v "$T/electron:/electron:ro" -v "$T/appimage-tools:/tools:ro" -v "$T/out:/out" -v "$S/tools/linux/pack.sh:/pack.sh:ro" electronuserland/builder:20 bash /pack.sh AppImage AppImage
```

On Windows write `T` with its drive (`C:/…`). For the .deb, which takes ten to twenty minutes, add the two mounts of fpm and start the other script:

```text
docker run --rm --network none --memory 4g --cpus 2 -v "$S:/src:ro" -v "$S/node_modules:/work/node_modules:ro" -v "$T/electron:/electron:ro" -v "$T/appimage-tools:/tools:ro" -v "$T/fpm:/fpm:ro" -v "$T/out:/out" -v "$S/tools/linux/pack.sh:/pack.sh:ro" -v "$S/tools/linux/deb.sh:/deb.sh:ro" electronuserland/builder:20 bash /deb.sh
```

The `node_modules` of Windows or a Mac will do: it is only read, and Electron itself comes from the ZIP.

**4. Start it once.** With one AppImage in `out` and an empty folder `shots`:

```text
docker run --rm --network none --memory 4g --cpus 2 -v "$T/out:/out:ro" -v "$T/shots:/shots" -v "$S/tools/linux/start.sh:/start.sh:ro" -v "$S/tools/linux/look.mjs:/look.mjs:ro" mcr.microsoft.com/playwright:v1.61.1-jammy bash /start.sh
```

It unpacks the AppImage, starts it on a made-up screen with an empty home folder, says what is on the page and puts a picture in `shots/linux-start.png`. That shows
that the app starts on Linux. It shows nothing of serial ports, sound, real screens or Chromium's sandbox (it runs with `--no-sandbox`): those need a real
Linux computer. How far this got: [DESKTOP-RELEASES.md](DESKTOP-RELEASES.md).

## Run it without packing

```text
npm ci
npm start
```

`npm start` first writes the app as it runs into `app/` (the types are taken out of the TypeScript files), then starts it. It uses the same data folder as the
installed app, and only one of them can be open at a time.

## Without the internet

With `node_modules` in place, only Electron itself and the packing tools are fetched, once; they are kept in the cache of electron-builder. To pack with an Electron folder
you already have:

```text
npm run dist -- --x64 --publish never -c.electronDist=C:/path/to/unpacked-electron
```

Take `resources/default_app.asar` and `version` out of a copy of that folder first: the packer only does that for an Electron it fetched itself.

## Checks

| Command | What it does |
| --- | --- |
| `npm test` | All tests. `node tools/run-tests.cts <word> -j 3` runs the ones with that word in their name |
| `npm run typecheck`, `npm run lint` | The types and the style of the code |
| `npm run test:rally:firmware` | The logic of the board's sketch on this computer; needs a C++ compiler |
| `npm run rally:compile` | Compiles the sketch for all boards; needs the Arduino IDE 2 with the AVR and ESP32 cores |
| `npm run rally:pack` | Puts the sketch into the app, after every change to `firmware/SlotForgeRally` |
| `npm run test:electron` | Every real-app check that Rally keeps, one after the other, with a summary; what fails is run once more at the end. `-- <word>` for some of them. Run `npm run build` first |
| `npm run test:…:electron` | One of them: drives the real app on a temporary profile; see `package.json` for the names |

A check on a computer says nothing about a real sensor, lamp or relay.

## If it does not work

| What you see | What to do |
| --- | --- |
| `node` or `npm` is not recognised | Install Node.js, then open a new window |
| Cannot find `package.json` | You are in another folder. Go to the one with `package.json` and the build files |
| This Node.js is too old | Install 22.18 or newer |
| The build stops while packing | Look at the last lines of the window. A virus scanner that holds a file in `dist` is a common reason: try again |

What is in the repository: [ARCHITECTURE.md](ARCHITECTURE.md). Making a release: [DESKTOP-RELEASES.md](DESKTOP-RELEASES.md).
