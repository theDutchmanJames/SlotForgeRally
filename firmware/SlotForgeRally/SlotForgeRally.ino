/*
  SlotForge Rally board 1.0.1 (protocol SFRALLY 1) - the beams, the start lights, the power relays and the marshal buttons of slot car rally stages,
  driven by SlotForge Rally over USB at 115200 baud. One sketch for four boards: the board you choose in the IDE picks its file.

  It timestamps every edge of every beam itself (pin interrupts: 4 us on an AVR, 1 us on an ESP32), for several stages at once. It runs the start countdown,
  sees a car that leaves early, cuts a stage's power at its max time or when its marshal presses the button, and switches everything off when the app goes
  quiet. The protocol is docs/slotforge-rally/PROTOCOL.md; the pins are set from the app and kept in the board (EEPROM, NVS on an ESP32).

  Files: rally_core.h (all the logic, plain C++, also run on a desktop by tools/rallyhost), board_mega.h (a Mega 2560), board_uno.h (an Uno or Nano: the
  outputs on a 74HC595 chain), board_esp32.h (an ESP32). The download from the app has only your board's file.
  Board: Arduino Mega or Mega 2560, Arduino Uno, Arduino Nano (a copy may need Processor "ATmega328P (Old Bootloader)"), or ESP32 Dev Module.
  No libraries beyond the board package. The version is SFR_FW_VERSION in rally_core.h.
  Licence: MIT. (c) SlotForge.
*/
#if defined(__AVR_ATmega2560__)
#include "board_mega.h"
#elif defined(__AVR_ATmega328P__)
#include "board_uno.h"
#elif defined(ARDUINO_ARCH_ESP32)
#include "board_esp32.h"
#else
#error "SlotForge Rally: choose the board Arduino Mega or Mega 2560, Arduino Uno, Arduino Nano, or ESP32 Dev Module (Tools > Board)"
#endif

static sfr::Core core;

void setup() {
  Serial.begin(115200);
  core.begin(&sfrhal::hw);  // (every output is written inactive before it becomes an output: no power, no lamp, no beep; then HELLO)
}

void loop() {
  // at most 64 bytes per pass, so the beams and the countdowns are looked at often even while the app sends a lot
  for (uint8_t n = 0; n < 64 && Serial.available() > 0; n++) core.onByte((char)Serial.read());
  sfrhal::drainEdges(core);
  core.poll();
}
