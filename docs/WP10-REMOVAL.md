# WP10: taking the lap race out

**Steps A to G are done; H (leftovers) is not.** The text below is the plan as it was made and names files that are gone.
First made on `rally-home` (b96956f), by reading who names whose globals and `require`s; brought up to date on 23 December 2026 with
`rally-fix` 575b4d7, which holds rally-guard, rally-release, rally-database and rally-mic. In what was added since, a search for the globals and `require`s of the lap race
found no new reader: Practice, the service card on the phone, the Library and the microphone use the rally's own files. **Section 7 says which steps can start while other branches are open.**
It follows UI-SPEC WP10; the four game systems (fuel, tyres, damage, weather) were listed file by file in the open points ("WP8 step 4", in the history of `docs/RALLY-TODO.md`), and only get their place in the order here.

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
| `pluginpackage.ts`, `pluginrulehost.ts`, `pluginworker.js` | `ruleplugin.ts` | See section 2, after the merge of `rally-plugins` |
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

- **`rally-guard.ts`, `mic-permission.ts`, `renderer/practice/*`, `phonecard.ts`, `hall/serviceask.ts`:** Rally. In `main.ts` only the lap half of `isRacing` (`live.dyn`) goes; `rallyHub.timing()`
  and every question to `rallyGuard` stay, and so does the setting `rallyAwake`. With `race:awake` goes only the lap race's own blocker.

**Plugins: decided on `rally-plugins`, which is not joined yet.** Both kinds get a second interface for a rally: displays from the rally frame (`rallyplugins.ts`), rules as a plan
of formulas kept in the rulebook (`rally/ruling.ts`). So the pages, the worker and the host stay. What goes is the first interface: `ruleplugin.ts` and its branch in `pluginpackage.ts`,
`pluginworker.js` and `pluginrulehost.ts`, `state.rulePlugins` in `database.ts`, the lap snapshot in `plugindisplay.ts` (`S.eng`) and `live.pluginDisplayState` in `race.ts`. A plugin made for it must then be refused
with a message. `docs/PLUGIN-RULES.md` was removed with the release work and comes back, rewritten, with that branch.

**Protections that only looked at the lap race: done** (24f64c8 and rally-guard). An open rally refuses a restore, an import, changes of packs and plugins, another timing device, its own
deletion and loading the page again; closing the app asks; the computer stays awake.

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

**Help:** done with rally-help. The articles of the lap race are gone; `recordbook`, `statistics`, `results` and `director` still exist and are about the rally: they stay. What is left is a search for
words ("Race screen", "Live Race") on the Performance page and the plugins page.

## 4. Tests and Electron checks

There are 357 test files; none of those added since the plan was made loads a lap-race module. By the files they load:

- **Only lap race, go with their module (44):** `auditrepairs`, `championshipwords`, `comparedist`, `damage`, `damageengine`, `dashboard-read`, `engine-review-fixes`, `engine`, `entryclasses`, `finals`, `finishdesk`, `fuelrewrite`, `heats`, `heattime`, `homestats`, `lanecheck`, `mandatory`, `pace-wear-owner`, `penaltyrewrite`, `penaltyui`, `pithold`, `raceclassdelete`, `racedeck`, `racesetuprewrite`, `raceupdates`, `racing-review-fixes`, `review-engine`, `review-race`, `rotation`, `rotationboard`, `rotationdrag`, `rotationwords`, `scoring`, `season-read`, `season`, `setupwords`, `stats`, `systemsaudit`, `systemwords`, `teamraces`, `tyresets`, `tyretemperature`, `tyrewear`, `tyrewearengine`. Read `auditrepairs`, `raceclassdelete`, `raceupdates` and `systemsaudit` first: their names say more than one subject.
- **Load the whole page with `race.js` (17):** `boxscreen`, `carfailuresscreen`, `championshipscreen`, `champpointsscreen`, `damagescreen`, `distancescreen`, `heatresume`, `lanecardsscreen`, `live`, `perfscreen`, `racefolders`, `rotationscreen`, `seasonscreen`, `startcard`, `teamsscreen`, `tyrewearscreen`, `weatherscreen`. All about lap-race screens; `perfscreen` has parts about the page in general.
- **`screens`** loads everything and tests both. Split it before step D.
- **About 110 mixed tests.** The largest: `help`, `auditfixes`, `multiclass`, `virtualrival`, `lanecards`, `qol`, `ds-review-fixes`, `finalizereview`, `teams`, `package`, `widgetdesign`, `interface`. They test a kept file with the lap engine as the source of numbers; give those a rally frame (`rallysample.ts`) or a plain object.
- **`rally-rng`** compares the shuffle with the one in `heats.ts`. Keep the expected numbers in the test itself.

Electron checks (`tools/qa`, with their lines in `package.json`):
- **Go:** `comparison-rows`, `custom-tyres`, `tyre-styles`, `tyre-repairs`, `fuel-colours`, `results-followup`, `regression-repairs`, `race-screen-perf`, `home-history-*`, `setup-history-benchmark`, `car-statistics-benchmark`: the list `LAP_RACE` of `tools/qa/checks.cts`, with the reasons.
- **Need another source of numbers:** none any more; `ds-timing` times a stage run with every DS model. (`chart-styles`, `chart-editor`, `lane-styles`, `lap-highlights` and `widget-audit` draw from the rally now; `npm run test:electron` runs every kept check and replaces `test:release:electron`.)
- **`plugin-display`, `plugin-rules`:** rewritten for a rally.
- **`live-screens`** checks `#live` in one part: take that part out with step C.
- **`media-read-benchmark`, `sqlite-copy-scale`, `sqlite-volume*`, `sqlite-write-scale`** fill a database with sessions: give them rally runs in step F. (`sqlite-copy`, `startup` and `shots` have rally data now.)

## 5. The order

After every step: build, typecheck, eslint, the full suite, and `home`, `hall-control`, `live-screens`, `rally-smoke`, `database-actions`, `rally-guard`, `leave-pages` (every page opened and left), `practice`, `rally-night` and `help`. One commit per step or smaller. A test goes in the same commit as the code it tests, never earlier.

**A. Cut the ties, remove nothing.** Each is a commit of its own and leaves the lap race working.
1. Done: the protections look at a rally as well (rally-guard).
2. Done: `homeBackupFailed` to Home; the lights of the main bar without `homestats`.
3. Done: `fmtTime`, `averageLaps`, `Distance.text`, `Stats.fmtMs`, `fmtDist`, `lapLength` to a small file without a race; the old names point to it.
4. Done: `widgetpreview.ts` and the tests of kept widgets on the rally sample.
5. Done: The voice without `eng`: what watches a lap race to a file of its own.
6. Done: `homegrid.ts`: places here, lap cards to `homecards.ts`.
7. Done: `screens.test` split into rally and lap race.
8. Done with the merge of `rally-plugins` (section 2); the first interface goes in step D.

**B. Close the last ways in. Done.** Find without races, race setups and systems; `raceWith`; help links; the page Lap race of the hardware; the notice on Live Screens; `renderSetup` out of `app.ts`. The code is still there and tested. From here nobody can start a lap race.

**C and D. The second screen, the old Home and the race screen. Done.** One commit for the two halves that belong together, because `race.ts` was the only sender to the channels of the second screen. Gone: `liveview`, `drivergrid`, `landing`, `homecards`, `race`, `racecontrol`, `racedeck`, `lanecards`, `penaltyui`, `adjustui`, `review`, `raceover`, `resultsview`, `pitsensors`, `sensortest`, `gridslot`; `#racehost` and its tab, the race strip, `live:*`, `/api/live`, `resume:*`, `race:awake`, `results:rescue`. An old address with `#live` opens the rally pages. A live screen of the page Home has `livehome.ts` and `livenext.ts` instead.
Left standing on purpose:
- `racereport.ts`: `report.ts` prints the QR sheet and the club rules with its page and styles. Its lap part goes with the results in F.
- `session:save` of `main.ts` and `preload.js`: the storage tests write old sessions with it. F.
- `homestats`, `liveshare`, `racecalls`, `racecheck`, `livegrid`, `homegrid`, `adjustpad`: read by kept code or by E.
- Without a test until E takes them out: the lap engine, sectors, tyres, damage, Multi-Class and Virtual Rival in their lap form. Their tests drove the race screen.

**E. The setup pages and the engine.**
1. The pages: `renderSetup`, `rotation*`, `championship*`, `champpoints`, `multiclassui`, `virtualrivalui`, `setupwords`, `systemwords`, `systemsheet`, and the forms of those entities in `database.ts`.
2. The lap widgets with `allinone`, `strategywidgets`, `sectors`, `widgetcards`. A test first: a saved layout with every removed kind opens, draws and saves.
3. WP8 step 4: the four game systems and their entities, in the order given there. `schema.ts` and `ORDER` of `transfer.ts` in one commit; the fuel conversion in `ensure` of `db.ts` in the same one, or a database with an old race setup does not open.
4. `engine*`, `heats`, `levers`, `estimates`, `pithold`, `racelimit`, `distance`, `multiclass`, `virtualrival`, `season`, `stats`, and `ruleplugin` with the first plugin interface.

**F. The storage. Done.** Nothing reads or writes a race or a lap: `sessions` and `laps` are out of the schema, and `history-read`, `driver-progress`, `renderer/stats`, `sqlite-history`, `sqlite-history-detail`, `sqlite-home` and `sqlite-lap-effects` are gone, with their channels in `main.ts` and `preload.js`.
- The rows stay in the file, in both kinds of backup and after a restore (`docs/STORAGE.md`, "A database with lap races"). The tables `history_*` and `home_*` stay in an old file and are not made in a new one.
- The mileage of a car keeps its laps: `sqlite-car-statistics.ts` keeps one sum per car and race. `tests/oldmileage.test.ts` proves it on the profile, the backup file and the backup folder of build ae2413e.
- `carStatisticsVersion` is 2 now, so that an earlier build makes its own sums again instead of reading ours. The format of the file is still 6: an earlier build opens it.
- Known limits: when all sums must be made again (a restore of a JSON backup, or an earlier build that had the file open), laps on a stage that was deleted count as laps, without metres. In the JSON storage of the tests it is always so.
- Left standing: the storage of an open lap race (`setRaceResume`, `race-resume.json`), because the storage tests and old files use it.

**G. The plain forms. Done.** The kinds of `rallyforms.ts` named in section 2, the fields of `events` and `rulebooks` in the form of `database.ts`, their part of `rallyschema.test`. This one depends on nothing and can go at any moment.

**H. Leftovers. Done.** Gone: the lap-race styles (`styles.css` is less than half of what it was; `allinone.css`, `raceoverthemes.css` and `eventwidgets.css` went), the lap states and values of rows and
custom widgets, the settings that nothing reads, the lap fields of the stage form, the pads of the race screen, four checks of `tools/qa`, and the types of the lap race with their files.

What stays, and why:
- **Rows and settings of an old database.** `sessions`, `laps`, the race setups and their systems, the values of the fields that left a form, and the old settings stay in the file and in every backup, so an earlier build
  can still read them (`sqlite-store.ts`, `db.ts`, `server.ts` keeps `heatEdits` and `assignments` from the phones). `transferui.ts` has the words for them, to say what an import leaves out.
- **The mileage of a car:** `car-statistics.ts`, `sqlite-car-statistics.ts`, `lapfacts.ts` and the type `LapFields` count the laps of an old database.
- **An open lap race** (`setRaceResume`, `race-resume.json`, the step in `sqlite-finalization.ts`): moving an old profile to SQLite carries it along.
- **Widgets of the lap race in a saved layout:** their names and sizes in `widgets.ts`, the box "not in Rally" in `editor.ts`, nothing on a screen (`canvas.ts`, `widgetview.ts`). Also Live Track, a kind of chart
  that can only be opened and changed into another (`chartextras.ts`), and its fields in `ChartCar`.
- **Refusals with a message:** `pluginpackage.ts` (a plugin for a lap race) and `contentpacks.ts` (a layout with such a widget).
- **Names that are only names:** the entity `tracks` for the stages, `raceclasses`, the test files with "race" in their name, words in comments that explain where something came from.
- **Loops of a rally:** laps of a stage (`laps` of a stage, `lapLength`, the laps of the mileage) are the rally's own.
- **Performance report** (`perf.ts`, `perfui.ts`): it measures the hall, Hall Control and every live screen now (`screenmeter.ts`), with the worst since the rally was opened and a row every 30 seconds. Out: "Screen updates",
  "Where a screen update spends its time", the Delta Timer badges, the line under the race tools and "Race save". The count of the race save itself (`resumeStats` in `db.ts`) stays with the open lap race above.

## 6. The questions, answered by the coordinator

1. The first plugin interface goes completely; a plugin made for it is refused with a message.
2. **Widgets of the lap race in a saved layout:** in the editor a box with the name and "not in Rally" that can be taken out; on a live screen, a phone and in Hall Control nothing.
   Opening and saving never drops one. Done (`notInRally` in `editor.ts`, `mount` in `widgetview.ts`, `tests/oldwidgets.test.ts`, `test:old-widgets:electron`). When E.2 takes the
   kinds out of `widgets.ts`, their type, name and size must stay in a short list: without it such a widget is kept on saving, but there is no box to take out.
3. **A live screen with the page "home"** before a rally: the name of the rally, its start time and the countdown in the look of the Home page; without a planned rally the club name
   and the logo. Belongs to step C (`liveshow.ts`).

## 7. What is still open on other branches

As it was on 23 December 2026: what each branch has changed against `rally-fix` 575b4d7, with the files not committed yet in its folder. Look again before a step starts:
`git diff --stat rally-fix...<branch>` and `git status` in its folder.

| Branch | Files that this plan touches |
| --- | --- |
| `rally-live` | `renderer/liveshow.ts`, `rallywidgets.ts` |
| `rally-plugins` | `main.ts`, `pluginpackage.ts`, `pluginrulehost.ts`, `pluginworker.js`, `pluginipc.ts`, `pluginruntime.ts`; `renderer/`: `pluginpages.ts`, `pluginsui.ts`, `plugindisplay.ts`, `livescreens.ts`, `rallyadapt.ts`, `rallywidgets.ts`, `help.ts`, `index.html`, `settingsindex.js`, `hall/runreview.ts`; `types/shared/settings.d.ts` |
| `rally-faults` | `main.ts`, `auto-backup.ts`, `backup.ts`, `backup-index.ts`; `renderer/`: `mainbar.ts`, `home/homepage.ts`, `home/rallyfind.ts`, `transferui.ts`, `help.ts`, `styles.css`, `hall/runreview.ts` |
| `rally-lists` | `catalogue-read.ts`, `sqlite-catalogue.ts`; `renderer/`: `home/homepage.ts`, `database/manager.ts`, `database/catalogue.ts`, `library/librarypages.ts` |

The next step is C.

`tests/suite.cts`, `tools/formatted.json` and `package.json` are changed by almost every branch: a conflict there is a line in a list. The best start is A.3 to A.7 and G. B begins when
`rally-faults` and `rally-plugins` are joined, C when `rally-live` is as well.

## 8. Tyres, fuel and statistics of a car: what the rally still uses (the list for D and E)

Looked up on 23 December 2026 in the checks under `LAP_RACE` of `tools/qa/checks.cts` and in the tests of the lap race, against what `renderer/rally/`, `rallygame.ts`, `gamewidgets.ts`, `hall/service*.ts`,
`library/`, `practice/`, `home/` and `sqlite-rally.ts` read.

**In short:** the tyres, fuel, damage and weather of a rally are other code with tests of their own; nothing of the lap race's has to be kept for them. The statistics of a car are shared: keep `carstats.ts`,
`car-statistics.ts` and `sqlite-car-statistics.ts`, and rewrite their tests. Two small things are only tested by a lap-race test: the Timing Colours and the repair of the car totals.

### The checks in the real app

| Check | What the rally uses of it | What to do |
| --- | --- | --- |
| `custom-tyres`, `tyre-styles`, `tyre-repairs` (with `tyre-repairs-fixtures`), `fuel-colours` | Nothing. The widgets Tyre State and Fuel Load are `gamewidgets.ts` with the pictures of `gameart.ts`: the sheets `game…` of `rally-widgets`, and `game-rules`, `service` | Out with E.2 and E.3 |
| `comparison-rows` (and `run-comparison-rows`) | Nothing: race setups and their systems | Out with E.1 |
| `race-screen-perf`, `regression-repairs`, `results-followup` | Nothing: the race screen and its final check. `rally-4k`, `hall-control` and `results` look at the pages of a rally | Out with D |
| `home-history-app`, `home-history-scale`, `setup-history-benchmark` | Nothing: the sums of saved lap races | Out with F.1 and F.2 |
| `car-statistics-benchmark` | `carStatistics` is kept, but this measures only its sums over laps. The rally's part (`carDriven` in `sqlite-rally.ts`) reads the runs of a car by the index `rally_run_car`: with 300 rallies 0.1 ms, 2.1 ms without | Out with F.2. `library-electron.cts` opens the form of a car in a large club |

### The tests

| Test | Keep | What to do |
| --- | --- | --- |
| `tyretemperature`, `tyrewear`, `tyrewearengine`, `tyresets`, `tyrestyles`, `tyrerepairs`, `tyrewidgets`, `customtyres`, `tyrecalls`, `pace-wear-owner`, `fuelrewrite`, `fuelstyles`, `weather`, `weatherwidgets`, `damage`, `damageengine`, `damagewidgets`, `carfailures`, `carfailures2`, and the four `…screen` tests | Nothing about the game systems: `rally-tyres`, `rally-fuel`, `rally-service`, `rallygame`, `gamewidgets`, `servicecard`, `phoneservice` test those of the rally | Out with E.2 and E.3. The calls of the groups Tyre wear, Weather, Damage and Car Failures leave `audiocalls.ts` with them; `rallycalls.ts` has its own |
| `strategywidgets` | Nothing: neither `fuelrange` nor `gapnext` is a widget of a rally (`KINDS` in `rallyadapt.ts`). `docs/RALLY-TODO.md` says that the part of `gapnext` stays; that is only so if a rally gets that widget | Out with E.2 |
| `sectortimes` (not in the suite) | Its last test: a widget's own Timing Colours (`tcSource`, `frame.ts`). `rallyadapt.ts` reads them for the splits, and no other test does | Moved to `tests/timingcolours.test.ts`; the rest goes in D |
| `carstats` | Laps driven, laps since the service, the interval, `status`, `note`, `afterService`, `servicesOf`, `dueList`: the garage, My Garage, the database form and `sqlite-rally.ts` (`countLaps`) use them | Stays. Out in F: `mileage` and `details` over a list of laps, with `libs()` (`stats.ts`, `homestats.ts`) |
| `history-read` | The totals of a car: a damaged or missing `car_stat_totals` is made again, a failed write leaves them as they were | Rewrite those cases with rally runs in F.2; `sqlite-rally.test.ts` has the sums, but not the repair |
| `stats`, `homestats` | `lapLength` (`car-statistics.ts`) and `HomeStats.mileage` (through `carstats.ts`) | Go when the two readers above are cut |
| `transfer`, `customtyres` | The export of a car with its own tyres (`tyresFor`, `tyreCompound`) is lap race only | Out with E.3: `tyresFor` in `transfer.ts` and `sqlite-bulk.ts` |

### Fields and pages that change with it

- **Fields of a car** that no page or rule of a rally reads: `tyreCompound`, `damageFactor`, `failureFactor`. The Library already leaves them out (`librarypages.ts`, `NOT`). The values stay in the row.
- **The statistics of a car in its form** (`database/carstats.ts`): done before F. Rallies, stage runs, rally wins, class wins, stage wins, deslots (the notes of the marshal) and the best time per stage come from the book of the library
  (`library/librarybook.ts`), the same figures as its record card and Statistics; Fastest Lap Ever is gone. Of `carStatistics` the form reads only `mileage`, `mileageSince`, `lastDriven` and `sessions`: these stay, with `withRally`, `carDriven`
  and the index `rally_run_car`. `wins`, `deslots`, `fastest` and `tracks` can go in F with `history_wins` in `sqlite-car-statistics.ts`, `CarStats.details` once `statisticsview.ts` is gone, and `deslotTime` of a stage. The laps an old
  profile has from lap races are in the mileage now (`tests/carfigures.test.ts`, `tests/olddatabase.test.ts`): keep that sum, or write it down once, before the laps are no longer read.
- **Picture sets** of the kinds Tyres, Weather and Fuel: only widgets of the lap race draw them. The sets themselves (`imagesets`) stay for the other kinds.
- **The import page** already names what it leaves out (`leftOut` in `transfer.ts`, the words in `TR_LEFT` of `transferui.ts`): when an entity leaves `ORDER` nothing more is needed there. A content pack does the
  same (`leftOf` in `contentpacks.ts`), but a pack with a layout that holds a removed widget is refused ("Unsupported widget type"): for E.2.

### What happens to a database with rows of the lap race

What an older database keeps, for [STORAGE.md](STORAGE.md) (tried on a copy: the four entities taken out of the schema in memory, one row of each and a race setup that points to one)

| What | Result |
| --- | --- |
| Open the JSON database and save it | works; the rows stay in the file, no page shows them |
| Move that JSON database to SQLite | works |
| Open a SQLite database that has them, write, open again | works; the rows stay in `records` |
| Check a backup that has them | accepted; they are not counted |
| Import an export file, entity also out of `ORDER` | works; the rows are left out and the setup's link becomes empty |
| Import an export file, entity still in `ORDER` | **stops with an error** (`d[e].length` of undefined in `apply`): `schema.ts` and `ORDER` must change in the same commit |
| Import an export file with only such rows | refused: "The file has nothing to import." Better: say that Rally no longer has these systems |
| A race setup with its own fuel settings (before fuel rules) | **the database does not open** (`d.fuelrules.push` in `db.ts` `ensure`): take that conversion out in the same commit |

- **Content packs** with such an entity: solved. The rest comes in, and the page names what is left out (`contentpacks.ts` `leftOf`).
- Not tried: restoring a backup in the app itself, and a saved layout that has one of the removed widgets. Both need a test.
- Nothing should be deleted: the rows do no harm, and an older version can still read them. Keep the cases of this table as a test (`tests/oldsystems.test.ts`).
