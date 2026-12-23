# Engine additions for 1.0

What the engine does beside ENGINE-SPEC.md. The numbers are those of the section it adds to. Every rule is a setting; its default is what the engine did before.

## To §8: championship tables

| Setting | Values (default first) | What it does |
|---|---|---|
| `champ.junior` | off · on | the juniors' table; now also with `champ.perClass` |
| `champ.tagTables` | `[]` · list of tags | one table more for every driver tag in the list |
| `champ.teams.members` | `roster` · `database` | who is in a team |

- **Juniors and tags.** A driver is in the table of a tag as soon as one of the entries of the season has it. The points are those of the overall table; nobody moves up.
- **With points per class** a driver can have a score in more than one class. In the table of juniors, of a tag and of the teams these are **added** per round. The place of that round (for wins and seconds) is the best of the class places. `RallyChamp.tables().drivers` stays null: there is no overall list.
- **Teams.** `roster`: the team that stands with the driver in the championship: a Team of the Database by its id, or only a name. `database`: `champ.teams[].drivers`; a driver of two teams scores for both, a guest scores for none, and a team without a driver in the championship is left out. The best `champ.teams.best` drivers of the round count, as before.

Tests: `tests/rallyentries.test.ts`, "ch07 …".

## To §8 and §6.4: the season roster

`champ.roster` is `[{ driverId, carId?, no?, classId?, teamId?, from }]`. A driver with two cars is in it twice.

| Setting | Values (default first) | What it does |
|---|---|---|
| `entries.carNumbers = season` | | the number of the roster; anybody else gets the next one after all numbers of the roster |
| `entries.seasonClass` | `warn` · `block` | a car that is entered in another class than this season |

- **Two cars of one driver** in the roster change nothing in the scoring: with one table his best car of the round scores (§8.1); with `champ.perClass` his best car in each class does, each in its own table. He is in a table once, and in a team as one driver.
- **Season numbers.** `nextNumber(entries, entry, cfg, { roster })` takes, of the driver's numbers that are still free: the one of this car, else of this class, else his first.
- **The class of a car in a season** (`Rec.seasonOf`): the one of the roster; else that of the first round it drove. `checkSeason(classes, entry, …)` gives null, or a level and a sentence. `addEntry` takes it with `opts.season`: `warn` is "Add anyway", `block` stops it. A car that is new in the championship is never warned.
- **Entries from the roster** (`Rec.seasonEntries`): everybody of the roster of that round who has a car and is not entered with it. The number of the roster is used when it is free, under every numbering rule. A class of the roster that is not in the rally: the class of the car.

Tests: "ev05 …", "ch08 …".

## To §8.1: a driver who is not classified

| Setting | Values (default first) | What it does |
|---|---|---|
| `champ.nonClassified` | `zero` · `fixed` · `nextPlace` | the points of a driver who started and has no place |
| `champ.nonClassifiedPts` | 1 (0–1000) | the number for `fixed` |

- `nextPlace`: the points of the place after the last classified driver, the same for everybody who is not classified. They get no place, so no win, second place or "best last result" from it.
- Excluded, withdrawn, and on no stage at the start: always 0. `champ.minStages` goes before this: with fewer stages done there are no points.
- With points per class the last place is that of the class.

Test: "ch02 …", on DATA §5 (16 drivers; Lotte breaks down).

## To §7.7 and §6.2: driver tags

- A driver has `tags` in the Database, typed as words with a comma between them (`Rec.tagsOf`: small letters, each once, at most 12). `junior` is not one of them: it has its tick, or goes by age.
- A new entry gets them behind `junior` in `entry.tags`. Before the start the entries follow the driver, as the names do; a driver whose tags were never filled in leaves the entry as it is. From the start on the rally keeps its own.
- Any tag can be the filter of an award (`filter.tag`), of a table of the championship (`champ.tagTables`) and of the standings. **Best newcomer** is won by the lowest total of the entries with the tag `newcomer`.

Test: "ev10 …", with DATA §5.

## To §6.7: breaks

`event.breaks` is `[{ afterSlot, min, name? }]`; it is not a rule, every rally has its own list (default: none).

- A break comes on top of the changeover: `T_k = start + (k − 1) × (slotMin + changeoverMin) + the breaks after a slot before k`. Everything that asks `slotTimes` moves along: the plan, the hall, the late warning, the missed stages and the screens.
- `setBreaks(event, list, who)`: one break after a slot, 1 to 600 minutes, not after the last slot. What lies before the slot that runs now cannot change. Audit: `breaks`.
- `slotClock` gives `pause: { min, name }` while the changeover has a break in it.

Test: "ev16 …": 25 + 5 minutes, dinner of 30 after slot 2 and 10 after slot 4 gives starts at 0, 30, 90, 120, 160 minutes.

## To §6.11: a late entry with a choice of stages, and entering again

- `entry.late.missed`, given with `addLateEntry`: the stages this entry does not run. Without it, as before, those its group has had. Each gets its result at once by `run.missedStage` (max time, DNS or not classified); at least one stage is left to run.
- A missed stage that is still to come for the group (`entry.late.ahead`) does not move the group on. A stage the group has had that is not among the missed ones is in `entry.late.later`. It gets no result: the car still has to run it, the final check waits for it, and the Director calls the car there as one that is not with its group. The group is not called back for it (`stagesLeft`).
- **Entering again** (another car, or another class) is a late entry of the same driver. The old entry is withdrawn, unless it drives on; its times stay with it and never go to the new one. The limits per driver are counted without a withdrawn car.

Test: `tests/rally-hall.test.ts`, "ev09 …".

## Entries from a file

`EventCheck.readEntries(text, refs, more)`: a line per entry. The columns come from the first line, or from `more.at` (matched by hand); `more.noHead` says that the first line is an entry too. A name that is not in the Database is in `unknown` and its line gives no entry, unless `more.links` gives the id of a record or `new`. The same driver with the same car, earlier in the file or among the entries that are not withdrawn, is `double` and is not added.

The page makes new records only after its button, which says how many ("Add 12 entries and make 2 drivers and 1 car").

Test: "ev08 …".

## To §3: one track as more than one stage

- A stage of a rally may have `use: { laps?, reversed? }`: other laps, or the other way round, than the stage of the Database, in this rally only. Not there: as the Database has it.
- Each use is a stage of its own, with its own number, times and results. A reversed one is called "Harbour (reverse)".
- Records are kept apart: `variantOf` has the laps, and `/reverse` at its end the other way round (`lapLoop/3/standing/reverse`).
- Reversed, start and finish change places in the source of the stage, and split k of n becomes split n + 1 − k (`StageSources.sourceOf`). The stored source stays as built.
- Two groups on one track in one slot is a line to look at before the start (`sameTrack`).

Test: "ss10 …".

## To §6.6: the entry fee

`entries.fee` (default: off) gives a tick at check-in. `setPaid(event, entryId, paid, who)` keeps when it was ticked and by whom in `entry.paid`; audit: `fee`. There are no amounts, and a car that has not paid may start.

Test: "ev11 …".

## To §7.7: the club of a driver

A driver has a `club`; a new entry gets it, and before the start the entry follows the driver. An award can have `filter.club`: capitals and spaces around the name make no difference.

Test: "db07 …", with DATA §5: 3:17.30, and 1.26 to the second.
