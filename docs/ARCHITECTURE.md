# How SlotForge Rally is built

SlotForge Rally is an Electron app in TypeScript, without a framework and without a bundler. Node's own type stripper turns the `.ts` files into the `.js`
files that run (`npm run build` writes them into `app/`; every line keeps its number, so there are no source maps).

It began as a copy of SlotForge Timing 2.12.2. Comments that name `SlotForgeRestyle.md` mean the style catalogue of that app, which is not in this repository.

## The parts

**The main process**

| Where | What |
| --- | --- |
| `main.ts` | The windows, the files, the settings and the channels of the preload script |
| `preload.js` | The only bridge between a page and the main process (`window.api`). Pages have no Node |
| `rally-ipc.ts`, `rally-read.ts`, `rally-guard.ts` | The channels of the rally results, the check of all that comes in, and what must wait while a car is on a stage (`work-gate.ts`) |
| `sqlite-*.ts`, `storage-*.ts`, `sqlite-worker.js` | The database, in a worker thread ([STORAGE.md](STORAGE.md)); the rally results are in `sqlite-rally.ts` |
| `schema.ts`, `rally-schema.ts` | Every kind of item and its fields |
| `backup.ts`, `auto-backup.ts`, `backup-index.ts`, `transfer.ts`, `rally-transfer.ts` | Backups, export and import |
| `server.ts`, `rally-net.ts`, `rally-cut.ts`, `qr.ts` | The pages for phones and browsers: who may ask, what is cut out of the frame for them, the QR code |
| `livewindows.ts`, `livenext.ts` | The live screens on other monitors, and what they say before a rally |
| `print-page.ts`, `voicefile.ts`, `mic-permission.ts` | PDF and pictures, the computer voice as a sound, and the one moment the microphone is let in |
| `contentpacks.ts`, `packipc.ts`, `plugin*.ts`, `pluginworker.js` | Content packs and plugins |
| `update-check.cts`, `diagnostics.ts`, `perfstats.ts` | The update check (off), the file for a bug report, how the computer is doing |

**The pages** (`renderer/`)

| Where | What |
| --- | --- |
| `rally/` | The rally engine: no page, no clock of its own, no devices. `rally/systems/` has the optional game systems |
| `hall/` | Hall Control: `hallrun.ts` is the running hall, `hallcontrol.ts` its page, `stagedesk.ts` a desk, `hallstore.ts` the storage, `hallphone.ts` the Director on a phone, `service*.ts` the service park |
| `home/`, `setup/`, `library/`, `results/`, `practice/` | The pages of those names; `library/` is the Database |
| `devices.ts`, `halldevices.ts`, `stagesources.ts`, `stagehw*.ts`, `stagetest.ts` | The timing devices, which one times which stage, their pages, and the sensor test |
| `rallylink.ts`, `rallyboards.ts`, `rallyboard*.ts`, `rallypins.ts`, `rallywiring.ts`, `rallysim.ts` | The Rally board: one link, all links together, its page, its pins, the wiring, and a virtual board |
| `dsprotocol.ts`, `dstiming.ts`, `trackmate.ts`, `keyboarddevice.ts`, `virtualhall.ts` | The other devices |
| `rallyframe.ts`, `rallyshare.ts`, `rallygame.ts` | What a screen shows, how it gets to the other screens, and the game systems as screens see them |
| `rallywidgets.ts`, `gamewidgets.ts`, `rallyadapt.ts`, `rallyvalues.ts` | The widgets of a rally |
| `livescreens.ts`, `livehost.ts`, `liveshow.ts`, `liveplayer.ts`, `livephones.ts`, `screenset.ts` | The live screens: their page, their sender, how one is drawn, its playlist, the pages of a phone |
| `rallyeditor.ts`, `editor*.ts`, `widget*.ts`, `charteditor.ts` | The Layout Editor, the Widget Builder and the Chart Editor |
| `rallycalls.ts`, `announcer.ts`, `sound.ts`, `audio*.ts` | The commentary |
| `rallyrecords.ts`, `rallyforms.ts` | From records of the database to those of the engine and back; the fields of a form |
| `setupguide.ts`, `setupwizard.ts`, `help*.ts`, `nightsheet.ts` | The setup guide, the Help, and the two sheets for the first club night |
| `mainbar.ts`, `findindex.ts`, `settings*.ts`, `theme*.ts` | The main bar with Find, App Settings, the colours |

**Beside the app**

| Where | What |
| --- | --- |
| `firmware/SlotForgeRally/` | The sketch of the board. `npm run rally:pack` puts it into `renderer/rallysketch.js`, the download in the app |
| `types/` | Types that several files share |
| `tests/`, `tools/` | The tests; the build, the checks in the real app (`tools/qa`), the host test of the sketch (`tools/rallyhost`), the Linux recipe (`tools/linux`) |

<!-- after-lap-engine: take this paragraph out, and look at the tables above again -->
Until it is taken out, the engine of the lap race of SlotForge Timing is still here (`renderer/engine.ts`, `renderer/engine/`, `renderer/timing.ts`, the files of its fuel, tyres,
damage and weather, and the `sqlite-*` files of its sessions). No page of a rally uses it to work out a result. What goes when: [WP10-REMOVAL.md](WP10-REMOVAL.md).

The scripts of the page share one global scope, in the order of `renderer/index.html`. A module there also exports itself when Node loads it, so the tests, the
database worker and the page run the same engine.

## From a beam to a result

1. A **device** sees a crossing: a board, a DS box, a Trackmate, the keyboard or the virtual hall. `devices.ts` and `halldevices.ts` register them.
2. The **device layer** turns its time into the clock of the app. A Rally board times every beam itself, in microseconds; `rallylink.ts` keeps its clock beside
   the clock of the computer and asks again for events that were missed.
3. `stagesources.ts` knows which device times which stage. The engine gets `crossing({ stage, role, lane?, tUs, source })` and never sees a pin.
4. The **hall** (`rally/hall.ts`) gives the crossing to the **desk** of that stage (`rally/desk.ts`), a state machine: called, practice, ready, countdown,
   running, finished. Commands for the lights and the power come back out.
5. `rally/crossings.ts` gives every crossing a verdict and `rally/run.ts` works out the run. Nothing is thrown away: a crossing that does not count is kept with
   its reason, so a run can be worked out again.
6. **Accept** saves the run. A correction is a record of its own on top of it, with who, when and why (`rally/corrections.ts`).
7. `rally/standings.ts` works out the standings from the runs each time. They are not stored.

Times are whole microseconds everywhere; they are rounded when they are shown, as the rulebook says.

## The rules

`rally/rulebook.ts` has every rule with its default. What is in force is resolved in four layers: the default, the rulebook, the event, the stage. The optional
game systems are in `rally/systems/`; they work with numbers only and never switch the power of a track.

## The other screens

`rallyframe.ts` makes one plain object, the frame, of everything a screen can show. `rallyshare.ts` sends it once and then only what changed, to the live windows and to
the network. Every screen runs its own clocks. The rally widgets (`rallywidgets.ts`) draw the same frame in all three places.

A network page reads only the frame, and only what the club has switched on. Commands come from Director pages only, after a password, and
`rally-net.ts` checks every field of them.

## Safety on the track

- The board cuts the power of a stage at its max time and at the marshal button by itself, and switches every relay off when the app goes quiet.
- The app never relies on the page being drawn: the engine works with the times of the crossings.
- No restore, import, pack or plugin change and no automatic backup runs while a car is on a stage.

## Good to know before a change

- **One truth for an event**: its record. Before the start it follows the Database (names, rulebook); from the start on it keeps its own copy. `rally_events` holds only what follows from it.
- **A new widget, page or part of the frame** needs a line in the tables of `rally-cut.ts`, or it is not sent to phones and browsers (`tests/rallycut.test.ts` says so).
- **A live window never works longer than 50 ms** at a time: a widget is got ready out of sight and drawn at the size that was found (`prepare` in `rallywidgets.ts`).
  `npm run test:live-screens:electron` holds it to that.
- **A rally with imaginary cars counts for nothing**: no records, no championship, no personal bests (`RallyEvent.imaginary`).
- **After an early start**, a crossing sooner than the shortest possible lap is the start, not a lap. Its limit follows the length of the stage, or a shortest lap set by hand.
- **A page of the app** needs its Help article in `PAGE_LIST` of `helpview.ts`; a name in bold in the Help must be on the screen. The articles `firstnight` and `wrongnight`, `nightsheet.ts` and the
  check `test:wrong-night:electron` tell the same story: change them together.
- **After a change of App Settings**: `npm run settings:index`, for Find.

## Extending it

- [Content Packs](content-packs.md): layouts, sounds and pictures as data.
- [Plugins](PLUGIN-RUNTIME.md): separately installed code in a process of its own, with [widgets, pages and tools](PLUGIN-DISPLAYS.md) and [rules](PLUGIN-RULES.md).

## Checks

`npm test` runs the tests of `tests/suite.cts`. The scenarios in `tests/rally-scenarios/` are run by the virtual board, and by the logic of the sketch where a
C++ compiler is present (`npm run test:rally:firmware`). The `…:electron` scripts in `package.json` drive the real app on a temporary profile and a temporary Documents folder;
`npm run test:electron` runs them all, from the list in `tools/qa/checks.cts`. `npm run test:rally-night:electron` drives a whole evening, and
`node tools/node-ts.cts tools/qa/fixtures/night-drive.cts 300 1` works out 300 nights without a window and does the sums again on its own. See
[BUILDING-FROM-SOURCE.md](BUILDING-FROM-SOURCE.md).

A check is green only when it says itself that it came to its end (`complete()` of `tools/qa/qa-completion.cts`, judged by `tools/qa/ends.cjs`); an error window makes it red.
`npm run test:electron -- --fails` lets the app fail at its start in every check, and all of them have to be red. Pictures go to `.tmp-test/electron-checks/<name>-shots` of the
worktree itself; `SF_QA_OUT=<folder>` puts them somewhere else (`tools/qa/pictures.cjs`). A new file in `tools/qa` must be in the list of `checks.cts`.
