# Where SlotForge Rally keeps its data

## The folder

`%APPDATA%\slotforge-rally` on Windows, `~/Library/Application Support/slotforge-rally` on macOS, `~/.config/slotforge-rally` on Linux. It is the same for the
installed app, the portable program and `npm start`. Only one copy of the app runs at a time.

| File or folder | What |
| --- | --- |
| `storage-backend.json` | Which database is in use. It is written last, so a database that is half made is never opened |
| `sqlite/<id>/working/working.sqlite` | The database, with its write log (`-wal`, `-shm`) beside it while the app is open |
| `sqlite/restore-input-…` | A backup on its way in |
| `slotforge-rally.packs.json`, `plugins/` | Content Packs, and plugins with their data. Not in a backup |
| `backup-index.json`, `auto-backup.json` | What is known of the backups, and when the last automatic one was made |
| `update-check.json` | The switch of the update check (off in this version) |

Do not copy the database while the app is open; make a backup.

An older kind of storage, one JSON file (`slotforge-rally.json`), is still read when a folder has only that. The results of a rally need SQLite.

## The database

SQLite, through Node's own `node:sqlite`, in one worker thread (`main/sqlite-client.ts`, `main/sqlite-worker.js`), with a write-ahead log and `synchronous=FULL`: what was
answered as saved is on the disk.

- **Records**: drivers, cars, stages (called `tracks` inside), classes, rulebooks, events, championships, layouts, sounds and settings are in `records` and
  `fields`. Pictures and sounds are stored once each, in `media_blobs`.
- **Rally results** have tables of their own (`main/sqlite-rally.ts`):

| Table | What |
| --- | --- |
| `rally_events` | The state and the summary of an event; the event itself is a record |
| `rally_runs`, `rally_attempts` | A car on a stage, with its practice, starts and re-runs |
| `rally_crossings` | Every raw crossing in microseconds, also the ones that did not count |
| `rally_corrections`, `rally_audit` | Corrections and the audit trail. The database refuses to change a line that is stored |
| `rally_records` | The record book: worked out from the runs, and worked out again when a result changes |
| `rally_service` | Service stops |
| `rally_checkpoints` | A whole hall as it is now, for after a crash |

Every write is one command in one transaction with an id of its own (`main/sqlite-working.ts`). A second try with the same id gets the first answer and saves nothing
twice.

### A database of the first builds

The first builds of 0.1 came from SlotForge Timing and could time races on laps too. Such a database opens as it is, and nothing is taken out of it: those
races, their laps and setups stay in the file, in every backup and after a restore. No page shows them and nothing changes them, also not when a driver, a
car or a stage of them is deleted.

- **They still count for the mileage of their car.** `main/sqlite-car-statistics.ts` keeps the sum of every car and race. Rallies and practice come on top.
- An import file with such races is taken in without them; the import says how many it leaves out.
- The earlier build can still open the file afterwards. It makes its own sums from the laps again. A stage that was deleted in the meantime has no length
  any more: its laps then count as laps, without their metres.

## While a rally runs

- An accepted run is saved at once.
- The whole hall is kept as a checkpoint less than a second after every change. After a crash, Home offers to go on. A car that was running then runs
  again, because nobody timed it, or its time is typed from a stopwatch.
- If a save fails, Hall Control says so, goes on and tries again. Everything that is not saved is also put in a file in `Documents/SlotForge Rally rescued results`; that file is written again whenever more is waiting.
- After a crash the checkpoint and the stored rally are put together (`HallRun.merge`): of every run the one that is further on, every line of the audit trail once. A result that differs from the stored one never replaces it: the Director is told.
- A simulated run (the demo, the virtual hall) is stored but never counts for records, personal bests or statistics.

## Backups, export and import

- **Automatic backups** go to `Documents/SlotForge Rally backups`, every day or week the app is used, never while a car is on a stage. The newest are kept (7 by default). The names say
  what they are: `SlotForge-Rally-auto-…`, `-hand-…` (made with Back up now) and `-safety-…` (made before a restore or an import). Only the automatic ones are
  ever removed.
- **Restore** checks the file first, keeps a safety backup of what is there now, and starts the app again on the new database.
- **Export** writes chosen items with what they use; **Import** marks each as new or already here.
- Backups and exports hold the rally results with their raw crossings and corrections. Records are worked out again.
- A backup or export of SlotForge Timing is refused with a message.

## Removing the app

The uninstaller of Windows and the uninstall options of the Linux and Mac scripts leave this folder and the backups alone.
