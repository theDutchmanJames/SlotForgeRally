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
- **The forms of `renderer/rallyforms.ts` are plain** (WP7b, WP7c make the approved pages). They give the same values, so the pages can replace them one by one.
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
