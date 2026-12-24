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

- **Nano and Uno**: the sketch fills 99 % and 94 % of their flash (a Nano has about 220 bytes left). A new function needs room first.
- **Port names**: a page cannot read which COM port a known device is on. After a start a device shows its USB numbers until its port is picked again.
- **Two devices with the same USB chip** (a DS and a Trackmate on FTDI cables) do not connect by themselves until one of them is there: a person says which is which.
- **The computer voice** cannot go to a speaker of its own. Sounds and recordings can.
- **Live Track** does not know the real shape of a stage: it draws the kind of stage, and estimates the place between two timing points from earlier runs. It would need a drawing in
  the Stage editor.
- **A split has no place in metres.** Practice places the splits by the pace of the ghost, and does not measure the difference with the ghost between two splits.
- **Picture sets** are not sent to phones and browser screens: those show the pictures of the Database.
- **Service cards that racers send** wait in memory: after a restart the racer sends the card again. Two phones that follow the same car write over each other.
- **"Undo last"** in the audit trail does not take back points that the Director gives in a championship: take those off where they were given.
- **Two windows on the same stored rally**: the last one to save wins, without a warning.
- **Listening to a sentence** in the audio editor stops the calls of a rally that is open (seen while reading, not tried).
- **An export with rallies** of more than 48 MB is refused when it is made: take fewer rallies, or a backup.
- **Merging two drivers** waits until no rally is open.
- **The diagnostics log** is in memory only, so it is empty after a crash.

## To decide

- **Laps as shown**: each lap is rounded or cut off by itself, so 12.345 + 12.345 shows as 12.35 and 12.35 beside a stage time of 24.69. In the stored times the laps add up exactly. Showing a lap as the difference of two shown running times would add up, but equal laps could then look different, and a lap could differ from the fastest lap in the records.
- **Plugins and content packs of SlotForge Timing** ask for a version of Timing, and Rally refuses them with a clear message. Should it take some of them later?
- **The licence** (section 5) still uses the words of Timing: "race-screen layouts", "track designs" and drawings of track pieces. Rally does have screen layouts (Layout Editor, Widget Builder, Live Screens); it has no track designer. The section only gives rights, so it does no harm; new words are for the owner of the licence to choose.
  harm; the maker decides whether to change the text.
- **The old commits** carry an e-mail address of their author. Decide before the source is published.

## For who builds the app

- **`RELEASES_PUBLISHED`** in `main/main.ts` stays off until there is a first release.
- **`tools/qa/run-media-reads.cts`** needs a tag of SlotForge Timing that this repository does not have.
- **Names of documents in comments** (`SlotForgeRestyle.md`, `docs/typescript-plan.md` and some more) mean papers of SlotForge Timing that are not here.
- **Seen once, cause not found** (`live-screens`, on a very busy computer): a task of 52 ms of work in the main window with almost no script of ours in it, and clocks on a live screen
  that stood still for 16 frames. Neither came back in the runs after it; the check prints equal frames before a page change as `early`.
