<p>
  <img src="build/icon.png" alt="SlotForge Rally icon: a tyre track through a warning diamond" width="96" align="right">
</p>

# SlotForge Rally

**Slot car rally: stage timing, live standings and event management for Windows, macOS and Linux.**

SlotForge Rally is part of the **SlotForge App Collection** and stands on its own: it keeps its own data and does not read or change the data of
SlotForge Timing or any other SlotForge app.

> **Work in progress.** SlotForge Rally 0.1.0 is being built from SlotForge Timing 2.12.2 and still works as a lap timer. There is no release yet.

## Run it from source

You need [Node.js](https://nodejs.org/) 22.18 or newer.

```text
npm install
npm start
```

`npm test` runs the tests; [docs/BUILDING-FROM-SOURCE.md](docs/BUILDING-FROM-SOURCE.md) explains building the desktop programs
(`build-windows.bat`, `build-mac.command`, `build-linux.sh`).

The app keeps its database in its own user-data folder, separate from the program. On Windows this is `%APPDATA%/slotforge-rally/`
(macOS: `~/Library/Application Support/slotforge-rally`, Linux: `~/.config/slotforge-rally`). Backups go to `Documents/SlotForge Rally backups`.

## License and copyright

SlotForge Rally is made by theDutchmanJames. Copyright 2026 theDutchmanJames.

SlotForge Rally is provided under the **SlotForge Source-Available License 1.0 — No Software Sales or Paid Access**.

- Personal, educational, club and internal business use are permitted without charge.
- You may study, modify and share free copies, keeping the licence and notices and identifying your modifications.
- Selling the app, including modified versions or copies bundled into paid offerings, or charging for access requires separate written permission.
- You may use or sell your own original widgets, layouts, audio/image sets and race reports, subject to any rights in included third-party material. This does not permit selling the app itself.
- Voluntary donations are allowed when access and use do not depend on payment.

See [LICENSE](LICENSE) for the full terms. Third-party components retain their own licences. For an older release, check the licence included with that download.
