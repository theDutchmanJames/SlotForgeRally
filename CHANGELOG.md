# Changelog

## 0.3.0

2026-12-29. Start lights where people can see them, and a DS that comes back on the right port.

**New**

- **Extra start lights**: lamps of a Rally board can show the start lights of any stage once more, for the audience or the far side of a large track. That includes stages timed by a DS, a Trackmate or the keys. Off until you choose it, under what times the stage. These lamps only show: losing that board never stops or delays a run. The sketch is unchanged.

**Better**

- **DS after a loose cable**: when another device has the same USB chip, the app no longer takes its port for the DS. It listens for a Rally board first, and asks you when two ports look the same. Connect and the start of the app are as careful, also for a Trackmate.

Not tried yet: any of this on a real board, DS or Trackmate.

## 0.2.0

2026-12-25. What works on which timing hardware was checked for every feature, with simulated hardware. What was wrong is right now, and the app says what your hardware cannot do.

**New**

- **Standing start with a DS or a Trackmate**: the lights are on the screen, the car waits before the sensor. Reaction time and jump start work too. A flying start is a choice per stage now; stages that had one keep it, and the app says so.
- **Trackmate**: its sensors can be a lap line, a start, a split or a finish, so it also times point-to-point stages.
- **SlotForge Rally board**: a stage can use sensors of another group of pins or of a second board, and more lights with a chip board on a Mega or an ESP32.
- **What your timing does not do**: a list per stage in Rally Setup, the setup guide and the Timing Desk, and a table in the Help.
- **Times made by hand**: the rulebook says whether they can be a record.

**Better**

- "The power is off" is only said where a relay switches it. Everywhere else: take the car off by hand.
- One Trackcall button with several cars driving holds all of them, and nobody gets max time by it.
- What the marshal switched off stays off, also when the cable of the board was loose for a moment.
- The marshal's button also works during the start lights, in practice and before the start.
- A DS that is stopped on the box, sends at another speed or says nothing for 30 seconds is noticed, and the backup key counts then.
- A car that stands on the start sensor of a Trackmate is said before its start is missed.
- A lap that got lost gives no damage. Splits without a sensor no longer spoil a run.
- Max time above one hour, no power cut after a jump start, a long loop started by hand, and double pulses at a lap line do what the settings say.
- Another timing source for a stage never changes a time that was driven there before.

Not tried yet: any of this on a real board, DS or Trackmate. Rally does not switch the power relay of a Trackmate.

## 0.1.0

2026-12-24. The first public version of SlotForge Rally: slot car rally for a club night or at home. It began as a copy of SlotForge Timing 2.12.2 and is an app of its own now.

- **Hall Control**: up to five stages side by side, from the call to the result, with keys, start lights, a hall stop and a backup key for every stage.
- **Stages**: lap loops, point-to-point, two lanes with a crossover (also with two cars at once) and long loops, with splits, jump starts and a max time.
- **Rally Setup**: entries, classes, check-in, scrutineering, groups, rotation, rulebooks and championships, and the papers for the wall and the marshals.
- **Results**: standings, awards, corrections with a reason, the final check, a PDF report, a web page, pictures to share, a record book and statistics.
- **Game systems**, if you want them: fuel, tyres, weather, damage and service. Racers can choose their service on a phone.
- **Practice** and **My racing** for running on your own.
- **Timing**: the SlotForge Rally board (Arduino Mega 2560, Uno, Nano or ESP32), DS Electronics boxes, Trackmate, the keyboard, and a virtual hall to try it all.
- **Live screens** on monitors, pages for phones, a Director page behind a password, and spoken commentary: 79 calls that you can switch, rewrite or record.
- **Your own**: a Layout Editor, a Widget Builder, content packs and plugins.
- **A setup guide**, a demo rally, a Help with an article for every page, and two sheets of paper for the first club night.
- **Your data** stays on your computer, with a backup by itself every day. A backup or an export of SlotForge Timing is refused; both apps run side by side.

Not tried yet: a real timing board, and the Mac and Linux programs by hand. The rest is in [docs/RALLY-TODO.md](docs/RALLY-TODO.md).
