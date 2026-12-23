# Build or run SlotForge Rally from source

You need [Node.js](https://nodejs.org/) 22.18 or newer, with npm (24.x was used here), and the source in a normal folder, not inside a ZIP. The first build needs
the internet, for the building blocks.

| | Windows | macOS | Linux |
| --- | --- | --- | --- |
| Make the programs, with all tests | `build-windows.bat` | `build-mac.command` | `build-linux.sh` |
| Make them without the tests | `build-windows-quick.bat` | `build-mac-quick.command` | `build-linux-quick.sh` |
| What you get, in `dist` | `SlotForgeRally-x.y.z-Setup-x64.exe`, `…-Portable-x64.exe` | `…-mac-universal.dmg`, `…-mac-universal.zip` | `…-linux-x86_64.AppImage`, `…-linux-amd64.deb` |

Build on the system the program is for: a Mac program needs a Mac, a Linux program needs Linux.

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
