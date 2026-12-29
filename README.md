<p align="left">
  <img src="build/icon.png" alt="SlotForge Rally icon: a muddy tyre track over a warning diamond" width="96" align="right">
  <img src="docs/images/slotforge-brand.png" alt="SlotForge — Slotcar App Collection" width="400">
</p>
<br clear="both">

# SlotForge Rally

**Every stage counts.**

SlotForge Rally is a desktop app for slot car **rally**: one driver on a stage at a time, against the clock, and the lowest total over all stages wins. It times the stages, runs several of them side by side from one screen, and manages a rally from the entry list and the check-in to the prize giving: groups, standings, penalties, championships and records.

Use it to practise at home or for a full club night, with live displays on a second monitor, TV or phone. What clubs disagree about is a setting, so the rally follows your rules.

> **Before you connect a stage:** version 0.3.0 is tested with simulated cars and hardware. No club has used the app yet, and no real timing board has been connected to it. Test your wiring, and above all the hall stop and the stage power, before you drive a rally with it.

[Download Rally](https://github.com/theDutchmanJames/SlotForgeRally/releases/latest) · [See the app](#pictures-of-the-app) · [Explore the features](#features-and-functionality) · [How to install](#how-to-install) · [Report a problem](#reporting-problems)

## SlotForge App Collection

SlotForge Rally is part of the **SlotForge App Collection**—apps for running your races, designing and 3D printing tracks, bodies and chassis, managing your cars, designing their appearance and exploring their performance.

- <img src="https://raw.githubusercontent.com/theDutchmanJames/SlotForgeTiming/main/build/icon.png" alt="" width="24" height="24" align="absmiddle"> **[SlotForge Timing](https://github.com/theDutchmanJames/SlotForgeTiming)** — Time laps, manage races and championships, and create custom race displays for analogue slotcar tracks.
- <img src="https://raw.githubusercontent.com/theDutchmanJames/SlotForgeGrid/main/build/icon.png" alt="" width="24" height="24" align="absmiddle"> **[SlotForge Grid](https://github.com/theDutchmanJames/SlotForgeGrid)** — Race management for digital tracks with Slot.it oXigen and Carrera Digital: control the cars and race up to 39 of them.
- <img src="https://raw.githubusercontent.com/theDutchmanJames/SlotForgeStage/main/build/icon.png" alt="" width="24" height="24" align="absmiddle"> **[SlotForge Stage](https://github.com/theDutchmanJames/SlotForgeStage)** — Drag racing for slot cars: the tree, timing, time slips and race days.
- <img src="https://raw.githubusercontent.com/theDutchmanJames/SlotForgePaddock/main/assets/icon.png" alt="" width="24" height="24" align="absmiddle"> **[SlotForge Paddock](https://github.com/theDutchmanJames/SlotForgePaddock)** — Organize your slotcar collection, photographs, parts, setups and maintenance in a virtual garage and workshop.
- <img src="https://raw.githubusercontent.com/theDutchmanJames/SlotForgeCircuit/main/app/icon.png" alt="" width="24" height="24" align="absmiddle"> **[SlotForge Circuit](https://github.com/theDutchmanJames/SlotForgeCircuit)** — Design slotcar tracks, including routed and FreeForm layouts, and export track data for Timing's Live Tracker.
- <img src="https://raw.githubusercontent.com/theDutchmanJames/SlotForgeFoundry/main/assets/slotforge-foundry.png" alt="" width="24" height="24" align="absmiddle"> **[SlotForge Foundry](https://github.com/theDutchmanJames/SlotForgeFoundry)** — Turn slotcar track into printable parts, plan a layout and edit any STL.
- <img src="https://raw.githubusercontent.com/theDutchmanJames/SlotForgeAnvil/main/desktop/build/icon.png" alt="" width="24" height="24" align="absmiddle"> **[SlotForge Anvil](https://github.com/theDutchmanJames/SlotForgeAnvil)** — Turn any car model into a light, printable slotcar body.
- <img src="https://raw.githubusercontent.com/theDutchmanJames/SlotForgeFrame/main/desktop/build/icon.png" alt="" width="24" height="24" align="absmiddle"> **[SlotForge Frame](https://github.com/theDutchmanJames/SlotForgeFrame)** — Design a printable slotcar chassis and motor pod around your wheels, motor and gears.
- <img src="https://raw.githubusercontent.com/theDutchmanJames/SlotForgeTelemetry/main/assets/icon.png" alt="" width="24" height="24" align="absmiddle"> **[SlotForge Telemetry](https://github.com/theDutchmanJames/SlotForgeTelemetry)** — Explore gearing, motors, tyres and weight, compare setups, and analyse recorded lap times.
- <img src="https://raw.githubusercontent.com/theDutchmanJames/SlotForgeLivery/main/assets/icon.png" alt="" width="24" height="24" align="absmiddle"> **[SlotForge Livery](https://github.com/theDutchmanJames/SlotForgeLivery)** — Plan paint schemes, stripes, race numbers and decals on editable 2D car templates.
- <img src="https://raw.githubusercontent.com/theDutchmanJames/SlotForgeDecals/main/assets/icon.png" alt="" width="24" height="24" align="absmiddle"> **[SlotForge Decals](https://github.com/theDutchmanJames/SlotForgeDecals)** — Size and arrange artwork into decal sheets, then export a PDF for printing.

Visit each app's repository for its features, downloads and getting-started guide. Rally works on its own and keeps its own data.

## Pictures of the app

[![Home during a rally: five stages, who drives, who is next and the time slot](docs/screenshots/home.png)](docs/screenshots/home.png)

*Home during the demo rally, on the virtual hall. Click any picture to open it at full size.*

| Hall Control | Standings | Live screen |
| :---: | :---: | :---: |
| [![Hall Control with a car on each of the five stages, the rotation and the keys](docs/screenshots/hall.png)](docs/screenshots/hall.png) | [![The final standings of a rally](docs/screenshots/standings.png)](docs/screenshots/standings.png) | [![The split board of a stage on a second screen](docs/screenshots/live-screen.png)](docs/screenshots/live-screen.png) |

| Layout Editor | Timing board | Help |
| :---: | :---: | :---: |
| [![The Layout Editor with a rally layout and the list of rally widgets](docs/screenshots/layout-editor.png)](docs/screenshots/layout-editor.png) | [![The SlotForge Rally board: the pin of every beam, light, relay and button](docs/screenshots/board.png)](docs/screenshots/board.png) | [![Help with the first rally step by step and topics by task](docs/screenshots/help.png)](docs/screenshots/help.png) |

## Features and functionality

Use Rally for a few practice runs at home or a complete club night. Start with one stage timed with the keyboard, then choose the rules, displays and announcements that suit your event.

### Run the hall from one screen

**Hall Control** shows every stage at once, side by side. Call a car, let the lights start it and accept its time. Every stage has its own keys and, with a Rally board, its own start lights and power. One shortcut stops the whole hall; without a relay the track keeps its power.

### Every kind of stage

| Stage | How it is driven |
| --- | --- |
| **Lap loop** | A number of laps on one lane. |
| **Point-to-point** | From the start beam to the finish beam, such as a hillclimb. |
| **Two-lane crossover** | One lap is both lanes. Two cars can run at once. |
| **Long loop** | One long lap. |

Each stage has its own splits, standing or flying start, surface and max time.

### Plan a rally

- **Entries and classes**, check-in and scrutineering.
- **Groups** that rotate around the stages with a time slot for each, and marshals.
- Printed papers for the wall, the marshals and every stage.

### Your track, your rules

What clubs disagree about is a setting: jump starts, max time, re-runs, late cars, ties, points and side awards. A **rulebook** keeps a set of rules together; copy one and change what your club does differently.

### Optional game systems

Add **fuel, tyres, weather, damage and service** when you want more strategy. They are off until you switch them on. Racers can choose their service on a phone.

### Results, championships and records

- Standings overall, per class and per group, a stage matrix and side awards.
- Every correction has a reason and stays visible. A final check comes before the results are official.
- A PDF report, a web page in one file, tables and pictures to share.
- **Championships** over several rallies, a **Record Book** per stage and class, and statistics.

### Practice and My racing

Drive against your own best time, keep your garage, and compare your times with a stage file of somebody else.

### Design your own screens

Start from **nine ready-made rally layouts**, or build your own in **Customization → Layout Editor**: place, move, resize and layer the widgets freely. Press **Try it** to see a sample rally on your design. Build your own widgets in the **Widget Builder**.

### Sound and look

A voice calls the cars to the line, the times, the leaders, the penalties and the winners. There are **79 calls** that you can switch, rewrite or record in an **audio set**. Add **picture sets**, and choose a theme or your own colours and logo.

### Phones, tablets and more displays

Show the rally on several monitors or TVs. On your own network, racers follow the rally with a phone. The Director can work from a phone or tablet, behind a password.

### Connect your timing hardware

Choose what times each stage in **App Settings → Timing Hardware**. Several devices work at the same time.

| Source | Support in this version |
| --- | --- |
| SlotForge Rally board | An Arduino Mega 2560 (4 stages), Uno R3 or Nano V3 (2) or a classic ESP32 (3): beams, splits, start lights, track power and a marshal button, for every kind of stage. Free lamps can repeat the start lights of any stage. The sketch comes with the app. Not yet tried on a real board. |
| DS Electronics | DS-030, DS-200, DS-200b, DS-300 and DS-300 RC, for lap loops, with a standing start (lights on the screen) or a flying start. No splits. Not yet tried in a rally. |
| Trackmate | Lap loops and stages from a start to a finish, with splits, with a standing start (lights on the screen) or a flying start. Not yet tried in a rally. |
| Keyboard | Every kind of stage by hand, and the backup of every device. |
| Virtual hall | Simulated cars, to try the app. |

A board cannot carry the current of a track: stage power always goes through relays or a power stage. Read the wiring help in the app before you connect a track.

- [The SlotForge Rally board: sketch and wiring](firmware/SlotForgeRally/README.md)
- [The serial protocol of the board](docs/slotforge-rally/PROTOCOL.md)

### Import, export and plugins

Share layouts, widgets, audio and picture sets with other users through **App Settings → Backups and storage**, or as [Content Packs](docs/content-packs.md). **Plugins** add [widgets, pages and tools](docs/PLUGIN-DISPLAYS.md) or [rules](docs/PLUGIN-RULES.md). Run a plugin only when you trust its author.

### Help and safety net

**Shift F1** opens the Help of the page you are on, and **Ctrl K** finds anything. After a crash or a power cut, Home offers to resume the rally.

## How to install

Open the **[latest release](https://github.com/theDutchmanJames/SlotForgeRally/releases/latest)** and expand **Assets**. Choose the finished app for your computer. **Desktop downloads need no Node.js, coding or terminal commands.** The source ZIP and GitHub's automatic Source code downloads are for building it yourself.

| Your computer | Choose this download |
| --- | --- |
| **Windows · Intel/AMD 64-bit** | **Portable-x64.exe** to try the app, or **Setup-x64.exe** to install it for regular use. |
| **macOS · Intel and Apple Silicon** | **mac-universal.dmg**, or the ZIP with the same app. |
| **Linux · Debian/Ubuntu-based, Intel/AMD 64-bit** | **.deb**, opened with your package installer. |
| **Linux · other compatible distributions, Intel/AMD 64-bit** | **.AppImage**, with permission to execute enabled. |

### Windows: try Portable, then install if you like it

1. Download the file ending in **Portable-x64.exe**.
2. Double-click it and explore Rally without installing. The **Demo rally** on Home shows a whole evening without any hardware.
3. If you like the app and want to use it long term, download **Setup-x64.exe**, run it and follow the installation wizard.

Windows downloads are unsigned. If Windows displays a security prompt, check that the file came from this repository before choosing any option to run it. An Arduino, an ESP32 or a timing box may need its own USB driver.

### macOS

1. Download and open the **.dmg**.
2. Drag **SlotForge Rally** into **Applications**.
3. Open it from Applications, then eject the disk image.

The Mac app is ad-hoc signed, not Apple Developer ID signed or notarized. If macOS blocks the first launch, use **System Settings → Privacy & Security → Open Anyway** if offered and you trust the download. The ZIP is an alternative: extract it and move the app into Applications.

### Linux

**Debian/Ubuntu-based systems:** open the **.deb** with your software/package installer, choose **Install**, then launch Rally from the applications menu.

**AppImage:** save the file, open **Properties → Permissions**, enable **Allow executing file as program** or your distribution's equivalent, then double-click it. AppImage support depends on your distribution and FUSE configuration; the DEB is an alternative on Debian-based systems.

Timing hardware connects as a serial device; your user may need access to it (on most distributions, membership of the `dialout` group). See [packages and platform details](docs/DESKTOP-RELEASES.md).

### Run or build from source

For new users building the source, start with the **Quick Build files**. They skip the automated checks while installing missing build dependencies and packaging the app. The regular build scripts run the checks first.

The **[complete source guide](docs/BUILDING-FROM-SOURCE.md)** explains the build on each system. With [Node.js](https://nodejs.org/) 22.18 or newer you can also run Rally without packing it:

```text
npm install
npm start
```

### Your first rally

1. A fresh install shows the **setup guide**: your stages, drivers, cars, timing hardware and screens, with a test run at the end. You can skip it.
2. To look around without hardware, start the **Demo rally** on Home.
3. Make your own with **New rally**: the stages, the entries, the groups and the rulebook.
4. Check the drivers in, and press **Start the rally**.
5. In **Hall Control**, press **Call car** (C) and then **Start** (Space). After the run, **Accept** (Enter) keeps the time.
6. Configure screens, widgets, sound and the results screen under **Customization**.

Your first evening with a club? **Help → Your first rally night** has it on two sheets of paper: before, during, and when something goes wrong.

### Updating, backups and moving computers

The app keeps its database in its user-data folder, separately from the installed program:

| System | Data |
| --- | --- |
| Windows | `%APPDATA%\slotforge-rally` |
| macOS | `~/Library/Application Support/slotforge-rally` |
| Linux | `~/.config/slotforge-rally` |

Everything stays on your computer: Rally has no account and no cloud service, and sharing the rally is off until you switch it on and stays on your local network. Rally asks GitHub whether there is a new release and tells you; you can switch that off under **App Settings → Updates and help**. Automatic backups go to `Documents/SlotForge Rally backups`.

Before updating, create a complete backup through **App Settings → Backups and storage**, close Rally, then install or open the new release. Make a backup before moving to another computer or replacing an existing database. The portable program also uses the app's normal user-data folder.

## Reporting problems

Open a [GitHub issue](https://github.com/theDutchmanJames/SlotForgeRally/issues) and include:

- Your app version and operating system.
- What you expected, what happened, and the steps needed to reproduce it.
- A screenshot and the exact error message, if one appears.
- For timing problems: the board or timing box, the version of the sketch, the stage and the beam, and how your stage is wired.
- For display problems: window size, interface scaling, theme and a sample layout/widget export if relevant.

Use sample data or a small export where possible. **App Settings → Updates and help → Save diagnostics** writes a report without passwords, names or pictures; read it before you share it. The in-app **Help**, the [open points](docs/RALLY-TODO.md) and the [source guide](docs/BUILDING-FROM-SOURCE.md) may answer setup questions.

For developers: [architecture](docs/ARCHITECTURE.md), [storage](docs/STORAGE.md), [plugins](docs/PLUGIN-RUNTIME.md), [Widget Builder](docs/WIDGET-COMPOSER.md), [widget fonts](docs/WIDGET-FONTS.md), [releases](docs/DESKTOP-RELEASES.md) and the [changelog](CHANGELOG.md).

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
