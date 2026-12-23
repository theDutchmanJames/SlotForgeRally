# WP10: taking the lap race out

A plan. Nothing is removed yet. Made on the code of `rally-home` after the merge of rally-live (096bfd3), by reading who names whose globals and `require`s.
It follows UI-SPEC WP10; the four game systems (fuel, tyres, damage, weather) are listed file by file in `docs/RALLY-TODO.md`, "WP8 step 4", and only get their place in the order here.
Not tried: no step was carried out, so the test lists are what the tests load, not what was seen to fail.

## 1. What stands between Rally and the removal

These files of Rally still read a lap-race file. Each has to be cut (section 5, step A) before its lap file can go.

| Stays | Reads from the lap race | What to do first |
| --- | --- | --- |
| `timing.ts` (draws every widget; `rallyadapt.ts`, `rows.ts`, `canvas.ts`, `editor.ts` need it) | `engine` (`fmtTime` 39 times, `averageLaps`, `goodLaps`), `allinone`, `widgetcards`, `strategywidgets`, `weatherwidgets`, `tyrewidgets`, `tyrewear`, `damage`, `failures`, `estimates`, `distance`, `sectors`, `multiclass`, `boardorder` | Move `fmtTime` out of `engine/basics.ts` (UI-SPEC says it has moved; it has not). Split `content()`: what `rallyadapt.ts` hands back to it stays, the lap branches go |
| `widgets.ts` (the registry), `contentpacks.ts` through it | `engine` (`fmtTime`), `weatherwidgets`, `tyrewidgets`, `distance`, `allinone`, `strategywidgets`, `boardorder` | Take the lap kinds out of `REGISTRY` with their modules. An old layout keeps such a widget: it must draw as "not in Rally", not throw |
| `widgetpreview.ts` (the preview in the widget editor) | `engine.createRace`, `liveshare.makeShared`, `damage`, `tyrewear`, `weather`, `multiclass` | Preview from `rallysample.ts` only |
| `delta.ts`, `rows.ts`, `chartextras.ts` | `engine.averageLaps`; `multiclass`; `virtualrival` | Drop the lap branch |
| `announcer.ts`, `sound.ts`, `audiocalls.ts` (the voice: `rallycalls.ts` uses `speakTime`, `speakGap`, the call list and `Sound.say`) | `engine`, `weather`, `tyrewear`, `multiclass`, `virtualrival` | Keep the voice, the sets and the lists; take out what watches a lap race (`eng`) and the calls with `lap: true` |
| `editor.ts` (Customization) | `renderSetup` and the editors `rotationui`, `championshipui`, `multiclassui`, `virtualrivalui`; `raceover`, `resultsview`, `allinone`, `weatherwidgets` | Take out `renderSetup`, `SETUP_*`, `lapCards`. **Keep** `PRESETS`, `clone`, `draftUndo`, `pitBoard`: other editors use them |
| `database.ts`, `database/*` (the form of stages, cars, drivers, teams) | `engine.fuelConfig`, `setupwords`, `systemwords`, `virtualrival`, `tyrewear`, `failures`, `damage`, `temperatureeditor`, `distance`, `homeAvatarCache`, `stats` | Take out the forms of the lap entities first; then `Distance.text` and `Stats.fmtMs`/`fmtDist` move to a small file |
| `mainbar.ts` | `homestats.chips`, `homeBackupFailed` (declared in `landing.ts`), `Champ`, `ChampPts`, `champView`, `SETUP_HERO/GROUPS`, `raceActive`, `raceWith` | Lights: `RaceCheck.build({ rally })` only. Find: without races, race setups and systems |
| `home/homepage.ts` | **assigns `homeBackupFailed`, which is declared in `landing.ts`** | Declare it in Home or in the main bar first. The page runs without strict mode, so nothing would stop: the assignment makes a global by accident |
| `home/homecatalogue.ts` | `homegrid.ts` (places and widths of cards), which reads `livegrid.ts` | Keep both; take out its own lap cards and its `DEFAULT` |
| `racecheck.ts` | nothing | Keep the `rally` branch; take out the lap checks |
| `liveshow.ts` | `renderHome` (`landing.ts`), for a page "home" on a live screen | Another picture before the rally, or no page |
| `livescreens.ts` | `raceKept`, `api.liveOpen` (the notice "A lap race is on") | Take the notice out |
| `runreview.ts`, `padui.ts` | `adjustpad.ts` (`padSeconds`: the penalty steps); `padui.ts` also `lanecards.ts` | Keep `adjustpad.ts` with the group `time` only |
| `hwdeskview.ts` | `sensortest.ts` (the old Lane Check), `Hardware.timingChosen` | Rally tests with `stagetest.ts`; take out the page Lap race and the live lanes |
| `app.ts` | `renderRace`, `raceKept`, `showRace`, `LiveView`, `renderHome`, `renderSetup`, `chooseTiming` | Take out with the pages |
| `hall/hallpeople.ts`, `results/`, `setup/`, `library/`, `rally/` | nothing | – |
| `carstats.ts` (`sqlite-rally.ts`, service of a car) | `stats.ts`, `homestats.ts` | Move the few helpers it uses |
| `scoring.ts` | nothing: its `Champ` is the rally one | – |
| `schema.ts`, `server.ts` | `weather.TYRES`, `tyrewear` defaults | Go with the four entities (WP8 step 4) |
| `db.ts`, `transfer.ts` | `racelimit.ts` (race setups) | Go with `racesetups` |
| `pluginpackage.ts`, `pluginrulehost.ts` | `ruleplugin.ts` | See section 2 |
| `main.ts`, `preload.js`, `server.ts` | `liveshare.ts`, the `live:*` channels, `resume:*`, `session:*` | See section 3 |

## 2. What must stay, although it looks like the lap race

- **`trackmate.ts`, `tmmonitor.ts`, `trackmatesim.ts`, `dstiming.ts`, `dsprotocol.ts`, `dssim.ts`, `dsui.ts`, `hardware.ts`, `hardwareui.ts`, and `lapboxes.ts`.** They time stages: `halldevices.ts` makes the Trackmate and the DS a source through `LapBoxes`. Only the lap choice goes (`Hardware.timingChosen`, `Devices.lapSource`, `timingHw`).
- **`timing.ts`, `widgets.ts`, `rows.ts`, `frame.ts`, `canvas.ts`, `delta.ts`, `chartwidgets.ts`, `chartextras.ts`, `widget*.ts`, `laphighlights.ts`.** The kept widgets of a rally are drawn by them (`rallyadapt.ts`), with `widgetthemes.ts` for every theme.
- **`eventwidgets.ts`, `boardorder.ts`:** `timing.ts` and `widgets.ts` read them. Look widget by widget at what a rally still offers (`rallyadapt.ts` `KINDS`) before taking a kind out.
- **`announcer.ts`, `sound.ts`, `audiocalls.ts`, the audio editors:** the commentary of a rally.
- **`homegrid.ts`** with **`livegrid.ts`** (places), **`adjustpad.ts`** (penalty steps), **`racecheck.ts`** (Status Lights), **`report.ts`** (`qrHtml`, `rulesHtml`, `CREDIT`), **`webapi.ts`** (the phones on `#rally`), **`carstats.ts`** (service of a car).
- **`rallyforms.ts`:** the Stage page (`librarystages.ts`), the rulebook editor (`ruleHtml`, `ruleSet`) and the car form (setups) use it. Only the kinds of the plain forms of a rally and a rulebook go: `rallystages`, `rallyclasses`, `rallyentries`, `rallyplan`, `rallypower`, `rallystart` and, if no other field has them, `rallyrule`, `rallystate`.
- **`rally/championship.ts`, `rally/rotation.ts`, `rally/systems/*`:** the rally engine. The files with the same names one folder up are the lap race.
- **Entities `tracks` (= stages), `drivers`, `slotcars`, `teams`, `raceclasses`, `championships`, `carmakers`, `layouts`, `audiosets`, `imagesets`.** A championship keeps `rounds[].event` and `rounds[].scores`; only the sessions of its rounds go.
- **`emptycard.ts`, `undo.ts`, `formui.ts`, `railform.ts`:** used by the database and the editors. (`profiles.ts` has no reader in the app any more, only its test: look at it in step H.)
- **`sqlite-finalization.ts`** only serves `session:save`, but it is a step in the format of the database file. Leave the table and the step; stop writing to it.

**Plugins need a decision first.**
- *Display plugins* get their values from the lap race: `pluginpages.ts` reads `live.pluginDisplayState`, `plugindisplay.ts` makes lanes and laps of `S.eng`. In a rally their widgets show a dash. Either give them a rally state (a new version of the interface, `docs/PLUGIN-DISPLAYS.md`) or hide them. With `race.ts` gone and nothing done, the page still opens and never has a value.
- *Rule plugins* are only called by `engine.ts` and `race.ts`. Without a rally hook the whole feature goes: `ruleplugin.ts`, `pluginrulehost.ts`, help topic `pluginrules`, `docs/PLUGIN-RULES.md`, the check in `pluginpackage.ts`.

**Protections that only look at the lap race.** Found while reading, not tried in the app. They matter now, not only at the removal:
- `main.ts` asks `live.dyn.phase` before it lets the app import, restore a backup, change content packs or plugins (`isRacing`, three times), make an automatic backup (`busy`) or change `timingHw`. I found no such check for a rally: in Hall Control a restore would not be refused. `rallyHub.eventId()` is there in `main.ts` and can answer it.
- `race:awake` (no sleep while a race is on) is only called by `race.ts`. For a rally the computer is kept awake only while a live screen with "keep awake" is open; with the main window alone it can go to sleep.

## 3. What only serves the lap race

**Engine and race screen**

| File | Still read by |
| --- | --- |
| `race.ts` | `app.ts`, `mainbar.ts`, `pluginpages.ts` (its global `live`) |
| `engine.ts`, `engine/basics.ts`, `engine/heats.ts`, `engine/solo.ts`, `heats.ts` | section 1; `solo` also `landing`, `liveview`, `report`, `database/results` |
| `racecontrol.ts`, `racedeck.ts`, `lanecards.ts`, `penaltyui.ts`, `adjustui.ts`, `review.ts`, `pitsensors.ts`, `pithold.ts` | `race`, `liveview`, `engine`; `lanecards` also `padui` |
| `levers.ts`, `estimates.ts` | `engine`; `race`, `timing`, `strategywidgets` |
| `racelimit.ts`, `distance.ts`, `sectors.ts`, `season.ts` | section 1; `season-read.ts` |
| `raceover.ts`, `resultsview.ts`, `racereport.ts`, the lap parts of `report.ts` | `race`, `liveview`, `editor` |

**The old Race Setup pages:** `renderSetup` (`editor.ts`), `rotationui.ts`, `rotationwords.ts`, `rotationdrag.ts`, `rotation.ts`, `championshipui.ts`, `championshipwords.ts`, `championship.ts`, `champpoints.ts`, `multiclassui.ts`, `multiclass.ts`, `virtualrivalui.ts`, `virtualrival.ts`, `setupwords.ts`, `systemwords.ts`, `systemsheet.ts`. No tab leads there; Find and help links still do.

**The old Home:** `landing.ts`, `homecards.ts`, `homestats.ts`, the card list of `homegrid.ts`. Read by `app.ts` (only when `HomePage` is not loaded), `liveshow.ts` and the second screen.

**The second screen `#live`:** `liveview.ts`, `drivergrid.ts`, `liveshare.ts` (`livegrid.ts` stays, for Home), the branch `#live` in `app.ts`, `live:open` with `openRace` (`livewindows.ts`), `live:static/push/get/command/resync/closed`, `home:changed`, `/api/live` and the lap commands of `/api/command` in `server.ts`, `onLive*` in `webapi.ts`. **Not** `#live=<id>`, `live:fullscreen`, `screens:*`, `rally:live*`: those are the live screens of a rally.

**Lap results in the Database:** `database/results.ts`, `recordbookview.ts`, `statisticsview.ts`, `recordbook.ts`, `clubstats.ts`, `driverprogress.ts`. `database/viewer.ts` opens the statistics and the progress of a driver: take those two buttons out first.

**The game systems of the lap race:** see "WP8 step 4".

**Storage:** entities `racesetups`, `rotationsetups`, `penaltysystems`, `multiclasssystems`, `virtualrivalsystems`, `sessions`, `laps`; `race-read.ts`, `season-read.ts`, `setup-history-read.ts`, `driver-progress.ts`, `dashboard-read.ts`, `history-read.ts`, `sqlite-home.ts`, `sqlite-history*.ts`, `sqlite-lap-effects.ts`, `sqlite-dashboard.ts` (lap parts), the lap parts of `car-statistics.ts` and `sqlite-car-statistics.ts` (the rally adds its own metres there: **keep the files**), `record-cascades.ts`, `sqlite-bulk.ts`, `transfer.ts`, `backup-index.ts`; channels `session:*`, `resume:*`, `race:*`, `db:home-*`, `db:history-*`.

**Settings:** `timingHw`, `raceEstimates`, `padLaps`, `padPoints`, `padDamage`, `padChamp`, `padLayout` (`padSeconds` stays), `lastSetupId`, `champId`, `champTag`, `tyreStints`, `tyreWornRed`. **`homeGrid` stays:** the rally Home keeps its cards there. Check each in `types/shared/settings.d.ts`; the settings search is made again with `tools/settings-index`.

**Help:** `multiclass`, `classlabels`, `classpoints`, `virtualrivals`, `rivalracing`, `recordbook`, `statistics`, `results`, `setups`, `setupwords`, `types`, `distance`, `comparedist`, `heatraces`, `solo`, `heatplan`, `rotation`, `systemforms`, `systemformsmore`, `heatresults`, `heatfinals`, `totaltime`, `start`, `screen`, `director`, `lanecards`, `penaltytiers`, `championships`, `championshippoints`, `strategywidgets`, `pitwidgets`, `sectortimes`, `live`, `driverstats`, and the game topics of WP8 step 4. Read each one first: some explain a widget that stays.

## 4. Tests and Electron checks

There are 350 test files. By the files they load:

- **Only lap race, go with their module (44):** `auditrepairs`, `championshipwords`, `comparedist`, `damage`, `damageengine`, `dashboard-read`, `engine-review-fixes`, `engine`, `entryclasses`, `finals`, `finishdesk`, `fuelrewrite`, `heats`, `heattime`, `homestats`, `lanecheck`, `mandatory`, `pace-wear-owner`, `penaltyrewrite`, `penaltyui`, `pithold`, `raceclassdelete`, `racedeck`, `racesetuprewrite`, `raceupdates`, `racing-review-fixes`, `review-engine`, `review-race`, `rotation`, `rotationboard`, `rotationdrag`, `rotationwords`, `scoring`, `season-read`, `season`, `setupwords`, `stats`, `systemsaudit`, `systemwords`, `teamraces`, `tyresets`, `tyretemperature`, `tyrewear`, `tyrewearengine`. Read `auditrepairs`, `raceclassdelete`, `raceupdates` and `systemsaudit` first: their names say more than one subject.
- **Load the whole page with `race.js` (17):** `boxscreen`, `carfailuresscreen`, `championshipscreen`, `champpointsscreen`, `damagescreen`, `distancescreen`, `heatresume`, `lanecardsscreen`, `live`, `perfscreen`, `racefolders`, `rotationscreen`, `seasonscreen`, `startcard`, `teamsscreen`, `tyrewearscreen`, `weatherscreen`. All about lap-race screens; `perfscreen` has parts about the page in general.
- **`screens`** loads everything and tests both. Split it before step D.
- **About 110 mixed tests.** The largest: `help`, `auditfixes`, `multiclass`, `virtualrival`, `lanecards`, `qol`, `ds-review-fixes`, `finalizereview`, `teams`, `package`, `widgetdesign`, `interface`. They test a kept file with the lap engine as the source of numbers; give those a rally frame (`rallysample.ts`) or a plain object.
- **`rally-rng`** compares the shuffle with the one in `heats.ts`. Keep the expected numbers in the test itself.

Electron checks (`tools/qa`, with their lines in `package.json`):
- **Go:** `comparison-rows`, `custom-tyres`, `tyre-styles`, `tyre-repairs`, `fuel-colours`, `results-followup`, `home-history-*`, `setup-history-benchmark`, and `plugin-rules` when rule plugins go.
- **Need another source of numbers** (they use `RaceEngine` or `state.race`): `chart-styles`, `chart-editor`, `lane-styles`, `lap-highlights`, `widget-audit`, `regression-repairs`, `race-screen-perf`, `ds-timing`, `plugin-display`, and `test:release:electron`, which runs several of them.
- **`live-screens`** checks `#live` in one part: take that part out with step C.
- **`media-read-benchmark`, `sqlite-*`, `startup`, `car-statistics-benchmark`, `mockup-shots`** fill a database with sessions: give them rally runs in step F.

## 5. The order

After every step: build, typecheck, eslint, the full suite, and `home`, `hall-control`, `live-screens`, `rally-smoke`, `database-actions`. One commit per step or smaller. A test goes in the same commit as the code it tests, never earlier.

**A. Cut the ties, remove nothing.** Each is a commit of its own and leaves the lap race working.
1. The two protections of section 2 look at a rally as well.
2. `homeBackupFailed` to Home; the lights of the main bar without `homestats`.
3. `fmtTime`, `averageLaps`, `Distance.text`, `Stats.fmtMs`, `fmtDist`, `lapLength` to a small file without a race; the old names point to it.
4. `widgetpreview.ts` and the tests of kept widgets on the rally sample.
5. The voice without `eng`: what watches a lap race to a file of its own.
6. `homegrid.ts`: places here, lap cards to `homecards.ts`.
7. `screens.test` split into rally and lap race.
8. The decision about plugins, and what comes of it.

**B. Close the last ways in.** Find without races, race setups and systems; `raceWith`; help links; the page Lap race of the hardware; the notice on Live Screens; `renderSetup` out of `app.ts`. The code is still there and tested. From here nobody can start a lap race.

**C. The second screen and the old Home.** `#live`, `liveview`, `drivergrid`, the lap channels `live:*` of section 3, `/api/live`; then `landing`, `homecards`, `homestats` (storage reads it: move `weekStart`, `yearStart` first or do F.2 with it). `race.ts` still calls `LiveShare` and `HomeStats`: take those calls out here.

**D. The race screen.** `race.ts` with `racecontrol`, `racedeck`, `lanecards`, `penaltyui`, `adjustui`, `review`, `raceover`, `resultsview`, `racereport`, `pitsensors`, `sensortest`; `showRace`, `raceKept`, `#racehost` and the tab in `app.ts`; `resume:*`, `race:*`. The 17 screen tests go here.

**E. The setup pages and the engine.**
1. The pages: `renderSetup`, `rotation*`, `championship*`, `champpoints`, `multiclassui`, `virtualrivalui`, `setupwords`, `systemwords`, `systemsheet`, and the forms of those entities in `database.ts`.
2. The lap widgets with `allinone`, `strategywidgets`, `sectors`, `widgetcards`. A test first: a saved layout with every removed kind opens, draws and saves.
3. WP8 step 4: the four game systems and their entities, in the order given there. `schema.ts` and `ORDER` of `transfer.ts` in one commit; the fuel conversion in `ensure` of `db.ts` in the same one, or a database with an old race setup does not open.
4. `engine*`, `heats`, `levers`, `estimates`, `pithold`, `racelimit`, `distance`, `multiclass`, `virtualrival`, `season`, `stats`, and `ruleplugin` if decided.

**F. The storage, last.** By now nothing writes or reads a session.
1. `database/results`, `recordbookview`, `statisticsview`, `recordbook`, `clubstats`, `driverprogress`.
2. The reads (`history-read`, `race-read`, `dashboard-read`, `sqlite-home` and the others of section 3).
3. The entities of the lap race, as in E.3: schema, `ORDER`, `contentpacks.ts`, `record-cascades.ts`, types.
4. The tables. Leave the rows and the version steps of the database file alone; do not drop tables of a file that exists. Keep `tests/oldsystems.test.ts` (WP8 step 4) with a row of every removed entity: open, save, move to SQLite, check a backup.

**G. The plain forms.** The kinds of `rallyforms.ts` named in section 2, the fields of `events` and `rulebooks` in the form of `database.ts`, their part of `rallyschema.test`. This one depends on nothing and can go at any moment.

**H. Leftovers.** CSS (`raceclock.css`, `raceoverthemes.css`, parts of `allinone.css`, `statistics.css`, `styles.css`), icons, settings and their search, help, `types/`, `tools/formatted.json`, `tests/suite.cts`, `docs/TYRE-TEMPERATURE.md`, the `.d.ts` of the lap race (`types/shared/race.d.ts`, `systems.d.ts`: Rally may use parts). Then the grep of UI-SPEC: "Race Setup", "Live Race", "lap race".

## 6. Open questions for the user or the coordinator

1. **Plugins:** a rally interface for display plugins in 1.0, or hide them? Rule plugins out?
2. **Widgets of the lap race in a saved layout:** show an empty box with their name, or leave them out when the layout is opened?
3. **A live screen with the page "home"** before a rally: the name of the rally and its start time, or nothing?
