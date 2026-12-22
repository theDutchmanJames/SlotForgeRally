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

## From WP6 (live screens, network pages)

- **Checks**: `tests/livewindows.test.ts`, `tests/rallynet.test.ts`; in the real app `npm run build`, then `npm run test:live-screens:electron` (made-up monitors, server on 127.0.0.1).
- **To try by hand**: three real monitors (plug one out and in, a restart in between), two phones, a smart TV as a browser screen.
- **The screens of an event** are in the settings (`liveScreens`, a set per event, the newest 30), not in the event record: they are about this computer's monitors. An export or backup of an event does not carry them.
- **A rulebook has no set of screens yet** (WP7c): the page offers a standard set (hall TV + one clock per stage) and the screens of the last event.
- **Stage-side Clock in practice** shows the practice clock; the mockup has the words "Practice · lap 1 of 2" and the stage results at the right (WP5b, the layout).
- **Championship, pictures and personal bests** are not in the frame of the running hall yet: `livehost.ts` gives `RallyFrame.create` records and devices only.
- **The switches of the phone pages** hide a page (and the server refuses commands when Director is off); the frame a phone gets holds the whole rally all the same.
- **The lap race** still opens its old second screen (`api.liveOpen`, `#live`), offered on Live Screens while a lap race is on; `renderer/liveview.ts` goes with the lap engine (WP10).
- **Home for the audience** on a live screen is still Timing's Home (WP7a).
- **A browser on `#live` before a lap race** has an empty Home until "Live Race pages" is pressed: the server gives browsers no `rotationsetups` (so since before WP6); on a profile without a track the second screen shows the setup guide. Both go with the lap race (WP10).
- **Load**: with the computer at 100 % one or two tasks of 80 to 135 ms showed up in the main window in some looks of 4 s, none in others; measure again on a quiet computer.
