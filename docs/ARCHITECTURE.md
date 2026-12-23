# How SlotForge Rally is built

SlotForge Rally is an Electron app in TypeScript, without a framework and without a bundler. Node's own type stripper turns the `.ts` files into the `.js`
files that run (`npm run build` writes them into `app/`; every line keeps its number, so there are no source maps).

It began as a copy of SlotForge Timing 2.12.2. Comments that name `SlotForgeRestyle.md` mean the style catalogue of that app, which is not in this repository.

## The parts

| Where | What |
| --- | --- |
| `main.ts` | The main process: the windows, the files, the settings, the channels of the preload script |
| `preload.js` | The only bridge between a page and the main process (`window.api`). Pages have no Node |
| `sqlite-*.ts`, `storage-*.ts` | The database, in a worker thread ([STORAGE.md](STORAGE.md)) |
| `server.ts`, `rally-net.ts`, `rally-cut.ts` | The pages for phones and browsers on the network |
| `livewindows.ts` | The live screens on other monitors |
| `renderer/rally/` | The rally engine: no page, no clock of its own, no devices |
| `renderer/hall/` | Hall Control |
| `renderer/setup/`, `library/`, `results/`, `practice/`, `home/` | The pages of those names |
| `renderer/rallylink.ts`, `rallyboards.ts`, `rallysim.ts` | The Rally board: one link, all links together, and a virtual board |
| `firmware/SlotForgeRally/` | The sketch of the board. `npm run rally:pack` puts it into `renderer/rallysketch.js`, the download in the app |
| `types/` | Types that several files share |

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

## Extending it

- [Content Packs](content-packs.md): layouts, sounds and pictures as data.
- [Plugins](PLUGIN-RUNTIME.md): separately installed code in a process of its own, with [widgets, pages and tools](PLUGIN-DISPLAYS.md).

## Checks

`npm test` runs the tests of `tests/suite.cts`. The scenarios in `tests/rally-scenarios/` are run by the virtual board, and by the logic of the sketch where a
C++ compiler is present (`npm run test:rally:firmware`). The `…:electron` scripts in `package.json` drive the real app on a temporary profile. See
[BUILDING-FROM-SOURCE.md](BUILDING-FROM-SOURCE.md).
