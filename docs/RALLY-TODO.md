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
- **Two cars at once on a stage**: plugin widgets still get the busiest lane only; the second car in the Display API is being built on another branch.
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

## Until the lap engine is out

<!-- after-lap-engine: this whole section goes when the branch that takes the lap engine out is merged. Table 5 then becomes a short part of STORAGE.md, and tests/oldsystems.test.ts names that -->

The app still carries the engine of the lap race of SlotForge Timing, without a page that opens it. It is taken out step by step, by the plan in [WP10-REMOVAL.md](WP10-REMOVAL.md).

- **Ambient sounds** know only the events of a lap race (a lap, the pits). Decide which of a rally start them, or take them out.
- **`package.json`** has test scripts with names of the lap race.

- **`tools/settings-index/`** still lists the App Settings pages of before 2.4.0, so its output cannot replace `renderer/settingsindex.js`. The Calculations entries were taken from it and put in by hand.
- **`tools/qa/run-media-reads.cts`** needs the git tag `v2.2.3` of Timing, which this repository does not have; it cannot run here.
- **`tools/qa/layout-editor-performance.cts`** reads a layout from the real SlotForge Rally profile. Give it a fixture before anyone uses it.
- **`docs/REMAKE-INVENTORY.md`** is Timing's history and names removed systems.
- **Pitstop Time Delta** went here and not in WP5, because it needed the Pitstop Time widget.
- **"Endurance"** remains as the name of a widget theme and of a ready-made tyre wear system.

Leftover search (only the kept items above, and tests with old setups, should answer):

```
git grep -nE "safetycar|pushsave|\bbop\b|tokensystem|swapSeats|shootout|resourcesystem|enduranceBy|swapMode|setSystem|disabledSystems|serviceStop|pitwidgets|racesystems|parallelport|serlines|plugintiming|distanceMode|laneDistances|heatSeeding|qualifying"
```

Removed ids: widgets `bop pace pitstop dpitstop distance servicestop penaltyserve needsattention aiopit aiostrategy safetycartarget stinttime tokenclock enduroclock stints currentdriver nextdriver swaptimer swapsignal`; icons `safetycar pushsave tokens resources`; help topics `resources resourcerecovery servicestop swapseats endurance bop safetycar pushsave tokens`; CSS colours `--c-sc --c-ps --c-bop --c-tok --c-resource`; setup fields `safetyCar pushSave bop bopSystem tokenSystem resourceSystem disabledSystems distanceMode laneDistances pitHold serviceStop heatSeeding`.
## From WP3 (devices and what times each stage)

- **Stages come from one provider** (`StageSources.setProvider`, `renderer/halldevices.ts`): the Database's tracks as lap loops until the stage entity is there (WP2b), then tonight's event (WP4).
- **The lap race** still has its one interface: page Lap race, `Hardware.timingChosen`, `Devices.lapSource` and the old Lane Check (`sensortest.ts`) go with it (WP10).
- **Undo a key press** is Ctrl+Shift with the key, not Shift as in the mockup: Shift+F1 is Help. `KeyboardDevice.read` says it; Hall Control has to do it, like Ctrl for typing a time.
- **Paper time cards** (print, type in) need an event: they come with Hall Control and the event pages.
- **Port names**: Web Serial does not say which COM port a remembered device is on, so after a start a device shows its USB numbers until its port is picked again.
- **Two devices on the same USB chip** (a DS and a Trackmate on FTDI cables) do not connect by themselves until one of them is there: a person says which is which.

## From WP5b (Layout Editor, Timing's displays, results screens, commentary)

- **The computer voice cannot be sent to a speaker of its own** (a limit of the voices of Windows in the app): only sounds and recordings follow the speaker of a stage.
- **Picture sets (bu14):** a layout takes its class badges and stage pictures from a set (Page settings), and the start lights, the stage status and the avatars have their own. Phones and browser screens show the pictures of the Database: a set is not sent over the network.
- **Timing's fuel, tyre, damage and weather widgets** stay out of the widget list (`palette: false` in `rallyadapt.ts`); the Game systems folder (WP8) takes their place.
- **Plugin widgets, pages and tools** show a rally since the branch rally-plugins (Display API 2, `renderer/rallyplugins.ts`, docs/PLUGIN-DISPLAYS.md).
- **Ambient sounds** still start at events of a lap race only.
- **Out with the lap race (WP10):** the "(lap race)" values in the text variables and colour rules, the hidden calls (`lap: true`), `lapCards` in `editor.ts`, `resultsview.ts`, the lap part of `raceover.ts`.
## From WP9 (the Rally board)

- **Never on real hardware yet**: everything ran on virtual boards. Before a rally night: the checks of `firmware/SlotForgeRally/README.md`, a relay test with the track supply off, the unplug test (power off, reds on within 2 s), and the signal generator timing test (PROTOCOL-DRAFT §9).
- **The lap race** times with a Trackmate, a DS or the keys only. An old choice of a SlotForge board (`timingHw: 'mega'`) reads as none. Sector times have no source now; their widgets stay until WP5/WP10 decide.
- **"After the cut"** of the mockup is not a choice on the board's page: the engine gives the power back, from the rulebook.
- **A known board** is found by its USB numbers and then by its own number: ports with the same chip are opened and listened to for 4 s at the start. Nothing is written to them before a Rally board is heard. Opening a port restarts an Arduino that hangs on it, whatever its sketch.
- **An Uno or Nano** is at 92 % / 96 % of its flash: a new function of the sketch needs room first.
## From WP7g (the setup guide)

- **Checks**: `tests/setupguide` and `npm run test:setup-guide:electron` (a fresh temporary profile through all eight steps, pictures in `.tmp-test/electron-checks/setup-guide-shots`).
- **Live screens** (step 7) has a card per monitor (made-up picture, layout, stage, open or close it), one for the phones and the commentary. A screen made there is an ordinary live screen; it goes with the first rally, also when the demo was opened in between (`livehost.ts` `opened`).
- **`settings.driverCars`** (driver → class → car) keeps which car a driver drives. The guide writes it; the entries of a new rally (WP7c) can offer it.
- **Started again**: on the Home of WP7a the guide has to show for `SetupWizard.shouldShow()` also when there are rallies already.
- **Fixed on the way**: a stage from the Database lost its length, "lights on the board" and "own start and finish" for the timing pages (`StageSources.fromRecords`).
## From WP7d (Results)

- **Open Results from a page** with `RallyResults.open({ eventId, page, stage })`; without an event it is the hall that is open, or the list of all rallies. Checks:
  `tests/rallyresults`, `finalcheck`, `rallyexport` (scene: `tests/resultsscene.ts`) and `npm run test:results:electron` (two temporary profiles, PDF read back with pdftotext).
- **WP7c**: hand the championship over with `RallyResults.setChampionship(event => ({ champ, rounds, cfg, names }))`, the shape of `SF.RallyFrameSource.championship`. Until then
  the Championship page says that no table is stored. The Event and Entries & groups pages belong in the same rail ("On the night"), Results in Rally Setup too.
- **WP7a**: the "Results" buttons in the temporary Home row (`hallcontrol.ts` homeCard) go with that row.
- **WP6**: "Show on Screen 2" keeps the results of the stage on that screen until somebody takes them off (Stage results, or the card of the screen). A finish still jumps in, when the screen is set to show it.
- **Two windows**: a stored rally is read when it is opened; the storage refuses nothing if another window changed it since (`HallEventSave` has no revision).

## From WP7a (Home, lights, Find)

- **Home** is `renderer/home/`: `homefacts` (what is known), `homeboards` (the cards), `startcard`, `homecustomize`, `homepage` (the only one with the DOM), `rallycheck` (the three
  lights) and `rallyfind` (Find). Checks: `tests/rallyhome`, `tests/findeverything`, `npm run test:home:electron` (with `-- shots` for the pictures).
- **WP7e**: the practice state of the card calls `PracticeRun.start` when that exists.
- **Driver photos**: Home asks its scene for `photo(id)` and shows a helmet until the shared helper of rally-live fills it; the same for the desks of Hall Control.
- **WP8**: the Weather and Tyres available cards are in (`renderer/home/homegame.ts`), offered while the rulebook of the rally has the system on. With both on they have a row of their own; with weather alone it takes the cell of Personal bests next up.
- **Settings search**: after a change of App Settings run `npm run settings:index`. Needed once more when the new App Settings hub is merged.
- **The lap-race Home** (`landing.ts`, `homegrid`, `homecards`, `homestats`) is only drawn by the second screen now, and by the tests of the lap race. It goes with WP6/WP10.
  Its Help article is replaced by the one of the rally Home.
## From WP8 (rally game systems, step 1)

- **Everything goes through `RallyGame`** (`renderer/rallygame.ts`): what a screen shows of service, fuel, tyres, damage and weather, asked of the engine. No other file may add up an effect.
- **Racers choose on their phone** (Live Screens, Network; both switches off by default): `renderer/phonecard.ts` says what a phone gets, which fields and values it may send (`check`: tyres, fuelL, repair, spare) and draws the card; `rally-cut.ts` sends a phone only the car it follows (part `mycard`, with the car number); `rally-net.ts` `card()` checks who, which car and every field; `hall/serviceask.ts` keeps the cards that wait for the desk and checks them again. `tests/phoneservice.test.ts` goes through the real server.
  Not done: waiting cards are in memory (a restart loses them, the racer sends again); two phones that follow the same car write over each other (the last one waits).
- **The runs with their effects on My car** (picture H of service.html): `renderer/phonerun.ts`, frame section `effects`, part `myrun` of the cut (by car number, like the service card); with `phoneService`, or by itself with `phoneEffects` (off by default). **Service cards on the Director's phone page**: frame section `asks` (part `asks`, only with a login), commands `acceptCard` and `refuseCard` with the moment the card was sent, so a card that came later is never accepted unseen.
- **Nobody chooses** (`service.nobodyChooses`) has three answers: `auto` (the default: the whole car, which can be late), `inTime` and `skip`. The order of `inTime` (`within` in `renderer/rally/systems/service.ts`): a part at level 3 one level down so that the car can drive, fuel first when the tank would run dry,
  tyres, fuel, then the worst part first (same level: the quickest), each that still fits. What is on the clock goes before what is Show only. It never gives a late penalty; when even the first repair does not fit, the car stands still until its next service.
- **The rulebook editor** has the sections (step 2, `renderer/setup/gamesection.ts`): which rules Simple shows, which need another and their hints are in `rulebookwords.ts`; the sums in `scoring.ts` (question `game`) run through `RallyEffects`. "Rally game night" (`GameSection.PRESET`) puts nothing on the clock.
- **Rule plugins (pl02)** work in a rally since the branch rally-plugins (Rules API 2, `renderer/rally/ruling.ts`, docs/PLUGIN-RULES.md). `ruleplugin.ts`, API 1 and the lap-race part of `plugindisplay.ts` go with the lap race in WP10; `pluginrulehost.ts`, `pluginworker.js` and the rest stay.
- **Home** (step 3): the engine has one set of tyres per car and service, no stock. The Tyres card says what is on, what came off and how many new sets the event still allows.
- **Out in step 4:** the list is under "WP8 step 4" below.
- **Checks:** `tests/rallygame`, `servicecard`, `gamewidgets`; `gamesection`; `tools/qa/game-rules-electron.cts` (the editor, and a service card in SQLite over a new start), `service-electron.cts` (the worked examples in Hall Control and Results) and the sheets `game…` of `rally-widgets-electron.cts`.
- **Keep the output of every Electron run in a file.** `game-rules` once ended without PASS and without a reason; it has not come back in the runs whose output was kept.

## WP8 step 4: the lap-race game files (a list, nothing is removed yet)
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
  `.tmp-test/electron-checks`. A check is green only when it says itself that it came to its end (`complete()` of `qa-completion.cts`, judged by `tools/qa/ends.cjs`); an error window makes it red.
  `npm run test:electron -- --fails` lets the app fail at its start in every check: all of them have to be red.
  The pictures of a check are in `.tmp-test/electron-checks/<name>-shots` of its own worktree; `SF_QA_OUT=<folder>` puts them somewhere else (`tools/qa/pictures.cjs`). A new file in `tools/qa` must go in that list, kept or with the reason: `tests/electronchecks` asks for it.
- **For WP10, checks of the lap race only** (not repaired; take them out with it): `comparison-rows` and `run-comparison-rows` (Virtual Rival, comparison rows), `custom-tyres`, `tyre-styles`, `tyre-repairs` with its fixtures and
  `fuel-colours` (the game systems and widgets of the lap race; `fuel-colours` fails, because the sample state it starts from is a rally now), `home-history-*`, `setup-history-benchmark`, `car-statistics-benchmark` (its saved sessions).
- **For WP10:** the kept checks `ds-timing`, `shots`, `startup` and `sqlite-copy` have rally data now. `charts`, `chart-styles`,
  `lap-highlights`, `lane-style` and `widget-audit` draw from the rally now.
- **Live Track** (bu10): the app does not know the real shape of a stage, so the road shows its kind (a sprint, a loop, a crossover). A drawing of the stage itself needs a drawing in the Stage editor first. The place between two timing points is an estimate from the runs before.
- **A stage with two cars at once** (`stages[i].lanes`, from rally-hallrules): the widgets draw the busiest lane only. Stage Card, On Stage Now and Live Track could draw both.
- `plugins-asar` and the measurements are not in `npm run test:electron` (`APART` in `tools/qa/checks.cts`).
