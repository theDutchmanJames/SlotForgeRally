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

## From WP3 (devices and what times each stage)

- **Stages come from one provider** (`StageSources.setProvider`, `renderer/halldevices.ts`): the Database's tracks as lap loops until the stage entity is there (WP2b), then tonight's event (WP4).
- **The Rally board (WP9)** registers with `Devices.register(kind)` as `tests/fixtures/rally/fakeboard.ts` does; its page comes through `renderPage`. Then `mega`, `nano` and `uno` go from `hwdesk.ts`, `hwdetect.ts` and the page Lap race.
- **The lap race** still has its one interface: page Lap race, `Hardware.timingChosen`, `Devices.lapSource` and the old Lane Check (`sensortest.ts`) go with it (WP10).
- **Undo a key press** is Ctrl+Shift with the key, not Shift as in the mockup: Shift+F1 is Help. `KeyboardDevice.read` says it; Hall Control has to do it, like Ctrl for typing a time.
- **Paper time cards** (print, type in) need an event: they come with Hall Control and the event pages.
- **Port names**: Web Serial does not say which COM port a remembered device is on, so after a start a device shows its USB numbers until its port is picked again.
- **Two devices on the same USB chip** (a DS and a Trackmate on FTDI cables) do not connect by themselves until one of them is there: a person says which is which.
- **Settings Hub** (Overview tiles per stage, the group names): WP7f.
