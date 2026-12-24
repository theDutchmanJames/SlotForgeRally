# Audit for version 1.0: is it solved?

The first audit (commit `5fdd001`) compared 470 rows of the inventory with the app and called 38 "partly" and one "missing". This is the second look, on `rally-fix` at `09a4bec`. Nothing was repaired for it. What was repaired afterwards has a line that starts with **Repaired**.

## How it was tried

- **By hand**: the real app, driven through its own pages on temporary profiles. A championship round was made from nothing: 4 stages, 21 cars, 4 groups. Its rulebook changed 14 settings. The rally was timed with the F keys to the end, corrected, published, unlocked and published again. The standings, the web page, the phone and the live screen were read along the way.
- **Kept**: after a restart; after a backup was restored on an empty profile; after an export of the rally and its championship was imported on a third profile.
- **Check**: one of the checks in `tools/qa/` that drive the real app. A verdict that rests on a check alone says so.
- **Code**: only read. That is no proof that it works.

There was no board, sensor, sound output or phone of glass: boards are virtual or absent, a phone is a small browser window, and full screen is only noted.

## 1. What is not right

Most important first.

### 1. A late entry of a driver who is already in another group makes groups skip a stage

Two groups lose their stage at once, and nothing says so. The Director sees "Free this slot", the slot can go on, and the cars are never called.

1. A running rally with the golf rotation. In the sample night, slot 4: group A on stage 4, C on stage 1, D on stage 3, B on stage 5.
2. Rally Setup › Entries › Add a late entry. Choose Sem Willems (he is in group D) and a second car. Leave the group at A, which the window suggests. Add entry.
3. Stages 3 and 4 become free. In the rally that was driven to its end, ten cars lost their run this way.

It was seen in two rallies, and also in the engine alone. The cause: `carsOfGroup` in `renderer/rally/rotation.ts` finds the cars of a group by driver, not by the group of the entry. The driver is now in two groups, so each takes the other's results as its own. Way out on the night: Tools › Call another car (Shift+C).

![Every stage is free while cars still have to run](audit-1.0/late-entry.jpg)

**Repaired** (branch `rally-nightfix`): a group is its entries. The window for a late entry suggests the group of the driver, and says in which slots two stages would wait for one driver. A car that its group left behind is named on the stage, in the rotation and in the window for the next slot.

### 2. A stage whose Rally board never answered cannot get a green light

The check before the start says that the F key times the stage until the board is back. The key does nothing here, because the lights are to come from the board.

1. Give stages to Rally boards that are not connected. Start the rally, call a car, press Space.
2. "Countdown, 0 of 5 reds, lights on the board" stays. After some seconds: "No green from the board: abort, and start the countdown again." The next try ends the same way.

Way out: skip the car (N), then Timing Desk › Change the source › Keyboard. It is refused while a car is on the stage. This was seen in one rally, with boards that were absent from the start. A device that is lost during a run and comes back works (check `wrong-night-electron.cts`).

![The countdown stays at 0 of 5 reds](audit-1.0/no-green.jpg)

**Repaired** (branch `rally-nightfix`): the lights are on the screen and the F key times the car. A board that comes back halfway gives no second green. Tried with the board simulator and on a clean profile, not with a real board.

### 3. Home for the audience can stay on its cover during the rally

1. Give a live screen the layout Home for the audience, with a rally running.
2. Close the app, start it again, press Resume the rally.
3. The screen says "The rally is under way" and does not go on to the stages and the standings.

It depends on timing: it came on both profiles, and a reload of the page alone went well once. The cause: in `renderer/liveshow.ts`, `paint()` writes down that Home changed without drawing it, when the view and the rally arrive together. Way out: choose another layout and then Home again.

![The cover, while the rally is in slot 4](audit-1.0/home-for-the-audience.jpg)

### 4. The championship of a rally shows points that it does not add

A round that is not final shows its points as if they count: Pieter has 20, 25, 25 and 18, and a total of 63. Results › Championship, its picture and its CSV say nothing about it. The picture is what a club shares. Database › Championship standings does it right: the round is orange, "not final yet", with a line that explains it.

![Round 3 is not final, and nothing says so](audit-1.0/championship-page.jpg)

### 5. A rally becomes an extra round when its date is not the planned one

A new rally for a championship takes a planned round only when the date is exactly the same (`renderer/setup/eventwizard.ts`). Otherwise it is a new round at the end: "round 6 of 6" with rounds 4 and 5 still empty, and best 4 of 6 instead of 5. The window does not say so. Championships › Change can put it right; that was not tried.

**Repaired** (branch `rally-nightfix`): the window asks which round it is, or a new one. A round that is taken gets the date of the rally.

### 6. The New rally window keeps the Default rulebook when a championship is chosen

The championship has a rulebook of its own. The window does not take it over and does not warn.

**Repaired** (branch `rally-nightfix`): the window takes the rulebook of the championship, unless one was chosen already.

### 7. The rules in plain words leave out the club's own penalties and bonuses

"Cut a corner, +7 s" works in Run review and in the results. The sheet, the handbook and the phone do not name it. They also write 120.00 where every table shows 2:00.00.

### 8. Live Screens says "all showing" before the windows are there

On a very busy computer a window took up to 100 seconds, with "its page did not open" in the log. The page said "2 screens · all showing" all that time. The repair of the slow start (branch rally-pageload) is in this version.

### 9. Small things

- Find: a rally total (2:00.50) and "s4 pieter" find nothing.
- The window for a late entry cannot make a new driver. **Repaired.**
- Practice: an armed run says "The first crossing starts the clock", but the start lights begin with Space, and the F key does nothing until then.
- The status menu keeps an old count of drivers, cars and rallies after some are added.
- "Hall board has no A8 for the lap line" appears for a board that is only not connected. **Repaired.**
- The short code of a copied stage is "FL(". **Repaired.**
- The championship card counts a round that is not final as driven. **Repaired.**
- Championship disappears from the simple rulebook when all its settings are at their defaults, also when a championship uses that rulebook. **Repaired.**

## 2. The 39 rows

Solved: 27. Works, with a point from part 1: 7. Not fully tried: 5.

| Row | What | Verdict | How it was tried |
| --- | --- | --- | --- |
| sh06 | Find | Solved, small point (9) | By hand: car 12, a time, "car 3 stage 2" |
| ho13 | Home for the audience | **Not right (3)** | By hand, two profiles |
| db07 | Club of a driver | Solved | By hand: card, list, filter, award |
| ev05 | Season numbers | Solved | By hand: 77 from the roster to the entry |
| ev08 | Import entries | Solved | By hand: columns, unknown driver and car, a double |
| ev09 | Late entry, entering again | **Works, but breaks the rotation (1)** | By hand, two rallies |
| ev10 | Driver tags | Solved | By hand: entries, check-in, standings, championship |
| ev11 | Entry fee | Solved | By hand |
| ev16 | Breaks | Solved | By hand: the later times move, the hall names the break |
| ev18 | Who marshals | Solved | By hand on the hall; the widget by check |
| ss03 | Two lanes | Not fully tried | Check with virtual lanes; not with a board |
| ss10 | One track as two stages | Solved | By hand: reverse, 2 laps, a record of its own |
| rn11 | Own penalties and bonuses | Solved, not in the words (7) | By hand; on the phone by check |
| so13 | Screen and voice in the rulebook | Not fully tried | By hand: chosen and saved. The effect on a new screen and on the voice: code |
| so16 | Choose the sections | Solved | By hand |
| rs02 | Wrong configuration | Solved | By hand in Run review; at check-in by check |
| rs18 | Side awards of the club | Solved | By hand: fewest notes, a club, a tag on tarmac |
| rb04 | Plain words | **Incomplete (7)** | By hand: sheet, handbook, phone |
| rb06 | Differences between rulebooks | Solved | By hand: with Default and with another rulebook |
| rr03 | Gaps to | Solved | By hand: standings and web page |
| rr07 | Side awards, results | Solved | By hand |
| rr10 | Web page | Solved | By hand: one file, no outside links |
| ch02 | Points when not classified | Solved | By hand: a DNF after unlocking, 1 point after publishing |
| ch07 | Junior, tag, class and team tables | Solved | By hand; teams of the Database |
| ch08 | Roster | Solved | By hand; the warning for another class too |
| ch09 | Championship picture | **Shows points that do not count (4)** | By hand |
| cu22 | Racing Rules | Solved, not in the words (7) | By hand: Insert, and the page on the phone |
| wi10 | Elapsed time of the event | Solved | By hand: the choice is there; drawn by check |
| wi26 | Penalties in the total | Solved | The same |
| wi28 | mph and speed of the model | Solved | The same |
| bu07 | Row designer states | Not fully tried | Code: max time, DNF, class leader, provisional and done each have a state. The Layout Editor check draws rows, not each state |
| bu10 | Live Track | Solved | By hand: all five stages of the sample |
| bu14 | Class badges and stage pictures | Solved | By hand: the kinds are offered; no picture was put in |
| au09 | Speaker per stage | Not fully tried | By hand: a choice for each stage. This computer gave one output only |
| da04 | Practice records | Solved | By hand: a faster run under "Not kept" stays out of the Record Book and is still his own best |
| da07 | Progress per month | Solved | By hand: per stage, rallies and practice apart |
| hw18 | ESP32 with its own USB | Not fully tried | Code only: it is named, with why it cannot be used |
| ap03 | Rally theme | Solved | By hand |
| ap08 | Director settings | Solved | Check: keys, reasons, notes, buttons, points |

**Kept.** After the restart, the restore and the import the rally was the same to the last line: 21 rows of the standings and of the stage matrix, the awards, the final check and 128 lines of the audit trail. The rulebook, tags, clubs, roster and rounds were the same too. The restore also brought every setting of the app. An import brings no settings of the app, which is right for a file that one shares. In the Export page, Rallies and Championships are ticked separately; "Tick all shown" ticks only the kind that is open.

## 3. Fixed things that became settings

| Setting | Seen |
| --- | --- |
| Times as minutes from 1 minute | By hand: hall, tables |
| Desk keys, reasons, kinds of notes, Director buttons, championship points | Check; kept after restart and restore by hand |
| Speed: km/h or mph, scale or model, for each widget | By hand: the choice |
| Championship tables for class, juniors and tags | By hand |
| Speaker for each stage | By hand: the choice, not the sound |
| Tyres kept at the automatic service (`keepTyresPct`) | Code only; the service itself by check |
| Next championship round on Home | Code only |

## 4. A sample of 40 rows that the first audit called built

No row of the sample was found broken by itself. Fault 2 touches rn05 and hw23.

| How | Rows |
| --- | --- |
| By hand (31) | ev03 (to the last step of the window), ev06, ev07, ev20, ss02, ss05, rn01, rn04, rn05 (standing start), rn08, rn14, rn15, rr02, rr08, rr09, rr12, rr14, ch03, ch04, ch06, re04, da12, da13, hw23, li02, pr01, pr03, sh10, ev19, rs21, rn16 |
| By check (9) | rr04, rr06 and re05 (rally night), li04 (hall rules), hw05, bd04, bd12 and bd14 (Rally board, virtual), re06 (widgets) |

The whole rally night (`npm run test:rally-night:electron`) passes: guide, 22 entries, slots 1 to 5, the app killed while cars run, resume, results equal to sums made apart from the app, a round that counts, and the backup on an empty profile.

## 5. Checks that failed first

- **Rally night**, part rally: twice it read a repaired car as "Failed", once it passed. The database had the car as passed: the check looks before the page is drawn again. Part evening: the app was not drawn yet, then the TV window was too late. Both passed on a later try.
- **The two chart checks and the share picture**: the app or the page did not open within their time on a fully loaded computer. They give no verdict, and were not run again.

## 6. Left for the removal of the lap engine

The driver form still has "Virtual rival", "Home lane" and "Default racing class … Multi-Class Systems", and the audio set still lists sounds for the pit lane and flags. They belong to the branch that takes the lap engine out. Look at them once more after it is joined.
