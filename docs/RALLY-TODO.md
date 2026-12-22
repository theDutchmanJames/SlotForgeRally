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
- **Main bar on a very narrow window** (about 376 px): the Live Race button sticks out 12 px, so the page scrolls sideways (WP7a).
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
