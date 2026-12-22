The behaviour of the SlotForge Rally board, once: run by the sketch's own logic (tools/rallyhost/test.cpp, npm run test:rally:firmware) and by the virtual
board (renderer/rallysim.ts, tests/rallysim.test.ts), as a Mega, an Uno and an ESP32. A line of a scenario:

  == title | mega uno esp32    a new scenario on a new, empty board (the boards after the bar; without it all three); the clock starts at 0
  use NAME                     the lines of a block defined with ":: NAME"
  > text                       a command to the board
  >> text                      a command whose answers do not matter here
  < text                       the next line it sends ("T" ticks are left out). * stands for one word; 5000000~ for a time up to 0.2 ms later
  <...                         every line it sent so far, whatever it is
  +300us  +20ms  +2s           time passes (steps after each other are one)
  pin B1 0                     the outside drives a pin LOW (a beam breaks, a button is pressed) or HIGH
  out P 1                      an output pin or chain bit must be HIGH (1) or LOW (0) now
  reboot                       a reset; what was saved stays
  # text                       a remark

Before anything else happens every line the board sent must have been named, so an unexpected line fails the scenario. $NAME in a text is a pin of
boards.txt.
