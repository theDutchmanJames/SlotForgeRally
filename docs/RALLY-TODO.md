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
- **WP2b**: the stored event has the ids of the stage (`tracks`), driver, car and class records; a new Events entity must use the same event id as `rally_events`, and its results stay in `rally_events`.
- **WP2b**: the sample file has the championship, live screens and hardware of DATA, but no table for them yet: the loader leaves them out.
- **Export screen**: rally events can be exported (`picks.rally = [event ids]`), but the screen has no list to tick them in yet (WP7).
- **Laps driven and service interval of a car** do not count rally runs yet (WP7).
- **DATA.md** gives Club Night 2 four stages but has records of that night on all five: the sample has five.
## From the Rally board (firmware, link, virtual board)

- **Nothing ran on a real board yet.** To measure: edge times, the go against `CD`, the clock rate, power-up without a relay blip (chain OE and LATCH resistors), a stage of 120 s.
  The checklist is PROTOCOL-DRAFT.md §9.2 and §9.3; the pulse generator sketch (`tools/rallybench`) is not built.
- **Flash on a Nano is 96 % full** (29.8 of 30.7 KB; an Uno 92 %). A new feature there needs room first.
- **Two cars at once on a crossover (`parallel`)**: a board slot runs one car, so the board only times and switches there. Such a stage needs the start lights of the app.
- **A marshal press in practice** stays a stop until the power is given back (`restorePower(stage)`): the desk page needs a button for it. The same after the safe state.
- **`run.marshalButton = ignore`**: the board cuts first and gets its power back a few ms later. `SO <s> mb rep` on the board avoids that: the board page should offer it.
- **WP9 is left:** the pages, `renderer/index.html`, the device registry, the port and its guard, taking the old Mega sketch out.

## From WP7d (Results)

- **Open Results from a page** with `RallyResults.open({ eventId, page, stage })`; without an event it is the hall that is open, or the list of all rallies. Checks:
  `tests/rallyresults`, `finalcheck`, `rallyexport` (scene: `tests/resultsscene.ts`) and `npm run test:results:electron` (two temporary profiles, PDF read back with pdftotext).
- **WP7c**: hand the championship over with `RallyResults.setChampionship(event => ({ champ, rounds, cfg, names }))`, the shape of `SF.RallyFrameSource.championship`. Until then
  the Championship page says that no table is stored. The Event and Entries & groups pages belong in the same rail ("On the night"), Results in Rally Setup too.
- **WP7a**: the "Results" buttons in the temporary Home row (`hallcontrol.ts` homeCard) go with that row.
- **WP6**: "Show on Screen 2" on Stage results has no window to talk to yet.
- **A penalty that waits for a run** (late out of parc fermé after the last run) blocks the final check, and no page can drop it yet (WP7c/WP8).
- **Two windows**: a stored rally is read when it is opened; the storage refuses nothing if another window changed it since (`HallEventSave` has no revision).
