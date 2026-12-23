# SlotForge Rally: open points

What is not done, or was never tried. What is done is not listed here: the history of the repository has it. How the parts work: [ARCHITECTURE.md](ARCHITECTURE.md).

## Never tried on the real thing

- **The Rally board.** Everything ran on virtual boards, and the sketch was only compiled. Before a rally night: the safety checks of `firmware/SlotForgeRally/README.md`, a relay
  test with the track supply off, and pulling the USB plug (power off and the reds on within 2 seconds). To measure: the times of the beams against a signal generator, the green light
  against `CD`, the rate of the board's clock over 120 seconds, and no blip of a relay at power-up.
- **DS and Trackmate** in a rally: the code comes from SlotForge Timing, the rally around it was driven with simulated boxes only.
- **Screens by hand**: three real monitors (one pulled out and put back, with a restart in between), two phones, a smart TV as a browser screen, a hall full of phones on one Wi-Fi.
- **Recording a name** with a real microphone; on a Mac the system asks the person first.
- **macOS**: the packages were never built. **Linux**: only started in a container (see [DESKTOP-RELEASES.md](DESKTOP-RELEASES.md)).
- **The Windows installer** was built, but not run. The icon at 16 pixels should be looked at on a real taskbar.
- **A save that fails and a power cut** in the middle of a real evening. The app being killed during a run is tried by `npm run test:wrong-night:electron`.

## Limits people may meet

- **Nano and Uno**: the sketch fills 96 % and 92 % of their flash. A new function needs room first.
- **Port names**: a page cannot read which COM port a known device is on. After a start a device shows its USB numbers until its port is picked again.
- **Two devices with the same USB chip** (a DS and a Trackmate on FTDI cables) do not connect by themselves until one of them is there: a person says which is which.
- **The computer voice** cannot go to a speaker of its own. Sounds and recordings can.
- **Live Track** does not know the real shape of a stage: it draws the kind of stage, and estimates the place between two timing points from earlier runs. It would need a drawing in
  the Stage editor.
- **A split has no place in metres.** Practice places the splits by the pace of the ghost, and does not measure the difference with the ghost between two splits.
- **Two cars at once on a stage**: the widgets draw the busiest lane only. Being built on another branch; plugin widgets still get one lane after that (a change of Display API 2).
- **Picture sets** are not sent to phones and browser screens: those show the pictures of the Database.
- **Service cards that racers send** wait in memory: after a restart the racer sends the card again. Two phones that follow the same car write over each other.
- **"Undo last"** in the audit trail does not take back points that the Director gives in a championship: take those off where they were given.
- **Two windows on the same stored rally**: the last one to save wins, without a warning.
- **The diagnostics log** is in memory only, so it is empty after a crash.

## To decide

- **Plugins and content packs of SlotForge Timing** ask for a version of Timing, and Rally refuses them with a clear message. Should it take some of them later?
- **The licence** (section 5) names "race-screen layouts", "track designs" and drawings of track pieces, which Rally does not have. It gives rights that nobody can use, so it does no
  harm; the maker decides whether to change the text.
- **The old commits** carry an e-mail address of their author. Decide before the source is published.

## For who builds the app

- **`RELEASES_PUBLISHED`** in `main.ts` stays off until there is a first release.
- **`tools/qa/run-media-reads.cts`** needs a tag of SlotForge Timing that this repository does not have. **`tools/qa/layout-editor-performance.cts`** reads a layout from a real
  profile: give it a fixture before anyone uses it.
- **Names of documents in comments** (`SlotForgeRestyle.md`, `docs/typescript-plan.md` and some more) mean papers of SlotForge Timing that are not here.
- **Checks**: `tests/livewindows.test.ts`, `tests/rallynet.test.ts`, `tests/rallycut.test.ts`, `tests/livehost.test.ts`, `tests/hallpeople.test.ts`; in the real app `npm run build`, then `npm run test:live-screens:electron` (made-up monitors, server on 127.0.0.1).
- **To try by hand**: three real monitors (plug one out and in, a restart in between), two phones, a smart TV as a browser screen.
- **The screens of an event** are in its record (`events.screens`), so an export, a backup and another computer have them; which monitor each is on stays in the settings (`liveScreens`, a set per event, the newest 30). A changed copy of a ready-made layout does not come along by itself: elsewhere the ready-made one is shown.
- **The screens of a rulebook** (group `show`): its layout is for new screens beside a stage; screens that are there already stay as they are. The page also offers a standard set (hall TV + one clock per stage) and the screens of the last event.
- **Stage-side Clock in practice** shows the practice clock; the mockup has the words "Practice · lap 1 of 2" and the stage results at the right (WP5b, the layout).
- **Championship and personal bests** are not in the frame of the running hall yet. Names, avatars, teams, flags, make logos and car pictures are: `renderer/hall/hallpeople.ts` (one helper: `...HallPeople.source(event)` in `RallyFrame.create`, `HallPeople.photos` for the desks).
- **Plugins and content packs of SlotForge Timing** ask for Timing's version (1.99.2 and up); Rally is 0.1.0 and refuses them. Our own examples ask for 0.1.0 now. Rally keeps refusing them for now, with a clear message; whether it should take them later is a question for the user.
- **What a device on the network gets** is cut on the server (`rally-cut.ts`): the parts of the pages that are on, or what the layouts of a browser screen draw. A new widget, page or part of the frame goes in its tables (until then it is not sent); `tests/rallycut.test.ts` says so when it is missing. My car follows any car without a login, so while it is on the times and places of every car are sent; the network page says so. The rally game (fuel, tyres, damage, service, weather, and what they did to a time) goes to no phone page, and to a browser screen only for the widgets that draw it.
- **The lap race** still opens its old second screen (`api.liveOpen`, `#live`), offered on Live Screens while a lap race is on; `renderer/liveview.ts` goes with the lap engine (WP10).
- **A browser on `#live` before a lap race** has an empty Home until "Live Race pages" is pressed: the server gives browsers no `rotationsetups` (so since before WP6); on a profile without a track the second screen shows the setup guide. Both go with the lap race (WP10).
- **Load** (five running stages, three windows, seven phones, the computer kept at 100 % by other programs): in six runs of `live-screens-electron.cts` in a row, three of them beside the full test suite, no task of a live window worked longer than 40 ms by itself (40, 30, 29, 31, 30, 31; a window that opens or changes size counts too) and none of the main window longer than 30 ms; before, 40 to 83 ms. Most long tasks that still show up are the thread waiting for the processor. What cost the time was not the layout (that stays inside the widget) but the fonts: Inter has an axis for the optical size, so every letter size that is tried makes a font of its own. Now a live window gets a widget ready out of sight, in small parts spread over frames (`prepare` in `renderer/rallywidgets.ts`, `draw` in `renderer/liveshow.ts`), and draws it at the size that was found. Until then the old text or the old page stays on: a new page comes after 0.1 to 1.2 s on that busy computer. The check puts every ready-made layout on the hall screen, the podium with its awards too, and fails when a task works over 50 ms.
- **A live window that opens or changes size** takes its new sizes a few widgets per frame too (before: up to 171 ms in one task); until a widget is measured again its drawing is made larger or smaller as a picture. Its clocks go on in every frame, also on a page that is about to go and when a font comes in. `live-screens-electron.cts` checks both. The race screen in Hall Control works the same way, and so do the small pictures in the manager and the wide page on a tablet.
- **Start Lights, style "Original"**: the approved mockup has a dark holder and a glow behind the five round lights; the widget draws them flat (so since before the game systems). Picture: `outputs/rally-qa/WP6/rally-live3/mockup-start-lights.png`.
- **Never a search while a live window draws**: when the size of a widget is not known at that moment (its box has just changed, which the browser says only after the frame), it keeps its letters and is got ready again (`quickly` in `renderer/rallywidgets.ts`). The browser also forgets fonts that are on no page, the oldest first after some 250: the list of letters that were drawn keeps 150 fonts, and a widget that comes back draws its letters again. Both together cost up to 103 ms at a change of size.
- **Plugin widgets on a live window** are got ready in the same small parts (`preparePlugin` in `renderer/rallywidgets.ts`, `fitting` in `renderer/frame.ts`): the old text stays until the new one is ready, and answers that come faster than that skip to the newest. Four full ones on a page (24 values each, other words every half second) took 151 ms in one task and now take about 34; each is up to date some 0.2 s after its answer. `plugin-display-electron.cts` holds every page to 50 ms. The large parts of a full one (its copy, the first look, the drawing) are up to 20 ms each and cannot be cut further; they never share a frame.
- **Small cells on a phone** (about 180 × 85 px): the Standings Line keeps the numbers and the last gap, and the Results Wall the winner; Standings in Rows of Your Own shows the rows that fit at 16 px and then "and 14 more" (`rows.ts` fitRows). At the size of a whole phone screen every ready-made layout fits (pictures `7-phone-*`).

## Until the lap engine is out

<!-- after-lap-engine: this whole section goes when the branch that takes the lap engine out is merged. Table 5 then becomes a short part of STORAGE.md, and tests/oldsystems.test.ts names that -->

The app still carries the engine of the lap race of SlotForge Timing, without a page that opens it. It is taken out step by step, by the plan in [WP10-REMOVAL.md](WP10-REMOVAL.md).

- **Ambient sounds** know only the events of a lap race (a lap, the pits). Decide which of a rally start them, or take them out.
- **`package.json`** has test scripts with names of the lap race.

### WP8 step 4: the lap-race game files (a list, nothing is removed yet)

No file of the rally game reads any of these (`renderer/rally/systems`, `rallygame.ts`, `gamewidgets.ts`, `gameart.ts`, `hall/service*.ts`, `home/homegame.ts`, `setup/gamesection.ts`). They are read by the lap race and by its pages only, so most of them can only go together with it.

**1. Can go first, on their own**

| File | Still read by |
| --- | --- |
| `renderer/tyretemperature.ts` | `tyrewear.ts`; `index.html`; tests `tyretemperature`, `engineaudit`, `systemsaudit` |
| `renderer/temperatureeditor.ts` | `database.ts`, `database/fields.ts`; `index.html` |
| `docs/TYRE-TEMPERATURE.md`, help topic `tyretemperature` | links in the help |

**2. Go with the lap race** (or its wiring is cut first)

| File | Still read by |
| --- | --- |
| `tyrewear.ts` | `engine`, `race`, `racedeck`, `timing`, `allinone`, `audiocalls`, `lanecards`, `penaltyui`, `systemwords`, `tyreui`, `tyrewidgets`, `database.ts`, `database/tables.ts` |
| `tyreui.ts`, `weatherui.ts`, `damageui.ts` | `race`, `liveview` |
| `tyrewidgets.ts` | `timing`, `widgets` |
| `weather.ts` | `tyrewear`, `tyreui`, `tyrewidgets`, `weatherui`, `weatherwidgets`, `temperatureeditor`, `engine`, `race`, `racedeck`, `stats`, `announcer`, `audiocalls`, `lanecards`, `homecards`, `editor`, `systemwords`, `widgetpreview`, `database.ts`, `database/tables.ts` |
| `weatherwidgets.ts` (`WxW`) | `timing`, `widgets`, `tyrewidgets`, `editor`, `homecards` |
| `damage.ts` | `engine`, `engine/heats`, `race`, `timing`, `adjustui`, `lanecards`, `systemwords`, `widgetcards`, `damageui`, `database.ts` |
| `failures.ts` | `engine`, `engine/heats`, `race`, `timing`, `lanecards`, `damage`, `damageui`, `database.ts`, `database/tables.ts` |
| `strategywidgets.ts` (`fuelrange` goes, `gapnext` is not a game widget) | `widgets`, `timing`, `allinone` |
| `homegrid.ts`, `homecards.ts`: cards `weather`, `tyres` | `landing.ts` (the second screen) |

`liveview.ts`, `server.ts` and `rallywidgets.ts` are being changed on rally-live: begin after that merge.

**3. Schema entities** `fuelrules`, `tyrewearsystems`, `damagesystems`, `weathersystems`

- Named in all four cases by: `schema.ts` (the entity and its field in `racesetups`: `fuelRules`, `tyreWear`, `damageSystem`, `weather`), `transfer.ts` (`ORDER`), `contentpacks.ts` (`ENTITIES`), `race-read.ts`, `server.ts`, `types/shared/records.d.ts` (made by `tools/types-from-schema.cts`),
  and in `renderer/`: `database.ts`, `database/basics.ts`, `database/views.ts`, `editor.ts`, `emptycard.ts`, `landing.ts`, `mainbar.ts`, `race.ts`, `systemwords.ts`, `transferui.ts`.
- One of them only: `fuelrules` in `db.ts` (`ensure`) and `record-cascades.ts` (`tracks`); `tyrewearsystems` in `sqlite-bulk.ts` (`tyresFor`) and `database/manager.ts`.
- Fields of a car that only these systems read: `tyreCompound`, `damageFactor`, `failureFactor`. A field that is out of the schema stays in the row.

**4. Settings, help, tests**

- Settings: `tyreStints`, `tyreWornRed`; `raceEstimates` is under WP7f.
- Help topics: `damage`, `carfailures`, `fuel`, `fuelwidgets`, `weather`, `tyrewear`, `tyretemperature`, `customtyres`, `tyrebarstyles`. The rally has `rallygame`. Count the topics in `tests/helpview.test.ts` again.
- Tests out: `tyrewearscreen`, `damagescreen`, `weatherscreen`, `carfailuresscreen`, `fuelrewrite`, `tyretemperature`; with their module also `tyrewear`, `tyrewearengine`, `tyresets`, `tyrerepairs`, `tyrestyles`, `customtyres`, `pace-wear-owner`, `weather`, `damage`, `damageengine`, `carfailures`, `carfailures2`, `fuelstyles`, `strategywidgets` (its `gapnext` part stays).
- Tests to adapt: `tyrewidgets`, `weatherwidgets`, `damagewidgets`, `tyrecalls` (UI-SPEC), and every other test that names one of the four entities (42 files in all: find them with `git grep -lwE "fuelrules|tyrewearsystems|damagesystems|weathersystems" tests`).
- QA: `tyre-styles`, `custom-tyres`, `fuel-colours`, `tyre-repairs` (with its fixtures) and their lines in `package.json`, also inside `test:release:electron`; `comparison-rows` names the entities.

**5. What happens to a database that has such rows** (tried on a copy: the four entities taken out of the schema in memory, one row of each and a race setup that points to one)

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
- Not tried: restoring a backup in the app itself, and a saved layout that has one of the removed widgets. Both need a test in step 4.
- Nothing should be deleted: the rows do no harm, and an older version can still read them. Keep the cases of this table as a test (`tests/oldsystems.test.ts`).

## From WP7c (Rally Setup)

- **Open a page** with `RallySetup.open({ sub, eventId, page, champId })`, the wizard with `RallySetup.make()`. Checks: `tests/rulebookui`, `checkin`, `rallysetup` and `npm run test:rally-setup:electron`.
- **"Gaps to" (`results.gapsTo`) works now**, and its default is `both`, as the pages always showed. A rulebook that was saved before holds `leader`, so it shows the gap to the leader only.
- **WP10**: the old Race Setup pages (`renderSetup` in `editor.ts`, its side list, the race systems) are no longer in the tab, but Find, Help and old links still open them. They go with the lap race.
- **The season page of the lap race** (`championshipui.ts`) works out lap race points only; rallies use `renderer/setup/rallyseason.ts`. The old one goes in WP10.
## From WP7f (App Settings)

- **Calculations is gone**; Scoring explained (`renderer/scoring.ts`, `scoringui.ts`) works its examples with the rally engine. The lap race keeps `estimates.ts`, `levers.ts` and `settings.raceEstimates`
  without a page to change them, and `tests/calculations`: all of it goes with the lap race (WP10).
- **Times** (`settings.timeDp`, `timeShow`, read with `Speed.timesOf`) are only for pages without a rulebook: the Timing Desk and Scoring explained. A rally shows its times as its rulebook says.
- **Rally Director**: the part Lap race (view, pads, layout) and the other four pads of `adjustpad.ts` go with the lap race (WP10). The penalty steps stay: Run review reads `padSeconds`.
- **Scoring explained** takes the rules of the open hall, else the standard rulebook. A rulebook of the Database can be offered when the Rally Setup pages are there (WP7c).
- **The Overview** shows the stages of the Database while no hall is open. A check of the lights and the relays needs a board that answers (WP9).

## From WP7e (Practice and My racing)

- **Open the pages** with `PracticeRun.start({ stageId, carId, setup, ghost, warmup, runs })` and `MyRacing.open('bests' | 'runs' | 'garage' | 'stats' | 'library', { stageId, carId, setup })`. The list of the Database asks `MyRacing.has(sub)`, `draw(box, sub)` and `rail(list)`. Checks: `tests/practice`, `tests/sfstage`, `tests/mypages` and `npm run test:practice:electron`.
- **Records of the club** are kept per type, laps, start and length of a stage. The length of now is the one in the Database, else that of the last rally on it. A record without a length (a run whose length nobody wrote down) counts on every length and says "length not known" in the Record Book.
- **Where a split is** on the stage is not stored in metres. The strip places the splits by the pace of the ghost and prints no metres at them.
- **Between two splits** the difference with the ghost is not measured: the car is drawn at the ghost's pace and the big number stays that of the last split.
- **Times from a stage file** stay with the stage (`tracks.shared`) and are shown with their driver. No statistic or record reads them.
- **The old Virtual Rival** (`virtualrival.ts`, `virtualrivalui.ts`) and the lap race charts are not used by these pages; they go with the lap race (WP10).
## From WP7b (Database)

- **The Timing track designer** was already out; `transfer.ts` still drops a `trackDesign` it finds in a file of SlotForge Timing. Keep that.
- **Lap-race pages without a way in** (Results and Records, the lap-race statistics: `renderer/database/results*.ts`, `recordbookview.ts`, `statisticsview.ts`) are out of the Database list but still opened by the lap race (`state.sub = 'results'`). They go with the lap race (WP10).
- **My racing** (WP7e) has its place in `SUBS` of `renderer/database/basics.ts` (a comment). Personal figures can use `LibraryBook.figures('driverId', id)`, `perStage` and `bests`.
- **One Classes page**: `renderer/library/libraryclasses.ts`, drawn by `mountManager(box, 'raceclasses')` in the Database and in Rally Setup alike. Rally Setup (WP7c) puts its own note above it.
- **Default classes** (database.html §5) come from `RallyRecords.defaultClasses`: the years and axles of the default rulebook, no magnets, an inline motor (Modern: inline or angled). Only a new database gets them; `Rulebook.DEFAULT` itself has no magnet or motor rule.
- **The motor of a car** is stored in `motorInline` ('' not filled in, 'yes' inline, 'angled', 'sidewinder'). The magnet is in `noMagnet` ('' not filled in, 'yes' no magnet, 'no' has a magnet).
- **Rally board inputs that a board does not have** can only be seen when it is connected; the stage library then says "Not mapped".

## From the rally night (a whole evening in the real app)

- **The check**: `npm run test:rally-night:electron [-- guide | rally | evening | resume | results | counts | restore]`. Pictures, files, the profile after each part and `numbers.json` stay in `.tmp-test/rally-night`. The seed of the imaginary cars is printed; `--seed=123` gives the same cars again (the moments of the clicks and keys still differ a little). A failed part is kept in `.tmp-test/rally-night-failed`. Whole nights without windows, the engine against the sums: `node tools/node-ts.cts tools/qa/fixtures/night-drive.cts 300 1` (300 nights from seed 1; about three seconds each). `tools/qa/fixtures/night-sums.cts` works the results out again from the raw crossings, without code of the app. No fault is expected any more: imaginary cars drive in the long rally, so it counts for nothing; a short rally timed with a key (part `counts`) counts for the championship, the records and the personal bests.
- **Whose backup is it**: solved. A profile clears only the automatic backups with its own id in the file (`auto-backup.ts`, `tests/autobackupowner.test.ts`); all others are listed as made by another installation and stay. Backups from before the id are never cleared by the app: remove them by hand once. Checks no longer reach the real folder (`tools/qa/offscreen.cjs`).
- **Decided: a rally on the virtual hall counts for nothing**, also when it was planned as a normal one and also with one stage or one run like that (`RallyEvent.imaginary`; `rally_events.simulated`). A rally that was stored before this follows at its next save or restore.
- **Decided: the free lap** (ENGINE-SPEC §3.6): after an early crossing, the next one within the shortest possible lap after the green is the start, not a lap. Correct → More says it was a lap after all. Its limit follows the length of the stage when no shortest lap is set (`TOP_MS` in `stage.ts`, 15 m/s): set the length, or a shortest lap, on fast stages.
- **Solved after the night**: a no-show is in no list before the first run, last and without a place after it, and scores nothing; the runs of a virtual Rally board are marked as imaginary; Home and the storage count only runs of cars that came; the stage counts of the hall take a withdrawn car that ran along; the desk of a stage with only a key says that nothing watches a jump start.

## From WP7h (Help)

- **Live screens and phones** have four articles: `livescreens`, `network`, `phonepages` and `directorphone`; the ones of Live Race are gone. The six articles of practice come with rally-practice.
- **"When something goes wrong on the night"** (`wrongnight`) is acted out by `npm run test:wrong-night:electron`: a lost device, a wrong time, the app killed during a run and started again, the wrong car, the hall stop, two ties. Change the article and the script together. Not acted out: a save that fails, no power, real hardware.
- **Words**: the big picture of the hall is the "Run screen" on its button, its panel, in Help and in Live Screens. "Race screen" and "Live Race" are still said by the Performance page (`perfswitch`, the report), the plugins page and the lap race screens: they go with the lap race (WP10).
- **Pictures of the checks** go to a folder that all worktrees share. `SF_QA_OUT` gives the help, setup guide and wrong night checks one of their own.
- **Groups**: `GROUPS` in `helpview.ts` has ten groups; an article that is in none of them lands under Screens & widgets. A new page needs a line in `PAGE_LIST`, or the help test fails.
- **The old race setup pages** (WP10) have no article any more. Find can still open them; Shift+F1 there opens the Help home.
- **App Settings** hides its page title, so its "?" was never on screen. It now stands beside the name of the tab.

## From WP10 (packages and documents)

- **How to pack** without a download, and what each system still needs: `docs/BUILDING-FROM-SOURCE.md` and `docs/DESKTOP-RELEASES.md`. The macOS and Linux packages have never been built.
- **Fixed**: while a car of a rally was on a stage, a restore, an import, a pack or plugin change and the automatic backup were not held back: the main process only looked at the lap race. `isRacing` in `main.ts` now asks
  `rallyHub.timing()`. When the lap race goes, only its half of `isRacing` goes.
- **Recording a name with the microphone** could never work: `main.ts` refused every microphone. It now gets one turn, for sound only, in the main window, after Record is pressed (`mic-permission.ts`; `npm run test:microphone:electron`,
  with a made-up microphone). Not tried with a real microphone, nor on macOS, where the system asks the person first.
- **Plugin displays** get a snapshot of a lap race (lanes and laps); it has nothing of a rally. **Rule plugins** work in the lap race only; their document is gone, their code goes with the lap race.
- **`SlotForgeRestyle.md`** is out of this repository. About 90 files name its sections in comments (`docs/ARCHITECTURE.md` says what that is).
- **Before the source is published**: the commits in the git history have the e-mail address of the maker as their author. `package.json` and the packages do not have it any more.
- **Standings in the first slot**: every car shows 0.00 and no place until a group has finished a stage, because only stages that can be compared count (ENGINE-SPEC §7). On a live screen that looks broken; a dash, or a line that says
  when the first places come, would be clearer.
- **Electron checks wrote to the real Documents folder**: they moved only `appData`, so every automatic backup of a check went to `Documents\SlotForge Rally backups` and pushed out the oldest one. `tools/qa/offscreen.cjs` gives every check a temporary
  Documents folder now, `node-ts.cts --electron` loads it for every script, and a run stops when its folders are not temporary; `desktop-package.cts` (which does not load it) sets its own.

## From the real-app checks (`npm run test:electron`)

- **One command** runs every kept check: `tools/run-electron-checks.cts` with the list of `tools/qa/checks.cts`. Each check has its own port (`QA_PORT`), temporary folder, Documents folder and library folder; the logs are in
  `.tmp-test/electron-checks`. A new file in `tools/qa` must go in that list, kept or with the reason: `tests/electronchecks` asks for it.
- **For WP10, checks of the lap race only** (not repaired; take them out with it): `comparison-rows` and `run-comparison-rows` (Virtual Rival, comparison rows), `custom-tyres`, `tyre-styles`, `tyre-repairs` with its fixtures and
  `fuel-colours` (the game systems and widgets of the lap race; `fuel-colours` fails, because the sample state it starts from is a rally now), `home-history-*`, `setup-history-benchmark`, `car-statistics-benchmark` (its saved sessions).
- **For WP10:** the kept checks `ds-timing`, `shots`, `startup` and `sqlite-copy` have rally data now. `charts`, `chart-styles`,
  `lap-highlights`, `lane-style` and `widget-audit` draw from the rally now.
- **Live Track** (bu10): the app does not know the real shape of a stage, so the road shows its kind (a sprint, a loop, a crossover). A drawing of the stage itself needs a drawing in the Stage editor first. The place between two timing points is an estimate from the runs before.
- **A stage with two cars at once** (`stages[i].lanes`): the widgets, Live Track, the Run screen and the phones show both. The data for plugin widgets (`rallyplugins.ts`) still has the busiest lane only: a second car there is a change of Display API 2.
- `plugins-asar` and the measurements are not in `npm run test:electron` (`APART` in `tools/qa/checks.cts`).
