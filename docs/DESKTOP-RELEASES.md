# Packages and releases

**There is no release yet.** Nothing here runs by itself: the workflows start by hand only, and their jobs do nothing until the repository has a variable
`SLOTFORGE_RELEASES` with the value `on`.

## The packages

| System | Files | State |
| --- | --- | --- |
| Windows x64 | `SlotForgeRally-x.y.z-Setup-x64.exe`, `-Portable-x64.exe` | Built; the packaged app was driven on a temporary profile. The installer was not run |
| macOS, Intel and Apple Silicon | `-mac-universal.dmg`, `-mac-universal.zip` | Set up, not built |
| Linux x64 | `-linux-x86_64.AppImage`, `-linux-amd64.deb` | Set up, not built |

- App id `io.github.thedutchmanjames.slotforgerally`, name SlotForge Rally, data folder `slotforge-rally`. Windows lists it as "SlotForge Rally x.y.z" under Installed apps.
- The installer asks for a folder, and for this user or everybody. Uninstalling keeps the data.
- The icon: `build/icon.ico` (16 to 256 px), `build/icons/` (16 to 512 px, Linux) and `build/icon.png` (1024 px, macOS). 16 and 24 px have a drawing of their own.
- In the package: the app, the flags, the fonts and their licences. No tests, tools, documents or firmware sources; the sketches are inside `renderer/rallysketch.js`.

## Permissions

- **Linux**: serial ports need the group `dialout` or `uucp` (see [BUILDING-FROM-SOURCE.md](BUILDING-FROM-SOURCE.md)). The packages do not change that by themselves.
- **macOS**: `build/entitlements.mac.plist` has only what Electron needs. The app does not run in the App Sandbox, so serial ports need no entry.
- Phones and browsers reach the app on port 8787, only when it is switched on. The firewall may ask.

## Signing

Nothing is signed with a paid certificate. Windows shows SmartScreen; macOS needs **Open Anyway** once. A Mac app with a local (ad-hoc) signature is not notarized: do
not say that it is. A certificate for Windows, and an Apple Developer ID with notarization, can be added later without other changes to the app.

## The steps of a release

1. Decide the version. `package.json`, `package-lock.json` and the top of `CHANGELOG.md` say the same.
2. `npm run typecheck`, `npm run lint`, `npm test`, and the Electron checks.
3. `npm run test:rally:firmware` where there is a C++ compiler, `npm run rally:compile`, and the sketch on every kind of board with real sensors.
4. Build on each system and look at the packages: `npx electron tools/qa/desktop-package.cts` loads the packed code. Install and remove it on a computer that is not
   the club's.
5. Write `docs/releases/vX.Y.Z.md` ([how](releases/README.md)).
6. Publish: the place for the releases exists, the tag `vX.Y.Z` is on the tested commit, and the files have the names above. Never replace a file of a published release: make a
   new version.
7. Only after the first release: set `RELEASES_PUBLISHED` in `main.ts` to true, so the next version checks for updates.

## The workflows

| File | Does, once it is switched on |
| --- | --- |
| `desktop-builds.yml` | Tests, builds and packs on Windows, macOS and Linux. It adds the files to an existing release only when that is asked for with its tag |
| `intel-mac-release.yml` | A Mac package for Intel only, when the universal one cannot be made |
| `sqlite-qualification.yml` | The storage checks on all three systems |

The build jobs can only read the repository. `SHA256SUMS-desktop.txt` lists the files of a release with their fingerprints. The file names are in
`tools/ci/desktop-artifacts.cts`, which the update check relies on.
