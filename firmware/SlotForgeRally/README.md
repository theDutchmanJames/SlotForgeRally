# SlotForge Rally board sketch 1.0.0 (protocol SFRALLY 1)

The sketch for the **SlotForge Rally board**: the beams, the start lights, the power relays and the marshal buttons of slot car rally stages, driven by
SlotForge Rally over USB (115200 baud). One sketch for an **Arduino Mega 2560** (4 stages), **Uno R3** and **Nano V3** (2 stages) and a classic **ESP32**
(DevKit / WROOM-32, 3 stages). A two-lane stage with a car on each lane counts as two stages here: each lane has its own beam, lights and relay.

The board times every car itself, for all its stages at once (pin interrupts: 4 µs steps on an AVR, 1 µs on an ESP32). It runs the start countdown, sees a
car that leaves early, cuts a stage's power at its max time and when its marshal presses the button, and switches every relay off when the app goes quiet.
The protocol is `docs/slotforge-rally/PROTOCOL.md`.

## Uploading it

1. Arduino IDE 2. Boards Manager: "Arduino AVR Boards" (Mega, Uno, Nano) or "esp32" by Espressif Systems (ESP32).
2. Open the `.ino`. The files stay together in their folder. No extra libraries.
3. Disconnect the board in SlotForge Rally and close the Serial Monitor: only one program can use the port.
4. Tools > Board: **Arduino Mega or Mega 2560**, **Arduino Uno**, **Arduino Nano** (a copy may need Processor "ATmega328P (Old Bootloader)") or
   **ESP32 Dev Module**. Tools > Port: the board. Upload. An ESP32 that waits at "Connecting…" wants its BOOT button held.
5. Connect in the app. The pins, the board's letter and its name are set there and kept in the board; an update of the sketch keeps them.

Never upload during an event: the board restarts, and a run on it is lost.

## Wiring the inputs

**Beams.** A sensor that pulls its pin **LOW when the car breaks the beam** (most IR modules), or a dead strip to GND. The pin's own pull-up holds it HIGH
otherwise. A sensor that goes HIGH needs "active HIGH" in the app and its own pull-down. Keep the wires short or shielded, away from the track supply.

**Marshal button.** Between its pin and GND.

| | Fast pins (timed by an interrupt) | Other inputs |
|---|---|---|
| Mega 2560 | A8–A15, D10–D15, D50–D53, D2, D3, D18–D21 | all others: a beam there is timed to about 1 ms; fine for buttons |
| Uno / Nano | all: D2–D7, D9, D12, A0–A5 (and D8, D10, D11, D13 without the chain) | – |
| ESP32 | IO4, 5, 13, 14, 16–19, 21–23, 25–27, 32–36, 39 | – |

**An ESP32 takes 3.3 V, never 5 V, on a pin**: a 5 V sensor needs a divider. IO34, 35, 36 and 39 have **no pull-up**: use a sensor with its own, or a
10 k resistor to 3V3. On a Nano, D13 has the board's LED on it: not a good input.

## Wiring the outputs

Lamps and relays never hang straight on a pin: use a ULN2803A (8 channels, with flyback diodes) or a relay module. An output is HIGH when it is on, or LOW
with "active LOW" in the app (some relay modules). A stage's **power relay** must cut the track power when it is **not** pulled in, so a board without power or
without USB leaves the stage dead.

Mega and ESP32: every output on its own pin. Not on D13 (the Mega's bootloader blinks it). On an ESP32, IO2, 12 and 15 are for lamps only, and the sketch
refuses a power relay on IO2, 5, 12, 14 and 15: those pins move while the chip starts.

### The 74HC595 chain (an Uno or Nano; optional on the others)

One chip per stage gives 8 outputs: Q0–Q4 the reds, Q5 the green, Q6 the power relay, Q7 a beeper; the second stage on Q8–Q15. **Four wires**:

| Board | DATA | CLOCK | LATCH | OE (output enable) |
|---|---|---|---|---|
| Uno / Nano | D11 | D13 | D8 | D10 |
| Mega (off until `O sr`) | D44 | D45 | D46 | D47 |
| ESP32 (off until `O sr`) | IO15 | IO2 | IO12 | IO4 |

- Every chip: pin 16 to 5 V (**3V3 with an ESP32**), pin 8 to GND, pin 10 (SRCLR) to 5 V / 3V3, 100 nF across the supply.
- DATA to pin 14 (SER) of the first chip, pin 9 (QH') of each chip to pin 14 of the next. CLOCK to pin 11 and LATCH to pin 12 of every chip.
- OE to pin 13 of every chip, **with 10 k to 5 V / 3V3**. LATCH **with 10 k to GND**.

**Do not leave out OE and the two resistors.** An Arduino restarts every time its port opens. Its pins float then and the bootloader blinks D13, the clock.
The resistors keep every chip output off until the sketch has written "all off". Without them a power relay can blip.
Never put a pull-up on an ESP32's IO12: it would not start.

## Ready-made layouts (the app starts from these)

| | Start / lap line | Splits | Finish | Marshal | Reds 1–5, green | Power |
|---|---|---|---|---|---|---|
| Uno / Nano, 1 point-to-point stage | D2 | D4 | D3 | D5 | Q0–Q4, Q5 | Q6 |
| Uno / Nano, 2 lap loops | D2 · D3 | – | – | D4 · D5 | Q0–Q5 · Q8–Q13 | Q6 · Q14 |
| Mega, loop | A8 | – | – | D2 | D22–D26, D27 | D40 |
| Mega, climb | A9 | A10, A11 | A12 | D3 | D28–D32, D33 | D41 |
| Mega, twin (two lanes) | A13, A14 | – | – | D18 | D34–D38, D39 | D42 |
| ESP32, 1 point-to-point stage | IO34 | IO35 | IO32 | IO33 | IO16–19, IO21, IO22 | IO23 |

"4 stages" for a Mega and "2 point-to-point stages" for an ESP32 are in the app too.

## Safety

- **Power is off at rest.** At power-up and at every reset each output is written off before it becomes an output: no relay, no lamp, no beep.
- **Safe state.** Once the app has sent its first keep-alive, 2 s without one switches every power relay of the board off, lights every red and stops the
  countdowns. The beams are still timed. The power stays off until the app asks for it.
- **The marshal button** cuts its own stage at once, by the board itself, until the power is switched on again in the app.
- **Max time**: the board cuts the stage's power itself, also when the computer is slow.
- A pin without a role is a plain input without a pull-up, so a relay module on it is not pulled in. Change the wiring with the track power off.
- **The board is not a safety device.** Keep a switch in the track supply within reach.

## Files

- `rally_core.h`: all the logic in plain C++ (no Arduino calls), the same on every board and on a desktop.
- `board_mega.h`, `board_uno.h`, `board_esp32.h`: a board's clock, interrupts, pins, serial port, store and chain. The app's download has only yours.

For developers, in the SlotForge Rally source: `npm run test:rally:firmware` runs the logic against a fake board, `npm run rally:compile` builds every board
with the IDE's arduino-cli, and `npm run rally:pack` puts the sketch into the app.
