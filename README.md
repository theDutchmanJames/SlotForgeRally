<p>
  <img src="build/icon.png" alt="SlotForge Rally icon: a muddy tyre track over a warning diamond" width="96" align="right">
</p>

# SlotForge Rally

**Slot car rally: stage timing, live standings and event management for Windows, macOS and Linux.**

One driver on a stage at a time, against the clock: the lowest total over all stages wins. SlotForge Rally runs such a night for a club, from the entry list
and the check-in to the prize giving, with several stages running at the same time from one screen. It also times practice at home.

SlotForge Rally is part of the **SlotForge App Collection** and stands on its own: it keeps its own data and does not read or change the data of
any other SlotForge app.

> **Not released yet.** The number is 0.1.0 while the app is being built; the first release will be 1.0.0. Whole rally nights were run with imaginary cars.
> No club has used the app yet, and no real timing board has been connected to it.

![Hall Control with the demo rally: two cars on their stages, the rotation and the keys](docs/screenshots/hall.png)

## What it does

- **Hall Control**: every stage on one screen. Call a car, let the lights start it, accept its time. Several stages run side by side, each with its own keys.
- **Stages of four kinds**: lap loop, point-to-point, two lanes with a crossover, and long loop, with splits, standing or flying starts and a max time.
- **Rally Setup**: an event with its entries, classes, check-in, scrutineering, groups and rotation, and a printed paper for every stage.
- **Rulebooks**: jump starts, max time, re-runs, ties, points and side awards. Fuel, tyres, weather, damage and service are optional game systems.
- **Results**: standings, a stage matrix, awards, the final check, a PDF report, a web page in one file and pictures to share. Every correction has a reason
  and stays visible.
- **Championships** over several rallies, a record book per stage and class, and statistics.
- **Live screens** on other monitors, and pages for phones and tablets on the same network. A Director page on a phone needs a password.
- **Commentary** by voice, screen layouts and widgets you design yourself, and a Help page for every page of the app.
- **Practice and My racing**: your own runs against your best time, your garage and the times of others from a stage file.

![The first page of the setup guide](docs/screenshots/setup-guide.png)

## What it runs on

| System | State |
| --- | --- |
| Windows 10 and 11, 64-bit | Built, and the packaged app tried |
| macOS, Intel and Apple Silicon | The build is set up; not built or tried yet |
| Linux, 64-bit (AppImage and .deb) | Built in a container. The AppImage was unpacked and started there once; no real Linux computer has run it, and the .deb was not installed |

The programs are not signed with a paid certificate, so Windows and macOS warn the first time they are opened.

## What can time a stage

| Hardware | For |
| --- | --- |
| **SlotForge Rally board**: an Arduino Mega 2560 (4 stages), Uno R3 or Nano V3 (2) or a classic ESP32 (3) with our sketch | Every kind of stage: beams, splits, start lights, track power and a marshal button |
| **DS Electronics** DS-030, DS-200, DS-200b, DS-300, DS-300 RC | Lap loops with a flying start |
| **Trackmate** | Lap loops with a flying start |
| **Keyboard** | Every kind of stage, by hand, and as the backup of every device |
| **Virtual hall** | Trying a rally without hardware |

Several devices work at the same time. The sketch for each board is a download inside the app (App Settings, Timing hardware); its source and the wiring are in
[firmware/SlotForgeRally](firmware/SlotForgeRally/README.md), and the serial protocol in [docs/slotforge-rally/PROTOCOL.md](docs/slotforge-rally/PROTOCOL.md).
The sketch and the app were checked against a simulated board and compiled for all four boards; a real board has not been tried yet.

On Linux your account must be in the group that may use serial ports (`dialout`, on some systems `uucp`):
`sudo usermod -aG dialout $USER`, then log out and in again.

## Start

There are no downloads yet. From source you need [Node.js](https://nodejs.org/) 22.18 or newer:

```text
npm install
npm start
```

The first start opens the **setup guide**: your stages, drivers, cars, timing hardware and screens in eight steps, with a test run at the end. You can skip it.
The **Demo rally** on Home shows a whole evening without any hardware.

Your first evening with a club? **Help → Your first rally night** has it on two sheets of paper: before, during, and when something goes wrong.

## Where your data is

Everything is in one database on your computer. Nothing is sent to the internet, and the check for updates is off until there is a place for releases.

| System | Data |
| --- | --- |
| Windows | `%APPDATA%\slotforge-rally` |
| macOS | `~/Library/Application Support/slotforge-rally` |
| Linux | `~/.config/slotforge-rally` |

The app makes a backup by itself every day it is used, in `Documents/SlotForge Rally backups`. Removing the app keeps your data and your backups.

## Build it

`build-windows.bat`, `build-mac.command` and `build-linux.sh` make the programs in the `dist` folder; the ones with `quick` in their name skip the tests.
`npm test` runs the tests. See [docs/BUILDING-FROM-SOURCE.md](docs/BUILDING-FROM-SOURCE.md).

| Document | About |
| --- | --- |
| [Architecture](docs/ARCHITECTURE.md) | The parts of the app and how a crossing becomes a result |
| [Storage](docs/STORAGE.md) | The database, the files, backups and what survives a crash |
| [Desktop releases](docs/DESKTOP-RELEASES.md) | Packages, signing and the steps of a release |
| [Content Packs](docs/content-packs.md), [plugins](docs/PLUGIN-RUNTIME.md): [displays](docs/PLUGIN-DISPLAYS.md), [rules](docs/PLUGIN-RULES.md) | Extending the app |
| [Widget Builder](docs/WIDGET-COMPOSER.md), [widget fonts](docs/WIDGET-FONTS.md) | Your own widgets and their letters |
| [Open points](docs/RALLY-TODO.md) | What is not done, or not tried on real hardware |
| [Changelog](CHANGELOG.md) | What changed |

## Third-party parts

| Part | Licence, in this repository and in the app |
| --- | --- |
| Electron and Chromium | MIT and others: `LICENSE.electron.txt` and `LICENSES.chromium.html` beside the program |
| flag-icons | MIT: `node_modules/flag-icons/LICENSE` |
| qrcode-terminal (the QR codes) | `vendor/QRCode/LICENSE-qrcode-terminal.txt` |
| The fonts Inter, Barlow Condensed, Roboto Mono, Chakra Petch, Courier Prime, Russo One and Titillium Web | SIL Open Font License: `OFL.txt` in each folder of `renderer/fonts` |

## License and copyright

SlotForge Rally is made by theDutchmanJames. Copyright 2026 theDutchmanJames.

SlotForge Rally is provided under the **SlotForge Source-Available License 1.0 — No Software Sales or Paid Access**.

- Personal, educational, club and internal business use are permitted without charge.
- You may study, modify and share free copies, keeping the licence and notices and identifying your modifications.
- Selling the app, including modified versions or copies bundled into paid offerings, or charging for access requires separate written permission.
- You may use or sell your own original widgets, layouts, audio/image sets and race reports, subject to any rights in included third-party material. This does not permit selling the app itself.
- Voluntary donations are allowed when access and use do not depend on payment.

See [LICENSE](LICENSE) for the full terms. Third-party components retain their own licences. For an older release, check the licence included with that download.
