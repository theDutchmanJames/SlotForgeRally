# SlotForge Rally board: the serial protocol (SFRALLY, version 1)

The protocol between SlotForge Rally and an Arduino Mega 2560, Uno R3, Nano V3 or a classic ESP32 with the sketch `firmware/SlotForgeRally` (sketch 1.0.2).
One board times several stages, one computer has several boards. The wiring is in the sketch's README.

| Where | What |
|---|---|
| `firmware/SlotForgeRally/rally_core.h` | the board's side: all the logic, the same on every board |
| `renderer/rallylink.ts` | the app's side of one board: parser, commands, clock, numbered events, versions |
| `renderer/rallysim.ts` | a virtual board with the same behaviour |
| `renderer/rallyboards.ts` | the boards of a computer, and the engine's crossings and commands |
| `tests/rally-scenarios/` | the behaviour as scenarios, run by the sketch's logic and by the virtual board |

---

## 1. Lines

- USB serial, 115200 baud, 8N1. One line is printable ASCII ending in `\n`. A `\r` and other control bytes are ignored.
- **At most 62 characters + `\n` = 63 bytes, both ways.** An AVR's serial buffer never has room for more: a longer line would wait forever going out and could
  overflow coming in. The board refuses a longer command whole (`E line too long`).
- **The check** (sketch 1.0.2): every line of the board ends in ` *CC`, the CRC-8 (polynomial 0x07, start 0, two hexadecimal digits) of everything before the space.
  Its text is at most 58 characters. The tables below leave the check out. The app throws a line with a wrong check away, and once it has seen one good check
  also a line without: a lost event is asked for again (§6), and the state with `?`. Commands have no check.
- Fields are separated by one space. Board lines start with an upper-case tag; the app ignores everything else (a boot banner, noise). The board reads
  command words, keys and role names in any case.
- **Times are whole microseconds** of the board's clock since its reset, 64-bit. A JavaScript number holds them exactly for 285 years.
- **Events carry a number** right after the tag, 1–65535, then 1 again (§6).
- The app ignores unknown keys and extra fields at the end of board lines. The board refuses unknown keys in commands (`E unknown key: xyz`): a safety setting
  must never be ignored in silence.
- **Flow:** the board answers every configuration command with the line it changed or with an `E`. The app sends the next one after that answer. Run commands
  are short and need no waiting.

**Pins:** Mega, Uno and Nano `D2`, `A8`. ESP32 `IO13` (`GPIO13`, `G13` and `D13` are read too). Bits of the 74HC595 chain `Q0`–`Q31`, as far as `sr` goes.

---

## 2. Boards

| | Mega 2560 | Uno R3 / Nano V3 | ESP32 (DevKit / WROOM-32, classic only) |
|---|---|---|---|
| `<board>` | `mega` | `uno` / `nano` | `esp32` |
| Stage slots | 4 | 2 | 3 |
| Inputs | D2–D53, A0–A15 | D2–D13, A0–A5 without the four chain pins | IO4, 5, 13, 14, 16–19, 21–23, 25–27, 32–36, 39 |
| Fast (interrupt) inputs | A8–A15, D10–D15, D50–D53, D2, D3, D18–D21; the others are read in the loop (about 1 ms) | all | all |
| Outputs | all inputs but D13; chain bits | the same; normally the chain | the inputs but IO34–39, and IO2, 12, 15 for lamps; chain bits |
| Clock step | 4 µs | 4 µs | 1 µs |
| Chain: data, clock, latch, OE | D44, D45, D46, D47 | D11, D13, D8, D10 | IO15, IO2, IO12, IO4 |
| Chips by default (`sr`) | 0 | 2 | 0 |
| Events kept (`ev`) | 64 | 24 | 512 |
| Store | EEPROM | EEPROM | NVS |

- D0/D1 (the serial port) and an ESP32's IO0, 1, 3 and 6–11 never have a role. While `sr` is not 0, the four chain pins have none either.
- An ESP32 refuses a `power` role on IO2, 5, 12, 14 and 15 (`E IO14 blips at boot: not for power`).
- The chain has **four wires**. OE has 10 k to 5 V (3V3 with an ESP32) and LATCH 10 k to GND, so no relay blips while the board restarts.
- Every output is written to its inactive level before it becomes an output, and the chain stays disabled until its first all-off image is latched.
- A pin without a role is an input without a pull-up. Only finder mode gives free pins a pull-up.

### Roles

Nine inputs and nine outputs per slot. A pin has one role, a role has one pin.

| | Names |
|---|---|
| Beams | `start`, `split1`–`split4`, `finish`; `lap1`, `lap2` (the second lane of a crossover) |
| Button | `marshal` |
| Outputs | `red1`–`red5`, `green`, `amber`, `power` (the relay, on = pulled in), `beep` |

The app maps a board's uid and slot to a stage of tonight's event. The board doesn't know stage names.

### Identity

`id` is one letter, the name people see ("Board A"). `uid` is 8 hex digits, written once by the app. The app keeps everything by uid, so another USB socket
changes nothing. `name` is optional, up to 20 characters. The identity has its own record: `FORGET` and a sketch update keep it.

---

## 3. Board → app

| Line | Meaning |
|---|---|
| `HELLO SFRALLY <fw> <proto> <board> id=<A\|-> uid=<hex\|->` | After a reset and in answer to `?`. |
| `CAPS <key>=<value> …` | Two lines after HELLO: `st` slots, `sp` splits per slot, `res` µs per clock step, `q` chain bits, `ev` events kept, `store`; and `f=` the features (`seq,start,cut,held,xb,finder,test,chain,name,noisy`). |
| `NAME <text>` | The board's name, if it has one. |
| `I ready` | The end of the hello block. Before it: a `Q` per slot with a role, `H 0 <s> <role> 1 <us>` per beam blocked now, `M 0 <s> 1 <us>` per button pressed now, and `I config empty` / `I config migrated`. Number 0 means a state, not an event. |
| `T <us>` | The clock, every 250 ms, only when nothing waits to be sent. |
| `X <seq> <s> <role> <us>` | A counted pass: the time of the edge itself. |
| `XB <seq> <s> <role> <us>` | A pass inside the blackout, not counted. Once per blackout. |
| `H <seq> <s> <role> <1\|0> <us>` | A car stands on a beam: `1` after `held` ms (`<us>` = when it broke the beam), `0` when the beam is clear again. |
| `M <seq> <s> <1\|0> <us>` | The marshal button is pressed / released. With `mb cut` the power is already off. |
| `CD <seq> <s> <t0> <go>` | A countdown started at `t0`; the go comes at `<go>`. |
| `GO <seq> <s> <us>` | The go: read right after the outputs were written. |
| `JS <seq> <s> <us>` | A jump start: the watched beam changed at `<us>`, before the go. |
| `RB <seq> <s> <us>` | The run began on the board (`beg`). Its max-time timer counts from here. |
| `FIN <seq> <s> <us>` | The board saw the finish (`fin`, `n`): the timer stopped, the power is off with `pf=1`. The app's engine decides the result. |
| `MT <seq> <s> <us>` | Max time: `<us>` = RB + max + add. With `cut=1` the power is off. |
| `Q <s> <pw> <lights> <state> <cause>` | A slot after every change (§5). |
| `S <1\|0>` | The safe state began / ended. |
| `N <s> <role> <1\|0>` | (sketch 1.0.2) A sensor keeps switching: 20 or more changes per 250 ms, three windows running. `0`: quiet again (a window with 5 at most). Told again after a hello. With 200 changes in one window its interrupt is taken away, so it cannot fill the edge buffer of the other beams; the loop reads the pin until it is quiet. |
| `K <seq>` | The answer to `!`, with the number of the last event (0 = none yet). |
| `F <pin> <0\|1> <us>` | Finder mode: a pin changed (looked at every 2 ms). |
| `IN <s> <role> <pin\|-> <inv> <blackout> <edge>` · `OUT <s> <role> <pin\|-> <inv>` | A function. |
| `SO <s> mb <cut\|rep>` · `O <key> <value>` · `ID <A\|-> <uid\|->` | A stage option, a global option, the identity. |
| `D. <n>` | The end of a dump of `<n>` lines. |
| `I <text>` | `ready`, `saved`, `loaded`, `config empty`, `config migrated`, `forgotten (not saved)`, `re <seq>`, `finder off`. |
| `E <text>` | A refused command and why, or a problem. |

Errors that answer no command: `edges lost` (more edges at once than the board could store; the board then reads its sensors again, so the next car counts), `queue full: lines lost`, `gone <seq>` (§6). All others answer the
last command: `bad pin D99`, `D22 in use: 1 red1`, `D44 drives the chain`, `Q9 is not on the chain (O sr)`, `D13 can't be an output`,
`bad value: x`, `bad role: x`, `bad stage: x`, `bad command: ARM`, `unknown key: x`, `unknown: X`, `too many fields`, `line too long`, `name too long`,
`too many tests at once`, `refused: stage 2 running`, `refused: stage 2 armed`, `refused: not armed, stage 2`, `refused: safe state`,
`refused: marshal stop`, `refused: the board has a uid`.

---

## 4. App → board

| Command | Meaning |
|---|---|
| `?` | The hello block again. |
| `!` | Keep-alive, every 500 ms. The first one arms the safe state. |
| `ID` · `ID <A-Z> [<uid>]` | Tell / set the identity, saved at once. A uid can be set once. |
| `NAME [<text>]` | Set (or clear) the name, saved at once. |
| `IN <s> <role> <pin\|-> [<inv> [<blackout> [<edge>]]]` | An input. Fields left out stay as they were. |
| `OUT <s> <role> <pin\|-> [<inv>]` | An output. |
| `SO <s> mb <cut\|rep>` | What a marshal press does on the board: cut (default) or report only. |
| `O <key> <value>` | A global option (below). |
| `DUMP` | Per slot its fitted functions and `SO`, then the options, the identity and `D. <n>`. |
| `SAVE` · `LOAD` · `FORGET` · `FORGET ALL` | Keep the configuration · go back to the saved one · every function without a pin and the defaults (not kept until `SAVE`) · the same, and wipe the identity. |
| `F <0\|1>` | Finder mode. It ends by itself after 10 minutes. |
| `TEST <s> <out> <ms>` · `TEST <s> LIGHTS <ms>` · `TEST PIN <pin> <ms>` · `TEST OFF` | One output, every lamp of a slot, any output pin or chain bit; 20–10000 ms, at most four at once. |
| `TEST <s> CD <style> <stepMs>` | A countdown on the lights and the beeper only. Its green stays 1 s. |
| `ARM <s> key=value …` | Prepare a run (§7). |
| `START <s> <style> <stepMs> <holdMs> [key=value …]` | Run the countdown now (§7). |
| `STOP <s>` | The app ended the run: the timer stops, state `f`. The power stays as it is. |
| `ABORT <s>` | Stop a countdown or run: power off, all reds, state `x`. |
| `CLR <s>` | Back to idle: power off, lights off, a marshal stop is over. |
| `P <s> <0\|1>` | The stage's power. `1` also ends a marshal stop or a max-time cut. |
| `L <s> <lights>` | The lights the app wants (codes of §5), not during a countdown. |
| `RE <seq>` | Send the events from `<seq>` again (§6). |

**Settings.** `inv`: an input `0` active LOW with pull-up, `1` active HIGH without; an output `0` active HIGH, `1` active LOW. `blackout`: 0–60000 ms after a
counted pass, default 20. `edge`: `b` counts when the beam breaks (default), `c` when it clears. A marshal button has neither.

| Option | Range | Default | |
|---|---|---|---|
| `glitch` | 0–10000 µs | 300 | a beam must stay changed this long to count; the reported time is still the edge's |
| `debounce` | 1–200 ms | 20 | the same for buttons |
| `held` | 50–5000 ms | 250 | a beam blocked this long has a car standing on it |
| `safe` | 0 or 1000–60000 ms | 2000 | without a keep-alive this long: the safe state. 0 = never |
| `sr` | 0–4 | §2 | chips in the 74HC595 chain |

**Refusals**

- While any slot of the board is armed, counting down or running: `IN`, `OUT`, `SO`, `O sr`, `SAVE`, `LOAD`, `FORGET`, `ID <A-Z>`, `NAME`. The board keeps timing with
  its old pins until the app can save.
- In the safe state: `ARM`, `START`, `P <s> 1`, `L`, a power test.
- After a marshal stop of the slot, until `P <s> 1` or `CLR <s>`: `ARM`, `START`, a power test.
- Tests on an armed or running slot.

---

## 5. A slot's state: `Q <s> <pw> <lights> <state> <cause>`

- `pw`: `0` / `1`, or `-` without a power role.
- `lights`: `0` off · `1`–`5` that many reds · `G` green · `S` all reds · `Y` amber · `A` every lamp · `T` a test.
- `state`: `i` idle · `a` armed · `c` countdown · `r` running · `f` finished · `m` max time · `j` a jump stopped it · `x` aborted.
- `cause`, why the power is held off: `-` the app · `m` marshal stop · `x` max time · `s` safe state · `j` jump · `f` finish · `t` a test runs.

**The marshal button** (`mb cut`): the stage's power goes off at once and all its reds come on, whatever the slot does. A countdown stops (state `x`). A run goes on
(state `r`), because its clock does. `P <s> 1` gives the power back, and in a run the lights it had.

**The safe state** is for the whole board: `safe` ms after the last `!`, every countdown and test stops, every power relay goes off, every slot shows its reds and no
max-time timer runs. Beams are still timed and events still numbered. The next `!` ends it. The power stays off and the reds on until the app asks.

---

## 6. Numbered events

`X XB H M CD GO JS RB FIN MT` have a number. The board keeps its last events. When the app misses one (the next number is too high, or `K` names a number it
has not had), it sends `RE <first missing>`. The board sends those events again with their own numbers and times, then `I re <last>`. Events it no longer has:
`E gone <seq>` once, then the oldest it has. The app holds later events back until the gap is closed, so the engine gets them in order, and marks a run with a lost
event "check it".

A reset starts at 1 with an empty history, and a run on the board is lost. An AVR resets whenever its port opens, so the app never closes the port during an event.

---

## 7. A run

**`ARM <s> key=value …`** → state `a`. Every key has a default.

| Key | Values (default first) | |
|---|---|---|
| `beg` | `s` · `l` · `g` · `p` | what begins the run: a pass on `start`, on a lap line, the go, or `P <s> 1` |
| `fin` | `f` · `l` · `-` | what finishes it: `finish` passes, lap-line passes (both lanes together), or nothing (the app sends `STOP`) |
| `n` | 1 (1–255) | how many of them. The pass that began the run is not one |
| `max` | 0 (–3600000 ms) | max time in board milliseconds, 0 = none |
| `add` | 0 (–5000 ms) | the margin after it |
| `cut` | `0` · `1` | cut the power at max + add |
| `pf` | `0` · `1` | power off at the finish |
| `go` | `0` · `1` | wait for the go: passes before it do not begin the run. For every start with a countdown |

The longest one, `ARM 4 beg=l fin=l n=255 max=3600000 add=5000 cut=1 pf=1 go=1`, has 60 characters.

**`START <s> <style> <stepMs> <holdMs> [j=…] [jb=…] [pw=…] [r=…]`** → state `c`, only from `a`. `stepMs` 200–5000, `holdMs` 0–20000 (0–10000 before sketch 1.0.1). With *r* reds (0–5, default 5):

| Style | Lights | Go at |
|---|---|---|
| `R` | red *k* on at t0 + (k−1)·step; at the go reds out, green on | t0 + r·step + hold |
| `G` | as `R`, but the wait starts at the last red: the engine's schedule (reds, then a random wait) | t0 + (r−1)·step + hold |
| `F` | as `G`; at the go all out, no green | t0 + (r−1)·step + hold |
| `C` | all reds at t0, one less every step; green at the go | t0 + r·step + hold |
| `T` | red at t0, then amber, green at the go | t0 + 2·step + hold |
| `N` | none, only the beeper | t0 + hold |

- The app picks a random wait and sends it as `holdMs`, so it knows the go in advance.
- The beeper: 0.1 s per step, 0.6 s at the go.
- `j`: a jump start `a` reports and stops (power off, all reds, state `j`; the app arms again) · `r` reports and goes on: the run then begins at the go · `-` nobody looks.
- `jb`: `b` the car stands behind the beam and breaks it · `c` it stands on the beam and clears it. The watched beam is the one that begins the run; with `beg=g` or
  `p` it is `start`, or the lap line without one. Only a change from t0 up to the go is a jump, by the time of its edge.
- `pw`: `g` power off now, on at the go · `n` on now · `-` leave it.

**Two cars at once.** A slot runs one car. A two-lane stage with a car on each lane takes two slots: the lap line of lane 1 is `lap1` of the first, that of lane 2
is `lap1` of the second, and each slot has its own lights, relay and max time. The app says to `ARM`, `START`, `L` and `P` which lane by the slot. This needs nothing new
in the sketch, so an Uno or a Nano (two slots) can do one such stage. With both lap lines on one slot (`lap1` and `lap2`) the board times both lanes, but it has one
set of lights and one relay: the start lights are then on the screen, and the relay is on while either car needs it.

**Max time.** The timer counts from `RB`. At `RB + max + add` without `FIN` or `STOP`: with `cut=1` power off, all reds, state `m`, cause `x`, then `MT`; with `cut=0` only `MT`.
The board only enforces the time; the rulebook in the app decides. If a pass is voided in the app during a run, the board may count one too many and not cut: the
app's own max time still does.

### Example: Board A (Mega), Stage 2, a climb with two splits

```
> ?
< HELLO SFRALLY 1.0.2 1 mega id=A uid=7F3A12C4
< CAPS st=4 sp=4 res=4 q=32 ev=64 store=eeprom
< CAPS f=seq,start,cut,held,xb,finder,test,chain,name,noisy
< NAME Hall board
< Q 1 0 0 i -
< Q 2 0 0 i -
< Q 3 0 0 i -
< I ready
< T 1204512
> !
< K 310
> ARM 2 beg=s fin=f n=1 max=120000 add=200 cut=1 pf=1 go=1
< Q 2 0 0 a -
> START 2 R 1000 0 j=a jb=b pw=g
< CD 311 2 4521000000 4526000000
< Q 2 0 1 c -              (… 2, 3, 4, 5: a red every second)
< GO 312 2 4526000004
< Q 2 1 G r -
< X 313 2 start 4526412310
< RB 314 2 4526412310
< X 315 2 split1 4534832310       8.420 s
< X 316 2 split2 4544362310       17.950 s
< X 317 2 finish 4552722310       26.310 s
< FIN 318 2 4552722310
< Q 2 0 G f f
> CLR 2
< Q 2 0 0 i -
```

Other outcomes:

```
< JS 77 2 4525870000         a jump, 0.130 s before the go
< Q 2 0 S j j
< MT 420 1 4800612310        max time on Stage 1: RB + 120.000 + 0.200 s
< Q 1 0 S m x
< M 90 3 1 5102334112        the marshal of Stage 3
< Q 3 0 S r m
< XB 501 3 lap2 5230014412   a double pulse
< S 1                        2 s without a keep-alive
< Q 1 0 S i s
```

---

## 8. The clock

- **Offset:** a tick that arrives at *a* gives d = a − T. The lowest d of the last 20 ticks had the least delay on the way.
- **Rate:** an Uno, a Nano and many Mega copies count up to 0.5 % too fast or too slow: 0.6 s on a 120 s stage. The lowest d of every 30 s lie on a line over the last 10
  minutes; its slope is the board's error. The app has a first value after 20 s, a good one (a few ppm) after 2 minutes, and keeps it with the uid for the next day.
- Every event of one run is put on the PC clock with the same offset and rate, taken at the run's first event. So a stage time is the board's own difference times its
  rate, without USB delays. `max` is converted to board milliseconds.
- The tick time going backwards, a HELLO nobody asked for, or two `K` in a row with an older number than the last event, is a restart. A tick that is only late is not: a
  page that stood still reads everything at once. Ticks more than 1 s late are left out of the offset, and only a lateness over 5 s that stays for 4 s means another clock.
- When the port was closed, the app remembers for 10 minutes where it was with the board (by uid). If the board's clock went on like the PC's, it is the same boot, and
  the app asks for what it missed with `RE`; else the runs on it are told as lost.

Targets, still to be measured on real boards: an edge on a fast pin within 60 µs (30 µs on an ESP32), a stage time of 120 s within 3 ms (5 ms on an Uno or Nano).

---

## 9. Versions

`<proto>` changes only when old parsers would break. New commands, lines, keys and fields at the end keep it at 1 and are announced in `CAPS f=`. `<fw>` is the
sketch's version.

| The board says | The app |
|---|---|
| the same fw | works in full |
| an older fw | shows amber and **never stops timing**. It goes by the features the board lists |
| a newer fw | works in full, with a quiet note |
| a newer proto | does not use the board: "needs a newer SlotForge Rally" |
| `HELLO SFMEGA` / `SFSTAGE` | another SlotForge sketch: offers the download |

| Missing feature | What the app does |
|---|---|
| `cut` | cuts at max time itself with `P <s> 0` |
| `start` | drives the lights with `L`, and judges a jump from the passes |
| `seq` | cannot ask for lost lines |
| `held`, `xb` | no "car on the line", no double-pulse hint |
| `finder`, `test` | those pages need a newer sketch |
| a sketch before 1.0.1, and a wait over 10 s | drives the lights of that countdown with `L`, as without `start` |

**An AVR's bootloader:** opening the port resets the board, and a byte that arrives in the first second keeps it in its bootloader. The app sends nothing until it hears the
board or 1.2 s have passed, and holds its lines while the board is silent for more than 0.4 s (at most 3 s). `ARM`, `START`, `P <s> 1` and tests are never sent late: they
fail at once.

---

## 10. The store

Two records, packed, little-endian, each with a magic, a version and a check byte. EEPROM: the identity at 0, the configuration at 32. NVS: namespace `sfrally`, keys `id`
and `cfg`.

```
Identity  u16 'RI'  u8 ver=1  u8 id ('A'–'Z', 0 none)  u32 uid (0 none)  char name[21]  u8 check                              30 bytes
Config    u16 'RC'  u8 ver=1  u8 board (1 mega, 2 uno/nano, 3 esp32)  u8 slots  u8 sr
          u16 glitch  u16 safe  u8 debounce  u16 held
          per slot: u8 mb, 9 × { u8 pin, u8 flags (1 inverted, 2 counts on release), u16 blackout }, 9 × { u8 pin, u8 flags }
          u8 check                                                         Mega 234 bytes, Uno / Nano 124, ESP32 179
```

A pin is its number (A0 = 54 on a Mega, 14 on an Uno), `0x80 + n` for `Qn`, `0xFF` for none. The check byte: start at 0x5A; for every byte rotate left by one and xor.
Another magic, check byte, board or an unknown version is empty: `I config empty`. An older known version keeps its pins: `I config migrated`. Saved pins are checked
again as if they came in commands.

---

## 11. Changes against the draft (2026-12-22)

1. **`ARM go=1`** is new. Without it a car that crosses the start beam while it is put on the line would begin the run before the countdown.
2. **Style `G` and `START r=`** are new. The engine lights 0–10 reds and waits 0.5–2 s after the last one; `R` waits at least a full step. The board has five reds: with
   more, the app sends five and a longer wait, so the green comes at the engine's moment.
3. **`K <seq>`** names the last event, so a lost last line before a silence is noticed within half a second.
4. **`H` and `M` in the hello block** have number 0 (a state). A pressed button is told too.
5. **`E gone`** is followed by the events that are left. `I re <last>` always ends the answer.
6. **The history** keeps the full time of an event, not only its low 32 bits: on an AVR an event older than 71 minutes would have come back with a wrong time.
7. **More refusals:** `ARM` and `L` in the safe state; `ARM`, `START` and a power test after a marshal stop; `ID` and `NAME` while a stage is armed or running (writing the
   EEPROM takes time).
8. **Settled where the draft was silent:** a marshal stop ends a countdown; with `j=r` a run that jumped begins at the go; `C` ends with its last red out before the hold;
   `TEST … CD` shows its green for 1 s; `F` reports are looked at every 2 ms; `I finder off`.
9. **`uid`** can be set once. Another needs `FORGET ALL`.
10. **Two cars at once** (2026-12-23): a slot for each lane, section 7. No new line in the protocol, no new sketch.
11. **Sketch 1.0.1** (2026-12-24): `holdMs` goes up to 20000. Ten reds 3 s apart need 20 s after the fifth lamp; before, the green came up to 10 s early. The app's side of a restart, a late tick and a closed port: section 8.
12. **Sketch 1.0.2** (2026-12-24): the check behind every line, `N` for a sensor that keeps switching, sensors read again after `edges lost` (before, the next car on
    that beam could be missed), and on an ESP32 a 74HC595 chain that stays off until its first image is in it.
