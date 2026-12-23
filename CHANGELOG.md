# Changelog

## 0.1.0 — in progress

The first version of SlotForge Rally. It began as a copy of SlotForge Timing 2.12.2 and became a slot car rally app. It has not been released.

**The rally**

- A rally engine for lap loops, point-to-point stages, two lanes with a crossover and long loops: splits, start lights, jump starts, max time, re-runs,
  corrections with a reason, ties and side awards. Times are whole microseconds.
- **Hall Control** runs up to five stages side by side, with keys, a Run screen for one stage, a hall stop and a backup key for every stage.
- **Rally Setup**: entries, classes, check-in, scrutineering, groups, rotation, printed papers, rulebooks and championships.
- **Results** with the final check, a PDF report, pictures to share, a record book and statistics.
- Fuel, tyres, weather, damage and service as optional game systems.
- **Practice** and **My racing** for running on your own.

**Timing hardware**

- The **SlotForge Rally board**: one sketch for the Arduino Mega 2560, Uno R3, Nano V3 and a classic ESP32, with its own protocol, pin pages and sensor check.
- DS Electronics boxes and the Trackmate can time a flying lap loop; the keyboard and the virtual hall can time everything.
- Several devices at once, each stage with its own.

**Screens**

- Live screens on any number of monitors, and pages for phones and browsers on the network, with a Director page behind a password.
- New rally widgets and ready-made layouts for the Layout Editor, and rally commentary.
- A setup guide, a demo rally and a new Help with an article for every page.

**Its own app**

- Its own name, icon, start window, app id, data folder (`slotforge-rally`) and backup folder. A backup or an export of SlotForge Timing is refused with a clear
  message, and both apps can run side by side.
- Paddock, the shared library, the Circuit import, the parallel port, serial-line sensors and the SlotForge Mega, Uno and Nano sketches of SlotForge Timing are gone.
- The update check is off: there are no releases yet.

**Safety of the data**

- No restore, import, pack or plugin change and no automatic backup while a car is on a stage.
- Recording how a name is said works: the app lets the microphone in for that alone, while you record.

**Building**

- Windows installer and portable program; the settings for macOS and Linux are complete but have not been built.
- The Mac build script looked for file names that the build does not make, and the Linux and Mac scripts had lost their execute permission.
