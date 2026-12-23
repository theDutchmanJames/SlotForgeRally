# SlotForge Rally: open points

## From WP0 (fork, integrations out, identity)

- **Result saving kept its save keys**: `sqlite-finalization.ts` stays, because `session:save` uses it; only Paddock's delivery part is gone.
- **Old fields are read tolerantly**: `paddockDelivery`, `paddockJournal`, `trackDesign`. Timing data is refused, so these can go with the data model (WP2).
- **Car "archived" state and `readOnly` sessions** came from the shared library; nothing sets them now (WP2, WP7).
- **Live Track chart is oval-only** since the Circuit designs went (WP5).
- **Update check**: off through `RELEASES_PUBLISHED` in `main.ts`. Turn it on when there is a release location.
- **Icon at 16 px** is busy: look at it on a real taskbar.
- **SlotForgeRestyle.md** and `docs/DESKTOP-RELEASES.md` still describe Timing (WP10).
- **Fixed here, still in Timing:** the Commentary step of the setup guide had no icon (`STEP_ICON` in `renderer/setupwizard.ts` was empty; now `say`).

## From WP2 (storage part)

- **Checks**: `tests/sqlite-rally.test.ts`; in the real app `node tools/node-ts.cts --electron tools/qa/rally-storage-electron.cts`. The sample rally is made by `node tools/node-ts.cts tools/rally-fixtures.cts` (again after an engine change) and loaded by `tools/qa/fixtures/load-rally.cts`.
- **DATA.md** gives Club Night 2 four stages but has records of that night on all five: the sample has five.

## From WP2b (records and forms)

- **One truth for an event.** The event is the record of entity `events`. `rally_events` has the same id and keeps only what follows from it (name, date, state, summary, championship round, a lock); it holds an event of its own only for a practice session. Hall Control and the form write the same record (`sqlite-rally.ts` follow).
- **Before the start an event follows the database** (stage, car and driver names, rulebook). From the start on it keeps its own copy with the rulebook, and the form changes only name, date, place, notes and picture (`RALLY_LOCKED`).
- **Records and engine**: every page goes through `renderer/rallyrecords.ts`. Rule values are flat in a rulebook record (`'run.maxTimeSec': 120`); the built-in Default always comes from the engine.
- **The forms of `renderer/rallyforms.ts` are plain.** Rally Setup has its own pages for events and rulebooks now (WP7c); nothing opens the plain forms of those two any more: `openForm` goes to `RallySetup.edit` (take them out in WP10). Stages and cars: WP7b.
- **`settings.stageSources` and `settings.devices`** have their types on branch rally-devices, `liveScreens` on rally-live; here only the sample data has them. After the merge: check the sample against those types.
- **`hallKeys`** has a type but nothing reads it yet (Hall Control).
- **A championship round is a rally** (`rounds[].event`) or given points (`rounds[].scores`), beside the sessions of the lap race. The season page still works out lap race points only; the rally season is `RallyChampionship.standings` with `RallyRecords.champOf` and `givenRounds` (WP7).
- **Some words still say "track"** in the lap race screens (Home, race setup form, results). They go with those screens.
## From the Rally board (firmware, link, virtual board)

- **Nothing ran on a real board yet.** To measure: edge times, the go against `CD`, the clock rate, power-up without a relay blip (chain OE and LATCH resistors), a stage of 120 s.
  The checklist is PROTOCOL-DRAFT.md §9.2 and §9.3; the pulse generator sketch (`tools/rallybench`) is not built.
- **Flash on a Nano is 96 % full** (29.8 of 30.7 KB; an Uno 92 %). A new feature there needs room first.
- **Two cars at once on a crossover (`parallel`)**: a board slot runs one car, so the board only times and switches there. Such a stage needs the start lights of the app.
- **A marshal press in practice** stays a stop until the power is given back (`restorePower(stage)`): the desk page needs a button for it. The same after the safe state.
- **`run.marshalButton = ignore`**: the board cuts first and gets its power back a few ms later. `SO <s> mb rep` on the board avoids that: the board page should offer it.
- **WP9 is left:** the pages, `renderer/index.html`, the device registry, the port and its guard, taking the old Mega sketch out.

## From WP6 (live screens, network pages)

- **Checks**: `tests/livewindows.test.ts`, `tests/rallynet.test.ts`, `tests/rallycut.test.ts`, `tests/livehost.test.ts`, `tests/hallpeople.test.ts`; in the real app `npm run build`, then `npm run test:live-screens:electron` (made-up monitors, server on 127.0.0.1).
- **To try by hand**: three real monitors (plug one out and in, a restart in between), two phones, a smart TV as a browser screen.
- **The screens of an event** are in its record (`events.screens`), so an export, a backup and another computer have them; which monitor each is on stays in the settings (`liveScreens`, a set per event, the newest 30). A changed copy of a ready-made layout does not come along by itself: elsewhere the ready-made one is shown.
- **A rulebook has no set of screens yet** (WP7c): the page offers a standard set (hall TV + one clock per stage) and the screens of the last event.
- **Stage-side Clock in practice** shows the practice clock; the mockup has the words "Practice · lap 1 of 2" and the stage results at the right (WP5b, the layout).
- **Championship and personal bests** are not in the frame of the running hall yet. Names, avatars, teams, flags, make logos and car pictures are: `renderer/hall/hallpeople.ts` (one helper: `...HallPeople.source(event)` in `RallyFrame.create`, `HallPeople.photos` for the desks).
- **Plugins and content packs of SlotForge Timing** ask for Timing's version (1.99.2 and up); Rally is 0.1.0 and refuses them. Our own examples ask for 0.1.0 now. Rally keeps refusing them for now, with a clear message; whether it should take them later is a question for the user.
- **What a device on the network gets** is cut on the server (`rally-cut.ts`): the parts of the pages that are on, or what the layouts of a browser screen draw. A new widget, page or part of the frame goes in its tables (until then it is not sent); `tests/rallycut.test.ts` says so when it is missing. My car follows any car without a login, so while it is on the times and places of every car are sent; the network page says so. The rally game (fuel, tyres, damage, service, weather, and what they did to a time) goes to no phone page, and to a browser screen only for the widgets that draw it.
- **The lap race** still opens its old second screen (`api.liveOpen`, `#live`), offered on Live Screens while a lap race is on; `renderer/liveview.ts` goes with the lap engine (WP10).
- **Home for the audience** on a live screen is still Timing's Home (WP7a).
- **A browser on `#live` before a lap race** has an empty Home until "Live Race pages" is pressed: the server gives browsers no `rotationsetups` (so since before WP6); on a profile without a track the second screen shows the setup guide. Both go with the lap race (WP10).
- **Load** (five running stages, three windows, seven phones, the computer kept at 100 % by other programs): no task of the main window worked longer than 43 ms by itself and none of a live window longer than 38 ms. Most long tasks that still show up (50 to 230 ms, once a drawing step of 2.5 s in the main window) are the thread waiting: 3 to 13 ms of work, 43 ms in that one. Two were ours: a new page of a playlist measured all its texts in one go (237 ms), and so did a stage window when its run changed state (58 ms). Now a window draws as many widgets per frame as fit in 8 ms, a new page under the page that is on (`renderer/liveshow.ts`), and a text is measured fewer times (`fit` in `renderer/rallywidgets.ts`). `live-screens-electron.cts` traces the main window and each live window while stages run, and fails when a task works over 50 ms.
- **Side Awards on the podium page** still takes 65 to 80 ms to measure when it appears (its lines wrap, so it needs about eight tries): the one widget above 50 ms, in the measurement of all ready-made layouts at 1920 x 1080. It happens once per appearance.
- **Small cells on a phone** (about 180 × 85 px): the Standings Line keeps the numbers and the last gap, and the Results Wall the winner; Standings in Rows of Your Own still shows all 22 rows very small (choose fewer rows in its design). At the size of a whole phone screen every ready-made layout fits (pictures `7-phone-*`).

## From WP1 (race systems out)

Kept on purpose:

- **Held pit stop** (`renderer/pithold.ts` with `raceConfig`, `renderer/pitsensors.ts`, the pit code in `renderer/engine.ts`): no screen and no command reaches it any more; it goes in WP10. A normal pit stop starts after a fixed 2 seconds on the sensor (an old `pitHold` in a setup is still read).
- **Shootout timer** for the group rotation (WP4): read it with `git show 7c3ac78:renderer/heats/shootout.ts`.
- **`renderer/profiles.ts`** is the base only: `register(kind, ...)`. No kind is registered until the rulebooks (WP2).
- **`renderer/levers.ts` and `renderer/estimates.ts`** hold what the kept systems used from the removed files: adding up the fuel effects, and the median or average for gaps and Fuel Range.
- **Qualifying in championships**: the pole bonus, the "best qualifying" tie and the kind of a saved session stay in `championship.ts`, `champpoints.ts`, `championshipwords.ts` and `championshipui.ts`. No race setup can make one. WP7 replaces pole.
- **Old fuel rules** with a target lap keep their fast and slow lap calculation (`legacyPace` in `renderer/engine/basics.ts`).
- **Yellow target** (`yellowConfig`, the calls `yellowtarget` and `yellowfast`): the engine can do it, nothing sets it.
- **`token` column** in the SQLite history tables: always 0; it goes with the data model (WP2).
- **`sqlite-migration.ts`** stays, although the spec lists it: a new database and a restored JSON backup are made through it. There was no `migrate.ts`.
- **`storage-activation.ts` `request()`** converts a JSON profile, but nothing in the app calls it: tests and QA scripts make their SQLite profiles with it. A profile that holds only a JSON database opens as JSON, without a question.
- **`laneAllowed`** in `renderer/dstiming.ts` has no caller now.

To look at:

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
- **Picture sets (bu14):** class badges and stage pictures are not made; the kinds for fuel, tyres and weather stay for the game systems (WP8).
- **Timing's fuel, tyre, damage and weather widgets** stay out of the widget list (`palette: false` in `rallyadapt.ts`); the Game systems folder (WP8) takes their place.
- **Plugin widgets** show a dash in a rally: the plugin interface still sends lap-race values.
- **Ambient sounds** still start at events of a lap race only.
- **Out with the lap race (WP10):** the "(lap race)" values in the text variables and colour rules, the hidden calls (`lap: true`), `lapCards` in `editor.ts`, `resultsview.ts`, the lap part of `raceover.ts`.
## From WP9 (the Rally board)

- **Never on real hardware yet**: everything ran on virtual boards. Before a rally night: the checks of `firmware/SlotForgeRally/README.md`, a relay test with the track supply off, the unplug test (power off, reds on within 2 s), and the signal generator timing test (PROTOCOL-DRAFT §9).
- **The lap race** times with a Trackmate, a DS or the keys only. An old choice of a SlotForge board (`timingHw: 'mega'`) reads as none. Sector times have no source now; their widgets stay until WP5/WP10 decide.
- **"After the cut"** of the mockup is not a choice on the board's page: the engine gives the power back, from the rulebook.
- **A known board** is found by its USB numbers and then by its own number: ports with the same chip are opened and listened to for 4 s at the start. Nothing is written to them before a Rally board is heard. Opening a port restarts an Arduino that hangs on it, whatever its sketch.
- **An Uno or Nano** is at 92 % / 96 % of its flash: a new function of the sketch needs room first.
- **`SlotForgeRestyle.md`** still describes the SlotForge Mega, Nano and Uno pages (WP10).
## From WP7g (the setup guide)

- **Checks**: `tests/setupguide` and `npm run test:setup-guide:electron` (a fresh temporary profile through all eight steps, pictures in `outputs/rally-qa/WP7g`).
- **Live screens** (step 7) has the commentary and says where the live button is; the choice of screens comes when the Live Screens page (WP6) is in.
- **`settings.driverCars`** (driver → class → car) keeps which car a driver drives. The guide writes it; the entries of a new rally (WP7c) can offer it.
- **Started again**: on the Home of WP7a the guide has to show for `SetupWizard.shouldShow()` also when there are rallies already.
- **Fixed on the way**: a stage from the Database lost its length, "lights on the board" and "own start and finish" for the timing pages (`StageSources.fromRecords`).
## From WP7d (Results)

- **Open Results from a page** with `RallyResults.open({ eventId, page, stage })`; without an event it is the hall that is open, or the list of all rallies. Checks:
  `tests/rallyresults`, `finalcheck`, `rallyexport` (scene: `tests/resultsscene.ts`) and `npm run test:results:electron` (two temporary profiles, PDF read back with pdftotext).
- **WP7c**: hand the championship over with `RallyResults.setChampionship(event => ({ champ, rounds, cfg, names }))`, the shape of `SF.RallyFrameSource.championship`. Until then
  the Championship page says that no table is stored. The Event and Entries & groups pages belong in the same rail ("On the night"), Results in Rally Setup too.
- **WP7a**: the "Results" buttons in the temporary Home row (`hallcontrol.ts` homeCard) go with that row.
- **WP6**: "Show on Screen 2" on Stage results has no window to talk to yet.
- **Two windows**: a stored rally is read when it is opened; the storage refuses nothing if another window changed it since (`HallEventSave` has no revision).

## From WP7a (Home, lights, Find)

- **Home** is `renderer/home/`: `homefacts` (what is known), `homeboards` (the cards), `startcard`, `homecustomize`, `homepage` (the only one with the DOM), `rallycheck` (the three
  lights) and `rallyfind` (Find). Checks: `tests/rallyhome`, `tests/findeverything`, `npm run test:home:electron` (with `-- shots` for the pictures).
- **WP7e**: the practice state of the card calls `PracticeRun.start` when that exists.
- **Driver photos**: Home asks its scene for `photo(id)` and shows a helmet until the shared helper of rally-live fills it; the same for the desks of Hall Control.
- **WP8**: the Weather and Tyres cards are not in `homecatalogue.ts` yet; Personal bests next up has their cell on a rally night.
- **Settings search**: after a change of App Settings run `npm run settings:index`. Needed once more when the new App Settings hub is merged.
- **The lap-race Home** (`landing.ts`, `homegrid`, `homecards`, `homestats`) is only drawn by the second screen now, and by the tests of the lap race. It goes with WP6/WP10.
  Its Help article is replaced by the one of the rally Home. The Help welcome still explains a lap race (WP7g).
## From WP8 (rally game systems, step 1)

- **Everything goes through `RallyGame`** (`renderer/rallygame.ts`): what a screen shows of service, fuel, tyres, damage and weather, asked of the engine. No other file may add up an effect.
- **The phone (WP6)** keeps a card with `ServicePark.give(session, entryId, loop, card, by)`: '' or the reason why not. A `by` that begins with "phone" shows as "Sent from phone". `ServiceCard.card` draws it.
- **The rulebook editor (WP7c)** gets the sections of the five systems, the seed and the luck switches (step 2), and the formulas in Calculations with worked examples.
- **Home** gets the Weather and Tyres cards (step 3): `RallyGame.screen(...)` has the weather per stage and slot with the best compounds.
- **Out in step 4:** `tyretemperature.ts`, `temperatureeditor.ts`, the lap-race widgets and the four schema entities.
- **Checks:** `tests/rallygame`, `servicecard`, `gamewidgets`; `tools/qa/service-electron.cts` (the worked examples in Hall Control and Results) and the sheets `game…` of `rally-widgets-electron.cts`.
## From WP7c (Rally Setup)

- **Open a page** with `RallySetup.open({ sub, eventId, page, champId })`, the wizard with `RallySetup.make()`. Checks: `tests/rulebookui`, `checkin`, `rallysetup` and `npm run test:rally-setup:electron`.
- **WP8**: the group "Rally game systems" of the rulebook editor is a placeholder (`[data-game-systems]`). `RulebookUI.setGameSection(view => html)` puts the real one there; the rules themselves are in the schema already.
- **WP8**: rule plugins (UI-SPEC E) have no place in the rulebook yet; the old race setup form still has it.
- **WP10**: the old Race Setup pages (`renderSetup` in `editor.ts`, its side list, the race systems) are no longer in the tab, but Find, Help and old links still open them. They go with the lap race.
- **"Keep together" pairs** are kept while the page is open, not with the rally: `RallyEvent` has no field for them.
- **The season page of the lap race** (`championshipui.ts`) works out lap race points only; rallies use `renderer/setup/rallyseason.ts`. The old one goes in WP10.
## From WP7f (App Settings)

- **Calculations is gone**; Scoring explained (`renderer/scoring.ts`, `scoringui.ts`) works its examples with the rally engine. The lap race keeps `estimates.ts`, `levers.ts` and `settings.raceEstimates`
  without a page to change them, and `tests/calculations`: all of it goes with the lap race (WP10).
- **Times** (`settings.timeDp`, `timeShow`, read with `Speed.timesOf`) are only for pages without a rulebook: the Timing Desk and Scoring explained. A rally shows its times as its rulebook says.
- **Rally Director**: the part Lap race (view, pads, layout) and the other four pads of `adjustpad.ts` go with the lap race (WP10). The penalty steps stay: Run review reads `padSeconds`.
- **Scoring explained** takes the rules of the open hall, else the standard rulebook. A rulebook of the Database can be offered when the Rally Setup pages are there (WP7c).
- **The Overview** shows the stages of the Database while no hall is open. A check of the lights and the relays needs a board that answers (WP9).

## From WP7b (Database)

- **The Timing track designer** was already out; `transfer.ts` still drops a `trackDesign` it finds in a file of SlotForge Timing. Keep that.
- **Lap-race pages without a way in** (Results and Records, the lap-race statistics: `renderer/database/results*.ts`, `recordbookview.ts`, `statisticsview.ts`) are out of the Database list but still opened by the lap race (`state.sub = 'results'`). They go with the lap race (WP10).
- **My racing** (WP7e) has its place in `SUBS` of `renderer/database/basics.ts` (a comment). Personal figures can use `LibraryBook.figures('driverId', id)`, `perStage` and `bests`.
- **One Classes page**: `renderer/library/libraryclasses.ts`, drawn by `mountManager(box, 'raceclasses')` in the Database and in Rally Setup alike. Rally Setup (WP7c) puts its own note above it.
- **Default classes** (database.html §5) come from `RallyRecords.defaultClasses`: the years and axles of the default rulebook, no magnets, an inline motor (Modern: inline or angled). Only a new database gets them; `Rulebook.DEFAULT` itself has no magnet or motor rule.
- **The motor of a car** is stored in `motorInline` ('' not filled in, 'yes' inline, 'angled', 'sidewinder'). A car cannot say that it *has* a magnet: `noMagnet` is a tick, not ticked is not known.
- **Rally board inputs that a board does not have** can only be seen when it is connected; the stage library then says "Not mapped".
