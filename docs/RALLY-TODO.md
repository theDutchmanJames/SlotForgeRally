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
- **Two cars at once on a stage**: a plugin widget still gets the busiest lane only. The second car in the Display API is made on the branch `rally-live4`, which is not joined yet.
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
- **Seen once, cause not found** (`live-screens`, on a very busy computer): a task of 52 ms of work in the main window with almost no script of ours in it, and clocks on a live screen
  that stood still for 16 frames. Neither came back in the runs after it; the check prints equal frames before a page change as `early`.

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
