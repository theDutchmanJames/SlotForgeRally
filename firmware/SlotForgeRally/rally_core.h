// SlotForge Rally board - the logic of the sketch (docs/slotforge-rally/PROTOCOL.md, "SFRALLY" protocol 1), the same on every board.
//
// Pure C++11: no Arduino.h, no AVR registers, no heap, no String, no STL, no exceptions. It talks to the board only through sfr::Hw (a struct of function
// pointers), so the same code runs on a Mega 2560 (board_mega.h), an Uno or Nano (board_uno.h), an ESP32 (board_esp32.h) and on a desktop
// (tools/rallyhost/test.cpp: a simulated clock, pins, shift register and store). The board is chosen before this file is included: RALLY_BOARD_UNO (the
// ATmega328P), RALLY_BOARD_ESP32, else a Mega.
//
// What is in here: the pin tables, the stage slots with nine inputs and nine outputs each, the identity and the configuration (EEPROM / NVS), the command
// parser, the beams (glitch filter, counting edge, blackout, held) and the marshal button, a run per slot (arm, countdown on the lights, jump start,
// begin, finish, max-time power cut), tests, finder mode, the keep-alive safe state, numbered events with a history, the clock tick and the outputs
// (direct pins, or bits Q0..Q31 of a chain of 74HC595 shift registers).
//
// renderer/rallysim.ts is a line-for-line port of the behaviour in here: change both, and add a scenario in tests/rally-scenarios (both run them).
// Names: Arduino.h and the AVR headers define many short macros (B0, bit(), min(), INPUT, HIGH, ...), so everything here has a prefix or a long name.
#ifndef SFRALLY_CORE_H
#define SFRALLY_CORE_H

#include <stdint.h>
#include <string.h>
#if defined(__AVR__)
#include <avr/pgmspace.h>
#endif

#define SFR_FW_VERSION "1.0.2"
#define SFR_PROTO_VERSION 1

// (small helpers used in many places: one copy each, or the sketch would not fit a Nano's 30 KB)
#define SFR_NOINLINE __attribute__((noinline))

namespace sfr {

// Text the sketch sends is kept in flash on an AVR (an Uno or Nano has 2 KB of RAM, and a literal string would be copied into it); elsewhere it is an
// ordinary string. SFR_F("...") marks such a text. Never pass a plain "..." where a FlashStr is wanted.
struct FlashStr;
#if defined(__AVR__)
#define SFR_F(s) (reinterpret_cast<const sfr::FlashStr*>(PSTR(s)))
#define SFR_PROGMEM PROGMEM
inline char flashByte(const char* p) { return (char)pgm_read_byte(p); }
inline const char* flashPtr(const char* const* p) { return reinterpret_cast<const char*>(pgm_read_word(p)); }
#else
#define SFR_F(s) (reinterpret_cast<const sfr::FlashStr*>(s))
#define SFR_PROGMEM
inline char flashByte(const char* p) { return *p; }
inline const char* flashPtr(const char* const* p) { return *p; }
#endif

// ---- the boards ----
// Pin codes: a direct pin is its board number (Mega D0-D53 = 0-53, A0-A15 = 54-69; Uno/Nano D0-D13 = 0-13, A0-A5 = 14-19; ESP32 IOn = n); bit n of the
// 74HC595 chain is 0x80 + n (Q0 = output QA of the register next to the board); 0xFF = no pin.
static const uint8_t NOPIN = 0xFF, QBASE = 0x80, SR_MAX = 4, Q_MAX = 32;
#if defined(RALLY_BOARD_UNO)
static const uint8_t NPINS = 20, APIN0 = 14, MAX_D = 13, MAX_A = 5, NSLOTS = 2, BOARD_KIND = 2;
static const uint8_t SR_DATA = 11, SR_CLOCK = 13, SR_LATCH = 8, SR_OE = 10, SR_DEFAULT = 2;
#define SFR_HIST 24
#ifndef SFR_BOARD_NAME
#define SFR_BOARD_NAME "uno"
#endif
#define SFR_CAPS1 "CAPS st=2 sp=4 res=4 q=32 ev=24 store=eeprom"
#elif defined(RALLY_BOARD_ESP32)
static const uint8_t NPINS = 40, NSLOTS = 3, BOARD_KIND = 3;
static const uint8_t SR_DATA = 15, SR_CLOCK = 2, SR_LATCH = 12, SR_OE = 4, SR_DEFAULT = 0;
#define SFR_HIST 512
#define SFR_BOARD_NAME "esp32"
#define SFR_CAPS1 "CAPS st=3 sp=4 res=1 q=32 ev=512 store=nvs"
#else
static const uint8_t NPINS = 70, APIN0 = 54, MAX_D = 53, MAX_A = 15, NSLOTS = 4, BOARD_KIND = 1;
static const uint8_t SR_DATA = 44, SR_CLOCK = 45, SR_LATCH = 46, SR_OE = 47, SR_DEFAULT = 0;
#define SFR_HIST 64
#define SFR_BOARD_NAME "mega"
#define SFR_CAPS1 "CAPS st=4 sp=4 res=4 q=32 ev=64 store=eeprom"
#endif
#define SFR_CAPS2 "CAPS f=seq,start,cut,held,xb,finder,test,chain,name,noisy"

#if defined(RALLY_BOARD_ESP32)
// a classic ESP32 (DevKit / WROOM-32): IO6-11 are the flash, 1 and 3 the USB serial port, 0 the BOOT button; 34-39 are inputs only (no pull-ups); 2, 12
// and 15 are strapping pins, used as outputs only (a pull-up on IO12 at reset would select 1.8 V flash and the board would not start).
inline uint64_t pinBit(uint8_t p) { return 1ULL << p; }
static const uint64_t E32_USABLE = (1ULL << 2) | (1ULL << 4) | (1ULL << 5) | (1ULL << 12) | (1ULL << 13) | (1ULL << 14) | (1ULL << 15) | (1ULL << 16) |
                               (1ULL << 17) | (1ULL << 18) | (1ULL << 19) | (1ULL << 21) | (1ULL << 22) | (1ULL << 23) | (1ULL << 25) | (1ULL << 26) |
                               (1ULL << 27) | (1ULL << 32) | (1ULL << 33) | (1ULL << 34) | (1ULL << 35) | (1ULL << 36) | (1ULL << 39);
static const uint64_t E32_IN_ONLY = (1ULL << 34) | (1ULL << 35) | (1ULL << 36) | (1ULL << 39);
static const uint64_t E32_OUT_ONLY = (1ULL << 2) | (1ULL << 12) | (1ULL << 15);
static const uint64_t E32_BOOT_NOISE = (1ULL << 2) | (1ULL << 5) | (1ULL << 12) | (1ULL << 14) | (1ULL << 15);  // (they move while the chip starts)
inline bool pinExists(uint8_t p) { return p < NPINS && (E32_USABLE & pinBit(p)); }
inline bool pinCanIn(uint8_t p) { return pinExists(p) && !(E32_OUT_ONLY & pinBit(p)); }
inline bool pinCanOut(uint8_t p) { return pinExists(p) && !(E32_IN_ONLY & pinBit(p)); }
inline bool pinFast(uint8_t p) { return pinCanIn(p); }  // (every GPIO has an interrupt)
inline bool pinPowerOk(uint8_t p) { return !(p < NPINS && (E32_BOOT_NOISE & pinBit(p))); }
#else
// D0/D1 are the USB serial port. D13: the bootloader blinks its LED for about a second after every reset, so no relay or lamp there.
inline bool pinExists(uint8_t p) { return p >= 2 && p < NPINS; }
inline bool pinCanIn(uint8_t p) { return pinExists(p); }
inline bool pinCanOut(uint8_t p) { return pinExists(p) && p != 13; }
inline bool pinPowerOk(uint8_t) { return true; }
#if defined(RALLY_BOARD_UNO)
inline bool pinFast(uint8_t p) { return pinExists(p); }  // (every pin of the ATmega328P has a pin-change interrupt)
#else
// Mega - PCINT0: D10-D13, D50-D53; PCINT1: D14, D15; PCINT2: A8-A15; INT: D2, D3, D18-D21. Other pins are read in the loop.
inline bool pinFast(uint8_t p) { return p == 2 || p == 3 || (p >= 10 && p <= 15) || (p >= 18 && p <= 21) || (p >= 50 && p <= 53) || (p >= 62 && p <= 69); }
#endif
#endif
inline bool pinIsSr(uint8_t p) { return p == SR_DATA || p == SR_CLOCK || p == SR_LATCH || p == SR_OE; }

// ---- numbers ----
SFR_NOINLINE inline uint8_t fmtU32(uint32_t v, char* out) {
  char t[10];
  uint8_t n = 0;
  do { t[n++] = (char)('0' + v % 10); v /= 10; } while (v);
  for (uint8_t i = 0; i < n; i++) out[i] = t[n - 1 - i];
  out[n] = 0;
  return n;
}
// a 64-bit number: as a 32-bit one below 2^32 (the first 71 minutes of microseconds), else four digits at a time, divided by hand in steps of 16 bits (on an
// AVR both smaller and quicker than a 64-bit division)
inline uint8_t fmtU64(uint64_t v, char* out) {
  uint32_t hi = (uint32_t)(v >> 32), lo = (uint32_t)v;
  if (!hi) return fmtU32(lo, out);
  uint16_t w[4] = {(uint16_t)(hi >> 16), (uint16_t)hi, (uint16_t)(lo >> 16), (uint16_t)lo};
  char t[20];
  uint8_t at = 20, n = 0;
  while (at) {
    uint32_t rem = 0;
    for (uint8_t i = 0; i < 4; i++) {
      rem = (rem << 16) | w[i];
      w[i] = (uint16_t)(rem / 10000);
      rem %= 10000;
    }
    uint16_t r = (uint16_t)rem;
    for (uint8_t i = 0; i < 4; i++) { t[--at] = (char)('0' + r % 10); r /= 10; }
  }
  while (t[at] == '0') at++;
  while (at < 20) out[n++] = t[at++];
  out[n] = 0;
  return n;
}
// a decimal number of 1..9 digits, nothing else
SFR_NOINLINE inline bool parseU32(const char* s, uint32_t& v) {
  if (!s || !*s) return false;
  v = 0;
  uint8_t n = 0;
  for (; *s; s++) {
    if (*s < '0' || *s > '9' || ++n > 9) return false;
    v = v * 10 + (uint32_t)(*s - '0');
  }
  return true;
}
inline char lowerCh(char c) { return (c >= 'A' && c <= 'Z') ? (char)(c + 32) : c; }
SFR_NOINLINE inline char hexCh(uint8_t d) { return (char)(d < 10 ? '0' + d : 'A' + d - 10); }
// exactly eight hex digits
inline bool parseHex8(const char* s, uint32_t& v) {
  v = 0;
  for (uint8_t i = 0; i < 8; i++) {
    char c = lowerCh(s[i]);
    if (c >= '0' && c <= '9') v = (v << 4) | (uint32_t)(c - '0');
    else if (c >= 'a' && c <= 'f') v = (v << 4) | (uint32_t)(c - 'a' + 10);
    else return false;
  }
  return s[8] == 0;
}
// s equals the flash text p, case ignored
SFR_NOINLINE inline bool eqP(const char* s, const char* p) {
  for (;; s++, p++) {
    char f = flashByte(p);
    if (lowerCh(*s) != lowerCh(f)) return false;
    if (!f) return true;
  }
}
inline bool eqF(const char* s, const FlashStr* f) { return eqP(s, reinterpret_cast<const char*>(f)); }

// a pin's name: "D2", "A8", "IO13", "Q5", "-"; out needs 6 bytes
inline uint8_t pinName(uint8_t code, char* out) {
  if (code == NOPIN) { out[0] = '-'; out[1] = 0; return 1; }
  if (code & QBASE) { out[0] = 'Q'; return (uint8_t)(1 + fmtU32((uint32_t)(code & 0x7F), out + 1)); }
#if defined(RALLY_BOARD_ESP32)
  out[0] = 'I';
  out[1] = 'O';
  return (uint8_t)(2 + fmtU32(code, out + 2));
#else
  if (code >= APIN0) { out[0] = 'A'; return (uint8_t)(1 + fmtU32((uint32_t)(code - APIN0), out + 1)); }
  out[0] = 'D';
  return (uint8_t)(1 + fmtU32(code, out + 1));
#endif
}
// "-" -> NOPIN; "Q5" -> 0x85; Mega/Uno "D2", "A8"; ESP32 "IO13", "GPIO13", "G13", "D13" (case ignored). Only names the board has.
inline bool parsePin(const char* s, uint8_t& code) {
  if (!s || !*s) return false;
  if (s[0] == '-' && !s[1]) { code = NOPIN; return true; }
  uint32_t n;
  char c = lowerCh(s[0]);
  if (c == 'q') {
    if (!parseU32(s + 1, n) || n >= Q_MAX) return false;
    code = (uint8_t)(QBASE + n);
    return true;
  }
#if defined(RALLY_BOARD_ESP32)
  const char* d = s;
  if (c == 'g' && lowerCh(d[1]) == 'p' && lowerCh(d[2]) == 'i' && lowerCh(d[3]) == 'o') d += 4;
  else if (c == 'i' && lowerCh(d[1]) == 'o') d += 2;
  else if (c == 'g' || c == 'd') d += 1;
  else return false;
  if (!parseU32(d, n) || n >= NPINS || !pinExists((uint8_t)n)) return false;
  code = (uint8_t)n;
  return true;
#else
  if ((c != 'd' && c != 'a') || !parseU32(s + 1, n)) return false;
  if (c == 'd') {
    if (n > MAX_D) return false;
    code = (uint8_t)n;
  } else {
    if (n > MAX_A) return false;
    code = (uint8_t)(APIN0 + n);
  }
  return pinExists(code);  // (D0/D1, the serial port, are no pins of ours)
#endif
}

// micros() runs over after 71.6 minutes on an AVR: this keeps a 64-bit clock. extend() must be called at least once per 71 minutes (the loop does).
struct ClockExt {
  uint32_t last;
  uint32_t high;
  uint64_t extend(uint32_t now) {
    if (now < last) high++;
    last = now;
    return ((uint64_t)high << 32) | now;
  }
};
// the 64-bit time of an earlier 32-bit reading (an edge an interrupt timestamped, a pending change), given the 64-bit time now (less than 71 minutes later)
inline uint64_t extendFrom(uint64_t now64, uint32_t earlier32) { return now64 - (uint32_t)((uint32_t)now64 - earlier32); }

// ---- roles (the names are the protocol's) ----
static const uint8_t NROLES = 9, NIN = NSLOTS * NROLES, NOUT = NSLOTS * NROLES, NFN = NIN + NOUT;
enum InRole { IN_START, IN_SPLIT1, IN_SPLIT2, IN_SPLIT3, IN_SPLIT4, IN_FINISH, IN_LAP1, IN_LAP2, IN_MARSHAL };
enum OutRole { OUT_RED1, OUT_RED2, OUT_RED3, OUT_RED4, OUT_RED5, OUT_GREEN, OUT_AMBER, OUT_POWER, OUT_BEEP };

static const char NM_START[] SFR_PROGMEM = "start";
static const char NM_SPLIT1[] SFR_PROGMEM = "split1";
static const char NM_SPLIT2[] SFR_PROGMEM = "split2";
static const char NM_SPLIT3[] SFR_PROGMEM = "split3";
static const char NM_SPLIT4[] SFR_PROGMEM = "split4";
static const char NM_FINISH[] SFR_PROGMEM = "finish";
static const char NM_LAP1[] SFR_PROGMEM = "lap1";
static const char NM_LAP2[] SFR_PROGMEM = "lap2";
static const char NM_MARSHAL[] SFR_PROGMEM = "marshal";
static const char NM_RED1[] SFR_PROGMEM = "red1";
static const char NM_RED2[] SFR_PROGMEM = "red2";
static const char NM_RED3[] SFR_PROGMEM = "red3";
static const char NM_RED4[] SFR_PROGMEM = "red4";
static const char NM_RED5[] SFR_PROGMEM = "red5";
static const char NM_GREEN[] SFR_PROGMEM = "green";
static const char NM_AMBER[] SFR_PROGMEM = "amber";
static const char NM_POWER[] SFR_PROGMEM = "power";
static const char NM_BEEP[] SFR_PROGMEM = "beep";
static const char* const IN_NAMES[NROLES] SFR_PROGMEM = {NM_START, NM_SPLIT1, NM_SPLIT2, NM_SPLIT3, NM_SPLIT4, NM_FINISH, NM_LAP1, NM_LAP2, NM_MARSHAL};
static const char* const OUT_NAMES[NROLES] SFR_PROGMEM = {NM_RED1, NM_RED2, NM_RED3, NM_RED4, NM_RED5, NM_GREEN, NM_AMBER, NM_POWER, NM_BEEP};
static const char EV_X[] SFR_PROGMEM = "X";
static const char EV_XB[] SFR_PROGMEM = "XB";
static const char EV_H[] SFR_PROGMEM = "H";
static const char EV_M[] SFR_PROGMEM = "M";
static const char EV_CD[] SFR_PROGMEM = "CD";
static const char EV_GO[] SFR_PROGMEM = "GO";
static const char EV_JS[] SFR_PROGMEM = "JS";
static const char EV_RB[] SFR_PROGMEM = "RB";
static const char EV_FIN[] SFR_PROGMEM = "FIN";
static const char EV_MT[] SFR_PROGMEM = "MT";
enum EvType { E_X, E_XB, E_H, E_M, E_CD, E_GO, E_JS, E_RB, E_FIN, E_MT };
static const char* const EV_NAMES[] SFR_PROGMEM = {EV_X, EV_XB, EV_H, EV_M, EV_CD, EV_GO, EV_JS, EV_RB, EV_FIN, EV_MT};
inline int8_t findName(const char* s, const char* const* table, uint8_t n) {
  for (uint8_t i = 0; i < n; i++)
    if (eqP(s, flashPtr(&table[i]))) return (int8_t)i;
  return -1;
}

// ---- what is saved: the identity (its own record, so FORGET and a sketch update never lose it) and the configuration ----
#define SFR_PACKED __attribute__((packed))
static const uint8_t NAME_MAX_LEN = 20;
struct SFR_PACKED Identity {
  uint16_t magic;
  uint8_t version;
  uint8_t id;                    // 'A'..'Z', 0 none
  uint32_t uid;                  // 0 none
  char name[NAME_MAX_LEN + 1];   // printable, ended by 0
  uint8_t check;
};
struct SFR_PACKED InCfg {
  uint8_t pin;
  uint8_t flags;                 // bit 0: inverted (active HIGH), bit 1: counts on release
  uint16_t blackoutMs;
};
struct SFR_PACKED OutCfg {
  uint8_t pin;
  uint8_t flags;                 // bit 0: inverted (active LOW)
};
struct SFR_PACKED SlotCfg {
  uint8_t mb;                    // what a marshal press does: 0 cut, 1 report
  InCfg in[NROLES];
  OutCfg out[NROLES];
};
struct SFR_PACKED Config {
  uint16_t magic;
  uint8_t version;
  uint8_t board;                 // BOARD_KIND
  uint8_t nslots;
  uint8_t sr;                    // 74HC595s in the chain (0..4); 0 = none (the four chain pins are free)
  uint16_t glitchUs;
  uint16_t safeMs;
  uint8_t debounceMs;
  uint16_t heldMs;
  SlotCfg slot[NSLOTS];
  uint8_t check;                 // a checksum of every byte before it (must stay the last field)
};
static_assert(sizeof(Identity) == 30, "the identity must have the same bytes on every board and on a desktop, and fit in 32");
static_assert(sizeof(Config) == 14 + 55 * NSLOTS, "the saved configuration must have the same bytes on a board and on a desktop");
static const uint16_t ID_MAGIC = 0x4952, CFG_MAGIC = 0x4352;  // "RI", "RC"
static const uint8_t ID_VERSION = 1, CFG_VERSION = 1;
inline uint8_t checkByte(const uint8_t* b, uint16_t n) {
  uint8_t s = 0x5A;
  for (uint16_t i = 0; i < n; i++) s = (uint8_t)(((s << 1) | (s >> 7)) ^ b[i]);
  return s;
}
// a sensor that keeps switching (a loose wire, light that flickers): its level changes are counted per window. NOISE_EDGES or more in three windows running
// is a noisy sensor (N 1; one ragged pass can fall in two windows), until a window with NOISE_QUIET at most (N 0). NOISE_FLOOD in one window takes the
// pin's interrupt away at once, so it cannot fill the edge buffer of the other beams; the loop reads the pin until it is quiet.
static const uint32_t NOISE_US = 250000UL;
static const uint8_t NOISE_EDGES = 20, NOISE_QUIET = 5, NOISE_FLOOD = 200;
static const uint16_t GLITCH_DEFAULT = 300, GLITCH_LIMIT = 10000, SAFE_DEFAULT = 2000, SAFE_LOW = 1000, SAFE_LIMIT = 60000;
static const uint16_t HELD_DEFAULT = 250, HELD_LOW = 50, HELD_LIMIT = 5000, BLACKOUT_DEFAULT = 20, BLACKOUT_LIMIT = 60000;
static const uint8_t DEBOUNCE_DEFAULT = 20, DEBOUNCE_LIMIT = 200;
inline void configDefaults(Config& c) {
  memset(&c, 0, sizeof(c));
  c.magic = CFG_MAGIC;
  c.version = CFG_VERSION;
  c.board = BOARD_KIND;
  c.nslots = NSLOTS;
  c.sr = SR_DEFAULT;
  c.glitchUs = GLITCH_DEFAULT;
  c.safeMs = SAFE_DEFAULT;
  c.debounceMs = DEBOUNCE_DEFAULT;
  c.heldMs = HELD_DEFAULT;
  for (uint8_t s = 0; s < NSLOTS; s++)
    for (uint8_t r = 0; r < NROLES; r++) {
      c.slot[s].in[r].pin = NOPIN;
      c.slot[s].in[r].blackoutMs = r == IN_MARSHAL ? 0 : BLACKOUT_DEFAULT;
      c.slot[s].out[r].pin = NOPIN;
    }
}
static const uint32_t HOLD_LIMIT_MS = 20000;  // (what the rulebook can ask of five lamps: 10 reds 3 s apart, and 5 s of waiting after the last)
static const uint32_t TEST_LOW_MS = 20, TEST_LIMIT_MS = 10000, TICK_US = 250000UL, FINDER_US = 600000000UL;
static const uint32_t BEEP_SHORT_US = 100000UL, BEEP_LONG_US = 600000UL, TEST_GO_US = 1000000UL;
#ifndef SFR_SPIN_US
#define SFR_SPIN_US 1500  // a countdown step due this close is waited for in a tight loop, so the lamp switches within a few microseconds of its time
#endif

// ---- the hardware, as the core sees it ----
const uint8_t HWM_IN = 0, HWM_IN_PULLUP = 1, HWM_OUT = 2;  // (plain numbers, not an enum: they mix with uint8_t in ?: without a warning)
struct Hw {
  uint8_t (*readPin)(uint8_t pin);                    // a direct pin: 0 = low, 1 = high
  void (*writePin)(uint8_t pin, uint8_t level);       // (also before setMode(HWM_OUT): the level the pin starts with)
  void (*setMode)(uint8_t pin, uint8_t mode);         // HWM_IN, HWM_IN_PULLUP (an ESP32 IO34-39 has no pull-up: plain input), HWM_OUT
  void (*printLine)(const char* text);                // writes text and '\n'; only called when txFree() has room for both
  uint8_t (*txFree)(void);                            // bytes the serial port takes now without blocking (at most 255; an AVR's never says more than 63)
  uint64_t (*nowUs)(void);                            // microseconds since reset, 64-bit
  void (*idRead)(uint8_t* dst, uint16_t n);           // the identity record (never saved: anything, e.g. 0xFF)
  void (*idWrite)(const uint8_t* src, uint16_t n);
  void (*cfgRead)(uint8_t* dst, uint16_t n);          // the configuration record
  void (*cfgWrite)(const uint8_t* src, uint16_t n);
  void (*capture)(uint8_t pin, uint8_t on);           // timestamp this pin's edges in an interrupt (fast pins only); they come back as Core::onEdge
  void (*srSetup)(uint8_t nRegs);                     // the 74HC595 chain: n registers (0 = none: its pins become plain inputs). Outputs stay disabled (OE high)...
  void (*srWrite)(const uint8_t* img, uint8_t nRegs); // ...until the first srWrite has latched img (img[i] bit b = Q(8i+b)); then OE goes low
};

// a line being built: at most 62 characters (63 bytes with the '\n': an AVR's serial buffer never has room for more, and a longer line would wait forever)
static const uint8_t LINE_LIMIT = 62, TEXT_LIMIT = LINE_LIMIT - 4;  // (a line of the board: its text and the check behind it, " *CC")
struct LineBuf {
  char b[LINE_LIMIT + 1];
  uint8_t n;
  LineBuf() : n(0) { b[0] = 0; }
  void ch(char c) { if (n < TEXT_LIMIT) { b[n++] = c; b[n] = 0; } }
  SFR_NOINLINE void str(const char* s) { while (*s) ch(*s++); }
  SFR_NOINLINE void strP(const char* p) { for (char c = flashByte(p); c; c = flashByte(++p)) ch(c); }
  SFR_NOINLINE void str(const FlashStr* f) { strP(reinterpret_cast<const char*>(f)); }
  void sp() { ch(' '); }
  SFR_NOINLINE void num(uint32_t v) { char t[11]; fmtU32(v, t); str(t); }
  SFR_NOINLINE void spNum(uint32_t v) { sp(); num(v); }
  SFR_NOINLINE void num64(uint64_t v) { char t[21]; fmtU64(v, t); str(t); }
  SFR_NOINLINE void pin(uint8_t code) { char t[7]; pinName(code, t); str(t); }
  SFR_NOINLINE void hex8(uint32_t v) { for (int8_t i = 28; i >= 0; i = (int8_t)(i - 4)) { uint8_t d = (uint8_t)((v >> i) & 15); ch(hexCh(d)); } }
};

class Core {
 public:
  // ---- the sketch calls these ----
  void begin(const Hw* h);
  void onByte(char c);                                   // a byte from the serial port
  void onEdge(uint8_t pin, uint8_t level, uint64_t us);  // an edge an interrupt timestamped (ignored unless the pin is captured)
  void poll();                                           // every loop
  void captureLost() { capLost = resync = true; }        // the interrupt buffer ran over: poll reads the captured pins again

  // ---- read-only views (the host test) ----
  const Config& config() const { return C; }
  bool isSafe() const { return safe; }
  char slotState(uint8_t s) const { return S[s].state; }
  uint16_t lastSeq() const { return seq; }

 private:
  enum { I_RAW = 1, I_REP = 2, I_PEND = 4, I_LOCK = 8, I_XBSENT = 16, I_HELD = 32, I_CAPT = 64 };
  enum { N_HOT = 3, N_NOISY = 4, N_SAID = 8 };
  enum { T_FREE = 0, T_FN = 1, T_RAW = 2, T_LIGHTS = 3 };
  enum { CD_OFF = 0, CD_RUN = 1, CD_TEST = 2 };
#if defined(RALLY_BOARD_UNO)
  enum { NTESTS = 4, OUTQ = 192 };
#elif defined(RALLY_BOARD_ESP32)
  enum { NTESTS = 4, OUTQ = 2048 };
#else
  enum { NTESTS = 4, OUTQ = 512 };
#endif
  enum { ROOM = 110, MAXF = 12 };  // (long answers wait for this much room in the queue, so a burst of events still fits)
  struct Test {
    uint8_t kind;  // T_*
    uint8_t id;    // T_FN: output number; T_RAW: a pin code; T_LIGHTS: the slot
    uint32_t end;  // (low 32 bits of the clock: a test lasts at most 10 s)
  };
  struct Input {
    uint8_t st;    // I_*: RAW the pin level, REP blocked (filtered), PEND a change waiting, LOCK in its blackout, XBSENT, HELD said, CAPT by interrupt
    uint8_t edges; // level changes in this window (255 at most)
    uint8_t noise; // N_*: HOT how many windows running had many, NOISY, SAID the app was told
    uint32_t pendT, lockT, brkT;  // when the pending change began, the last counted pass, the last break (low 32 bits)
  };
  struct Event {   // (its number is its place: the ring holds the last events without gaps)
    uint32_t t;    // the low 32 bits of the time
    uint16_t x;    // the high bits of the time; CD: the countdown's length in ms
    uint8_t kind;  // EvType | slot << 4
    uint8_t role;  // the input role | 0x80 for H 1; M: 0/1; CD: the low 8 of the high bits of the time
  };
  struct Slot {
    char state;    // i a c r f m j x
    char cause;    // why the power is held off: - m x s j f
    char lights;   // 0 1-5 G S Y A
    char prev;     // the lights before a cut put the reds on
    bool power, mlatch, beep;
    // ARM
    char beg, fin;
    uint8_t n;
    bool cut, pf, needGo;
    uint32_t maxMs;
    uint16_t addMs;
    // START
    char style, j, jb, pw;
    uint8_t reds, cd, step, nsteps;  // cd: CD_*; step: the next one, nsteps = the go, nsteps + 1 = a test's end
    char cdLights;                   // (a test countdown's lamps)
    uint16_t stepMs;
    uint32_t t0, goIn;               // START's time, and the go after it
    bool gone, jumped, goNow;
    // the run
    bool begun, timing;
    uint8_t cnt;
    uint32_t rb, limit;              // when it began, and its max time with the margin (us: at most 3605 s, below 2^32)
    uint32_t beepEnd;
    char q[4];                       // the Q line as last sent: pw, lights, state, cause
  };

  const Hw* hw;
  Config C;
  uint8_t idLetter;                  // 'A'..'Z', 0 none
  uint32_t uid;                      // 0 none (the name stays in the store until it is asked for)
  uint8_t pinFn[NPINS];              // a direct pin -> its function (0xFF: none): inputs 0..NIN-1 = slot * 9 + InRole, outputs NIN + slot * 9 + OutRole
  Input in[NIN];
  Slot S[NSLOTS];
  uint8_t outLvl[(NOUT + 7) / 8];    // the level last written to each direct output pin
  uint8_t dirty, force;              // slots whose outputs may have changed / must be written again
  uint8_t srImg[SR_MAX];
  bool srDirty;
  Test tests[NTESTS];
  uint8_t finderLvl[(NPINS + 7) / 8];
  Event hist[SFR_HIST];
  uint16_t seq, histN;               // the last event's number; how many the ring holds
  uint16_t histAt;                   // where the next one goes
  bool safe, kaSeen, finder, capLost, resync, outLost, cfgEmpty, cfgMigrated, reOn;
  uint16_t reAt, reEnd;
  uint64_t clock;                    // the 64-bit time now (readNow). Everything else counts in its low 32 bits: no span in here is longer than 71 minutes
  uint32_t syncAt;                   // when the loop last read captured pins: an edge still in the buffer is not taken for older than that
  uint32_t noiseT;                   // when the window of the noisy sensors began
  uint32_t lastKa, nextTick, nextFinder, finderEnd;
  char line[LINE_LIMIT + 1];
  uint8_t lineLen;
  bool lineBad;
  char outq[OUTQ];
  uint16_t qHead, qTail;
  int16_t dumpAt, helloAt;           // -1: not running
  uint8_t dumpN;

  // ---- small helpers ----
  // (SFR_NOINLINE below on what builds a line: its 64 bytes are then on the stack only while it runs, not all the time as part of the loop; they are
  // not `inline`, so this file goes into one source file only)
  uint32_t readNow() { clock = hw->nowUs(); return (uint32_t)clock; }
  SFR_NOINLINE uint8_t fnPin(uint8_t fn) const { return fn < NIN ? C.slot[fn / NROLES].in[fn % NROLES].pin : C.slot[(fn - NIN) / NROLES].out[(fn - NIN) % NROLES].pin; }
  SFR_NOINLINE uint8_t fnFlags(uint8_t fn) const { return fn < NIN ? C.slot[fn / NROLES].in[fn % NROLES].flags : C.slot[(fn - NIN) / NROLES].out[(fn - NIN) % NROLES].flags; }
  SFR_NOINLINE void fnSet(uint8_t fn, uint8_t pin, uint8_t flags) {
    if (fn < NIN) { InCfg& c = C.slot[fn / NROLES].in[fn % NROLES]; c.pin = pin; c.flags = flags; }
    else { OutCfg& c = C.slot[(fn - NIN) / NROLES].out[(fn - NIN) % NROLES]; c.pin = pin; c.flags = flags; }
  }
  bool inv(uint8_t fn) const { return (fnFlags(fn) & 1) != 0; }
  bool blockedLevel(uint8_t fn, uint8_t lv) const { return inv(fn) ? lv != 0 : lv == 0; }
  bool srOwns(uint8_t p) const { return C.sr && pinIsSr(p); }
  uint8_t freeMode(uint8_t p) const { return finder && pinCanIn(p) ? HWM_IN_PULLUP : HWM_IN; }
  int8_t fnOfPin(uint8_t code) const { for (uint8_t f = 0; f < NFN; f++) if (fnPin(f) == code) return (int8_t)f; return -1; }
  SFR_NOINLINE bool tested(uint8_t kind, uint8_t id) const { for (uint8_t i = 0; i < NTESTS; i++) if (tests[i].kind == kind && tests[i].id == id) return true; return false; }
  bool busy(uint8_t s) const { char c = S[s].state; return c == 'a' || c == 'c' || c == 'r'; }
  SFR_NOINLINE bool hasRole(uint8_t s) const { for (uint8_t r = 0; r < NROLES; r++) if (C.slot[s].in[r].pin != NOPIN || C.slot[s].out[r].pin != NOPIN) return true; return false; }
  uint32_t filterUs(uint8_t i) const { return i % NROLES == IN_MARSHAL ? C.debounceMs * 1000UL : C.glitchUs; }
  void mark(uint8_t s) { dirty = (uint8_t)(dirty | (1u << s)); }

  uint16_t queueFree() const { return (uint16_t)(OUTQ - 1 - (uint16_t)((qHead + OUTQ - qTail) % OUTQ)); }
  void emit(const char* s);
  SFR_NOINLINE void emit(const FlashStr* f) { LineBuf b; b.str(f); emit(b.b); }
  SFR_NOINLINE void emitError(const FlashStr* a, const char* b = 0) { LineBuf l; l.str(SFR_F("E ")); l.str(a); if (b) l.str(b); emit(l.b); }
  SFR_NOINLINE void emitNum(const FlashStr* a, uint32_t v) { LineBuf l; l.str(a); l.num(v); emit(l.b); }
  SFR_NOINLINE void emitPinError(uint8_t code, const FlashStr* b) { LineBuf l; l.str(SFR_F("E ")); l.pin(code); l.str(b); emit(l.b); }
  SFR_NOINLINE void badValue(const char* v) { emitError(SFR_F("bad value: "), v); }
  SFR_NOINLINE void badCommand(const char* c) { emitError(SFR_F("bad command: "), c); }
  void event(uint8_t type, uint8_t slot, uint8_t role, uint32_t t, uint16_t x = 0);
  void eventLine(uint16_t n, uint8_t type, uint8_t slot, uint8_t role, uint64_t t, uint16_t cdMs);
  SFR_NOINLINE void emitQ(uint8_t s, bool always);
  void emitFn(uint8_t fn);
  void emitMb(uint8_t s);
  void emitId();
  void emitOption(uint8_t k);
  SFR_NOINLINE void flush();
  SFR_NOINLINE bool sendLine(char* b, uint8_t n);

  void readIdentity(Identity& r);
  void saveIdentity(const char* name);
  void loadConfig();
  const FlashStr* pinProblem(uint8_t fn, uint8_t code) const;
  void attach(uint8_t fn, uint32_t now);
  void detach(uint8_t fn);
  void attachAll(uint32_t now);
  void detachAll();
  SFR_NOINLINE void readCaptured(uint8_t fn) { inputLevel(fn, hw->readPin(fnPin(fn)) ? 1 : 0, syncAt); }
  void noiseWindow(uint8_t i, uint8_t p);
  void freePins();
  SFR_NOINLINE void inputLevel(uint8_t i, uint8_t lv, uint32_t t);
  SFR_NOINLINE void confirm(uint8_t i, uint32_t t);
  bool beforeGo(const Slot& x, uint32_t t) const;
  void jumpCheck(uint8_t s, uint8_t role, bool blocked, uint32_t t);
  void pass(uint8_t s, uint8_t role, uint32_t t);
  void beginRun(uint8_t s, uint32_t t);
  void cutPower(uint8_t s, char cause);
  void stopCountdown(uint8_t s) { S[s].cd = CD_OFF; S[s].beep = false; }
  void beepFor(uint8_t s, uint32_t now, uint32_t us) { S[s].beep = true; S[s].beepEnd = now + us; }
  uint32_t cdDue(const Slot& x) const;
  bool setupCountdown(uint8_t s, char style, uint8_t reds, uint32_t stepMs, uint32_t holdMs, uint32_t now, uint8_t mode);
  void stepCountdown(uint8_t s, uint32_t now);
  SFR_NOINLINE void countdowns(uint32_t& now);
  void enterSafe();
  void endTest(uint8_t i);
  void endSlotTests(uint8_t s);
  void endTests();
  void startTest(uint8_t kind, uint8_t id, uint32_t ms, uint32_t now);
  bool finderPin(uint8_t p) const { return pinCanIn(p) && !srOwns(p) && !(pinFn[p] != 0xFF && pinFn[p] >= NIN) && !tested(T_RAW, p); }
  void finderSet(bool on, uint32_t now);
  SFR_NOINLINE void finderScan(uint32_t now);
  bool outWanted(uint8_t s, uint8_t r) const;
  void refresh();
  SFR_NOINLINE void helloStep();
  SFR_NOINLINE void resendStep();
  void resendDone();
  SFR_NOINLINE void dumpStep();
  SFR_NOINLINE void tick(uint32_t now);
  bool refusedBusy(uint8_t only = 0xFF);
  void pinInUse(uint8_t code, uint8_t fn);
  bool refusedSafe();
  bool parseSlot(const char* t, uint8_t& s);
  SFR_NOINLINE void command(uint32_t now);
  void cmdArm(char** f, uint8_t nf);
  void cmdStart(char** f, uint8_t nf, uint32_t now);
  void cmdPower(uint8_t s, bool on, uint32_t now);
  void cmdTest(char** f, uint8_t nf, uint32_t now);
  void cmdIn(char** f, uint8_t nf, uint32_t now);
  void cmdOut(char** f, uint8_t nf, uint32_t now);
  void cmdPinSet(uint8_t fn, uint8_t code, uint8_t flags, uint32_t now);
  void cmdOption(char** f, uint8_t nf);
  void cmdName(char* t);
};

// ======================================================================================================================================================
inline void Core::begin(const Hw* h) {
  memset(this, 0, sizeof(*this));  // (a plain class: no virtuals, no constructors)
  hw = h;
  memset(pinFn, 0xFF, sizeof(pinFn));
  dumpAt = -1;
  for (uint8_t s = 0; s < NSLOTS; s++) {
    S[s].state = 'i';
    S[s].cause = '-';
    S[s].lights = S[s].prev = '0';
  }
  uint32_t now = readNow();
  {
    Identity r;
    readIdentity(r);
    idLetter = r.id;
    uid = r.uid;
  }
  loadConfig();
  // every output inactive before it becomes an output: no power, no lamp, no beep. The chain stays disabled (OE high) until refresh() latched its first image.
  hw->srSetup(C.sr);
  srDirty = true;
  for (uint8_t p = 0; p < NPINS; p++)
    if (pinExists(p) && !srOwns(p)) hw->setMode(p, HWM_IN);
  attachAll(now);
  refresh();
  nextTick = now + TICK_US;
  helloAt = 0;
  helloStep();
  flush();
}

inline void Core::readIdentity(Identity& r) {
  hw->idRead((uint8_t*)&r, sizeof(r));
  if (r.magic != ID_MAGIC || r.version != ID_VERSION || r.check != checkByte((const uint8_t*)&r, sizeof(r) - 1)) memset(&r, 0, sizeof(r));
  if (r.id < 'A' || r.id > 'Z') r.id = 0;
  r.name[NAME_MAX_LEN] = 0;
}
// the letter and the uid as they are here, and the name (0: the one in the store)
inline void Core::saveIdentity(const char* name) {
  Identity r;
  readIdentity(r);
  r.magic = ID_MAGIC;
  r.version = ID_VERSION;
  r.id = idLetter;
  r.uid = uid;
  if (name) strncpy(r.name, name, NAME_MAX_LEN);  // (fills up with zeros)
  r.check = checkByte((const uint8_t*)&r, sizeof(r) - 1);
  hw->idWrite((const uint8_t*)&r, sizeof(r));
}

// why function fn cannot have this pin (0: it can, or it is NOPIN)
inline const FlashStr* Core::pinProblem(uint8_t fn, uint8_t code) const {
  if (code == NOPIN) return 0;
  if (code & QBASE) {
    if (fn < NIN) return SFR_F(" is a chain output");
    return (code & 0x7F) < 8 * C.sr ? 0 : SFR_F(" is not on the chain (O sr)");
  }
  if (srOwns(code)) return SFR_F(" drives the chain");
  if (fn < NIN) return pinCanIn(code) ? 0 : SFR_F(" can't be an input");
  if (!pinCanOut(code)) return SFR_F(" can't be an output");
  if ((fn - NIN) % NROLES == OUT_POWER && !pinPowerOk(code)) return SFR_F(" blips at boot: not for power");
  return 0;
}

inline void Core::loadConfig() {
  cfgEmpty = cfgMigrated = false;
  hw->cfgRead((uint8_t*)&C, sizeof(C));
  if (C.magic != CFG_MAGIC || C.version > CFG_VERSION || C.board != BOARD_KIND || C.nslots != NSLOTS ||
      C.check != checkByte((const uint8_t*)&C, sizeof(C) - 1)) {
    configDefaults(C);
    cfgEmpty = true;
    return;
  }
  if (C.version == 0) {  // (the layout before 1.0.0: the same pins, no global options yet)
    C.version = CFG_VERSION;
    C.glitchUs = GLITCH_DEFAULT;
    C.safeMs = SAFE_DEFAULT;
    C.debounceMs = DEBOUNCE_DEFAULT;
    C.heldMs = HELD_DEFAULT;
    cfgMigrated = true;
  }
  // a saved configuration is checked again, as if each function came in an IN / OUT command
  if (C.sr > SR_MAX) C.sr = SR_DEFAULT;
  for (uint8_t f = 0; f < NFN; f++) {
    uint8_t code = fnPin(f);
    bool ok = !pinProblem(f, code);
    for (uint8_t g = 0; ok && g < f; g++)
      if (code != NOPIN && fnPin(g) == code) ok = false;
    if (!ok) fnSet(f, NOPIN, 0);
  }
  for (uint8_t s = 0; s < NSLOTS; s++) {
    if (C.slot[s].mb > 1) C.slot[s].mb = 0;
    for (uint8_t r = 0; r < IN_MARSHAL; r++)
      if (C.slot[s].in[r].blackoutMs > BLACKOUT_LIMIT) C.slot[s].in[r].blackoutMs = BLACKOUT_DEFAULT;
  }
  if (C.glitchUs > GLITCH_LIMIT) C.glitchUs = GLITCH_DEFAULT;
  if (C.safeMs != 0 && (C.safeMs < SAFE_LOW || C.safeMs > SAFE_LIMIT)) C.safeMs = SAFE_DEFAULT;
  if (C.debounceMs < 1 || C.debounceMs > DEBOUNCE_LIMIT) C.debounceMs = DEBOUNCE_DEFAULT;
  if (C.heldMs < HELD_LOW || C.heldMs > HELD_LIMIT) C.heldMs = HELD_DEFAULT;
}

// set a function's pin up (its pin is in C)
inline void Core::attach(uint8_t fn, uint32_t now) {
  uint8_t code = fnPin(fn);
  if (code == NOPIN) return;
  if (fn < NIN) {
    // an input: pulled up (a sensor or button that pulls the line LOW), unless inverted (active HIGH: it needs its own pull-down)
    in[fn].st = 0;
    in[fn].edges = 0;
    pinFn[code] = fn;
    hw->setMode(code, inv(fn) ? HWM_IN : HWM_IN_PULLUP);
    if (pinFast(code)) { hw->capture(code, 1); in[fn].st |= I_CAPT; }  // (capture first, then read: an edge in between only repeats the level read)
    uint8_t lv = hw->readPin(code) ? 1 : 0;
    if (lv) in[fn].st |= I_RAW;
    if (blockedLevel(fn, lv)) { in[fn].st |= I_REP; in[fn].brkT = now; }  // (a car already on the beam: blocked from now, not a pass)
    return;
  }
  uint8_t o = (uint8_t)(fn - NIN), s = (uint8_t)(o / NROLES), off = inv(fn) ? 1 : 0;
  mark(s);
  force = (uint8_t)(force | (1u << s));
  if (code & QBASE) return;  // (a chain bit: refresh() sets it)
  pinFn[code] = fn;
  hw->writePin(code, off);  // inactive first, so a relay never blips
  hw->setMode(code, HWM_OUT);
}

inline void Core::detach(uint8_t fn) {
  uint8_t code = fnPin(fn);
  if (code == NOPIN) return;
  if (fn < NIN) {
    if (in[fn].st & I_CAPT) hw->capture(code, 0);
    in[fn].st = 0;
  } else {
    mark((uint8_t)((fn - NIN) / NROLES));
    if (code & QBASE) {
      uint8_t q = (uint8_t)(code & 0x7F);
      srImg[q >> 3] = (uint8_t)(srImg[q >> 3] & ~(1u << (q & 7)));
      srDirty = true;
      return;
    }
    hw->writePin(code, inv(fn) ? 1 : 0);  // (switched off before it lets go)
  }
  pinFn[code] = 0xFF;
  hw->setMode(code, freeMode(code));
}
inline void Core::attachAll(uint32_t now) { for (uint8_t f = 0; f < NFN; f++) attach(f, now); }
inline void Core::detachAll() { for (uint8_t f = 0; f < NFN; f++) detach(f); }

// the pins without a function: plain inputs (no pull-up: a pull-up on the input of a relay module can pull it in); while finder mode listens they get
// their pull-ups, so beams and buttons to GND can be heard
inline void Core::freePins() {
  for (uint8_t p = 0; p < NPINS; p++)
    if (pinExists(p) && pinFn[p] == 0xFF && !srOwns(p) && !tested(T_RAW, p)) hw->setMode(p, freeMode(p));
}

// ---- the inputs ----
inline void Core::onEdge(uint8_t pin, uint8_t level, uint64_t us) {
  if (pin >= NPINS) return;
  uint8_t f = pinFn[pin];
  if (f >= NIN || !(in[f].st & I_CAPT)) return;
  if (in[f].edges < 255) in[f].edges++;
  // (a flood: its interrupt goes here, not in poll, which waits for the edge buffer to run empty)
  if (in[f].edges >= NOISE_FLOOD) { hw->capture(pin, 0); in[f].st = (uint8_t)(in[f].st & ~I_CAPT); }
  if (us > clock) clock = us;
  if ((int32_t)((uint32_t)us - syncAt) < 0) us = syncAt;
  inputLevel(f, level ? 1 : 0, (uint32_t)us);
}

// input i has level lv from time t. A change counts once the level has stayed the filter time (glitch, a button: debounce; confirm() gets the time of its
// edge); a change back sooner was a spike on a long wire, from a relay or a motor, and nothing is reported.
void Core::inputLevel(uint8_t i, uint8_t lv, uint32_t t) {
  Input& x = in[i];
  if (((x.st & I_RAW) ? 1 : 0) == lv) return;
  x.st ^= I_RAW;
  uint32_t filt = filterUs(i);
  if (x.st & I_PEND) {
    x.st = (uint8_t)(x.st & ~I_PEND);
    if ((uint32_t)(t - x.pendT) >= filt) confirm(i, x.pendT);  // (it lasted: it counts, ended before the loop looked)
  }
  if (blockedLevel(i, lv) != ((x.st & I_REP) != 0)) {
    if (filt == 0) { confirm(i, t); return; }
    x.st |= I_PEND;
    x.pendT = t;
  }
}

// input i changed (blocked <-> clear, pressed <-> released) at time t
void Core::confirm(uint8_t i, uint32_t t) {
  Input& x = in[i];
  x.st ^= I_REP;
  uint8_t s = (uint8_t)(i / NROLES), role = (uint8_t)(i % NROLES);
  bool blocked = (x.st & I_REP) != 0;
  if (role == IN_MARSHAL) {
    event(E_M, s, blocked ? 1 : 0, t);
    if (blocked && C.slot[s].mb == 0) {  // (cut: this stage's power off at once, all its reds on; a countdown stops)
      if (S[s].cd == CD_RUN) S[s].state = 'x';
      stopCountdown(s);
      S[s].mlatch = true;
      cutPower(s, 'm');
    }
    return;
  }
  if (blocked) x.brkT = t;
  const InCfg& c = C.slot[s].in[role];
  bool counted = false;
  if (blocked == ((c.flags & 2) == 0)) {  // the edge that counts
    if (!(x.st & I_LOCK) || (uint32_t)(t - x.lockT) >= (uint32_t)c.blackoutMs * 1000UL) {
      counted = true;
      x.st = (uint8_t)(x.st & ~(I_LOCK | I_XBSENT));
      if (c.blackoutMs) { x.st |= I_LOCK; x.lockT = t; }
      event(E_X, s, role, t);
    } else if (!(x.st & I_XBSENT)) {  // (the first one of this blackout)
      x.st |= I_XBSENT;
      event(E_XB, s, role, t);
    }
  }
  jumpCheck(s, role, blocked, t);
  if (counted) pass(s, role, t);
  if (!blocked && (x.st & I_HELD)) {
    x.st = (uint8_t)(x.st & ~I_HELD);
    event(E_H, s, role, t);
  }
}

// ---- a run ----
// t is in the countdown (an edge may be told after the go, by its glitch time)
inline bool Core::beforeGo(const Slot& x, uint32_t t) const { return (uint32_t)(t - x.t0) < x.goIn; }
// the car left before the go (the watched beam broke, or cleared)
inline void Core::jumpCheck(uint8_t s, uint8_t role, bool blocked, uint32_t t) {
  Slot& x = S[s];
  if (x.jumped || x.j == '-' || blocked != (x.jb == 'b') || !beforeGo(x, t)) return;
  if (!(x.state == 'c' || (x.state == 'r' && x.gone))) return;  // (r: the edge was before the go, its glitch time ran past it)
  // the beam the car leaves by: the one that begins the run; for a run that begins at the go or with the power: start, or a lap line without one
  bool laps = x.beg == 'l' || (x.beg != 's' && C.slot[s].in[IN_START].pin == NOPIN);
  if (laps ? (role != IN_LAP1 && role != IN_LAP2) : role != IN_START) return;
  x.jumped = true;
  event(E_JS, s, 0, t);
  if (x.j == 'a') {
    stopCountdown(s);
    x.state = 'j';
    x.timing = false;
    cutPower(s, 'j');
  } else if (x.state == 'r' && !x.begun) beginRun(s, x.t0 + x.goIn);
}

inline void Core::beginRun(uint8_t s, uint32_t t) {
  Slot& x = S[s];
  x.begun = true;
  x.state = 'r';
  x.cnt = 0;
  event(E_RB, s, 0, t);
  x.timing = x.maxMs != 0 && !safe;
  x.rb = t;
  x.limit = (x.maxMs + x.addMs) * 1000UL;
}

// a counted pass on a beam: does the run begin or finish with it?
inline void Core::pass(uint8_t s, uint8_t role, uint32_t t) {
  Slot& x = S[s];
  bool lap = role == IN_LAP1 || role == IN_LAP2;
  if (!x.begun) {
    if (!(x.state == 'a' && !x.needGo) && !(x.state == 'r' && !beforeGo(x, t))) return;
    if ((x.beg == 's' && role == IN_START) || (x.beg == 'l' && lap)) beginRun(s, t);
    return;
  }
  if (x.state != 'r' || !((x.fin == 'f' && role == IN_FINISH) || (x.fin == 'l' && lap))) return;
  if (++x.cnt < x.n) return;
  x.state = 'f';
  x.timing = false;
  event(E_FIN, s, 0, t);
  if (x.pf) {
    x.power = false;
    if (x.cause == '-') x.cause = 'f';
    mark(s);
  }
}

// the stage's power off, all its reds on, and why; the app switches it on again (P 1)
inline void Core::cutPower(uint8_t s, char cause) {
  Slot& x = S[s];
  endSlotTests(s);
  x.power = false;
  x.cause = safe ? 's' : cause;
  if (x.lights != 'S') x.prev = x.lights;
  x.lights = 'S';
  mark(s);
}

// ---- the countdown ----
// the next step, us after START
inline uint32_t Core::cdDue(const Slot& x) const {
  if (x.step < x.nsteps) return (uint32_t)x.step * x.stepMs * 1000UL;
  return x.step == x.nsteps ? x.goIn : x.goIn + TEST_GO_US;
}
// R reds then green, G the same with the wait after the last red, F lights out, C count down, T red-amber-green, N no lights
inline bool Core::setupCountdown(uint8_t s, char style, uint8_t reds, uint32_t stepMs, uint32_t holdMs, uint32_t now, uint8_t mode) {
  Slot& x = S[s];
  uint8_t gaps;
  switch (style) {
    case 'R': x.nsteps = reds; gaps = reds; break;
    case 'F':
    case 'G': x.nsteps = reds; gaps = reds ? (uint8_t)(reds - 1) : 0; break;
    case 'C': x.nsteps = (uint8_t)(reds + 1); gaps = reds; break;
    case 'T': x.nsteps = 2; gaps = 2; break;
    case 'N': x.nsteps = 1; gaps = 0; break;
    default: return false;
  }
  x.style = style;
  x.reds = reds;
  x.stepMs = (uint16_t)stepMs;
  x.t0 = now;
  x.goIn = (gaps * stepMs + holdMs) * 1000UL;
  x.step = 0;
  x.cd = mode;
  x.cdLights = '0';
  return true;
}
// every step of slot s due by now
inline void Core::stepCountdown(uint8_t s, uint32_t now) {
  Slot& x = S[s];
  while (x.cd != CD_OFF && (uint32_t)(now - x.t0) >= cdDue(x)) {
    mark(s);
    char& lamps = x.cd == CD_TEST ? x.cdLights : x.lights;
    if (x.step < x.nsteps) {
      uint8_t k = x.step++;
      if (x.style == 'C') lamps = (char)('0' + x.reds - k);
      else if (x.style == 'T') lamps = k ? 'Y' : '1';
      else if (x.style == 'N') lamps = '0';
      else lamps = (char)('1' + k);
      if (x.style != 'C' || k < x.reds) beepFor(s, now, BEEP_SHORT_US);
    } else if (x.step == x.nsteps) {
      lamps = (x.style == 'F' || x.style == 'N') ? '0' : 'G';
      beepFor(s, now, BEEP_LONG_US);
      if (x.cd == CD_TEST) { x.step++; continue; }
      x.cd = CD_OFF;
      x.state = 'r';
      x.gone = x.goNow = true;
      if (x.pw == 'g') x.power = true;
    } else x.cd = CD_OFF;  // (a test's green has burned long enough)
  }
}
// a step due within SFR_SPIN_US is waited for here; then its lamps are written, and the go's time is read right after
void Core::countdowns(uint32_t& now) {
  int32_t wait = 0x7FFFFFFF;  // (us to the next step of any slot; not after now: due)
  for (uint8_t s = 0; s < NSLOTS; s++)
    if (S[s].cd != CD_OFF) {
      int32_t w = (int32_t)(S[s].t0 + cdDue(S[s]) - now);
      if (w < wait) wait = w;
    }
  if (wait > SFR_SPIN_US) return;
  uint32_t from = now;
  while ((int32_t)(now - from) < wait) now = readNow();
  for (uint8_t s = 0; s < NSLOTS; s++) stepCountdown(s, now);
  refresh();
  uint32_t t = now = readNow();  // (the caller's now too: a run that begins at t must not look as if it began 71 minutes ago)
  for (uint8_t s = 0; s < NSLOTS; s++) {
    Slot& x = S[s];
    if (!x.goNow) continue;
    x.goNow = false;
    event(E_GO, s, 0, t);
    if (x.beg == 'g') beginRun(s, t);
    else if (x.jumped && (x.beg == 's' || x.beg == 'l')) beginRun(s, t);  // (it left early and may go on: its run counts from the go)
  }
}

// no keep-alive: every countdown stops, every power off, every stage all reds, no max-time timer; the beams go on being timed
inline void Core::enterSafe() {
  safe = true;
  endTests();
  emit(SFR_F("S 1"));
  for (uint8_t s = 0; s < NSLOTS; s++) {
    if (S[s].cd == CD_RUN) S[s].state = 'x';
    stopCountdown(s);
    S[s].timing = false;
    cutPower(s, 's');
  }
}

// ---- tests ----
inline void Core::endTest(uint8_t i) {
  uint8_t kind = tests[i].kind, id = tests[i].id;
  tests[i].kind = T_FREE;
  if (kind == T_FN) mark((uint8_t)(id / NROLES));
  else if (kind == T_LIGHTS) mark(id);
  else if (kind == T_RAW) {
    if (id & QBASE) {
      uint8_t q = (uint8_t)(id & 0x7F);
      srImg[q >> 3] = (uint8_t)(srImg[q >> 3] & ~(1u << (q & 7)));
      srDirty = true;
    } else {
      hw->writePin(id, 0);
      hw->setMode(id, freeMode(id));
      if (finder) {
        finderLvl[id >> 3] = (uint8_t)(finderLvl[id >> 3] & ~(1u << (id & 7)));
        if (hw->readPin(id)) finderLvl[id >> 3] = (uint8_t)(finderLvl[id >> 3] | (1u << (id & 7)));
      }
    }
  }
}
inline void Core::endSlotTests(uint8_t s) {
  for (uint8_t i = 0; i < NTESTS; i++)
    if ((tests[i].kind == T_FN && tests[i].id / NROLES == s) || (tests[i].kind == T_LIGHTS && tests[i].id == s)) endTest(i);
  if (S[s].cd == CD_TEST) { stopCountdown(s); mark(s); }
}
inline void Core::endTests() {
  for (uint8_t i = 0; i < NTESTS; i++)
    if (tests[i].kind != T_FREE) endTest(i);
  for (uint8_t s = 0; s < NSLOTS; s++) endSlotTests(s);
}
inline void Core::startTest(uint8_t kind, uint8_t id, uint32_t ms, uint32_t now) {
  int8_t k = -1;
  for (uint8_t i = 0; i < NTESTS; i++)
    if (tests[i].kind == kind && tests[i].id == id) k = (int8_t)i;
  for (uint8_t i = 0; k < 0 && i < NTESTS; i++)
    if (tests[i].kind == T_FREE) k = (int8_t)i;
  if (k < 0) { emitError(SFR_F("too many tests at once")); return; }
  if (tests[k].kind == T_FREE && kind == T_RAW) {
    if (id & QBASE) {
      uint8_t q = (uint8_t)(id & 0x7F);
      srImg[q >> 3] = (uint8_t)(srImg[q >> 3] | (1u << (q & 7)));
      srDirty = true;
    } else {  // (a pin with no function: an output for the test only)
      hw->writePin(id, 0);
      hw->setMode(id, HWM_OUT);
      hw->writePin(id, 1);
    }
  }
  tests[k].kind = kind;
  tests[k].id = id;
  tests[k].end = now + ms * 1000UL;
  if (kind == T_FN) mark((uint8_t)(id / NROLES));
  else if (kind == T_LIGHTS) mark(id);
}

// ---- finder mode ----
inline void Core::finderSet(bool on, uint32_t now) {
  finder = on;
  freePins();  // (the free pins get their pull-ups while the finder listens, and lose them after)
  if (!on) return;
  nextFinder = now + 2000;
  finderEnd = now + FINDER_US;
  for (uint8_t p = 0; p < NPINS; p++) {
    finderLvl[p >> 3] = (uint8_t)(finderLvl[p >> 3] & ~(1u << (p & 7)));
    if (finderPin(p) && hw->readPin(p)) finderLvl[p >> 3] = (uint8_t)(finderLvl[p >> 3] | (1u << (p & 7)));
  }
}
void Core::finderScan(uint32_t now) {
  nextFinder = now + 2000;  // (every 2 ms: a bouncing contact gives a few reports, not hundreds)
  for (uint8_t p = 0; p < NPINS; p++) {
    if (!finderPin(p)) continue;
    uint8_t lv = hw->readPin(p) ? 1 : 0, was = (uint8_t)((finderLvl[p >> 3] >> (p & 7)) & 1);
    if (lv == was) continue;
    if (queueFree() < ROOM) return;  // (the rest next time)
    finderLvl[p >> 3] = (uint8_t)(finderLvl[p >> 3] ^ (1u << (p & 7)));
    LineBuf b;
    b.str(SFR_F("F "));
    b.pin(p);
    b.spNum(lv);
    b.sp();
    b.num64(clock);
    emit(b.b);
  }
}

// ---- outputs ----
inline bool Core::outWanted(uint8_t s, uint8_t r) const {
  const Slot& x = S[s];
  if (tested(T_FN, (uint8_t)(s * NROLES + r))) return r != OUT_POWER || !safe;
  if (r == OUT_POWER) return x.power && !safe;
  if (r == OUT_BEEP) return x.beep;
  if (tested(T_LIGHTS, s)) return true;
  char l = x.cd == CD_TEST ? x.cdLights : x.lights;
  if (l == 'A') return true;
  if (r == OUT_GREEN) return l == 'G';
  if (r == OUT_AMBER) return l == 'Y';
  return l == 'S' || (l >= '1' && l <= '5' && r < l - '0');
}

// drive the outputs of the slots that changed: a direct pin is written only when its level changes, the chain once per change
inline void Core::refresh() {
  for (uint8_t s = 0; s < NSLOTS; s++) {
    if (!((dirty >> s) & 1)) continue;
    bool f = ((force >> s) & 1) != 0;
    for (uint8_t r = 0; r < NROLES; r++) {
      uint8_t code = C.slot[s].out[r].pin, o = (uint8_t)(s * NROLES + r), m = (uint8_t)(1u << (o & 7));
      if (code == NOPIN) continue;
      uint8_t lvl = outWanted(s, r) != ((C.slot[s].out[r].flags & 1) != 0) ? 1 : 0;
      if (code & QBASE) {
        uint8_t q = (uint8_t)(code & 0x7F), qm = (uint8_t)(1u << (q & 7));
        if (((srImg[q >> 3] & qm) ? 1 : 0) != lvl) { srImg[q >> 3] ^= qm; srDirty = true; }
      } else if (f || ((outLvl[o >> 3] & m) ? 1 : 0) != lvl) {
        hw->writePin(code, lvl);
        if (lvl) outLvl[o >> 3] = (uint8_t)(outLvl[o >> 3] | m);
        else outLvl[o >> 3] = (uint8_t)(outLvl[o >> 3] & ~m);
      }
    }
  }
  dirty = force = 0;
  if (srDirty) {
    srDirty = false;
    if (C.sr) hw->srWrite(srImg, C.sr);
  }
}

// ---- the serial line out: a queue, so a full TX buffer never blocks the loop (an event's time is taken at the event, not at the print) ----
inline void Core::emit(const char* s) {
  uint16_t n = (uint16_t)strlen(s);
  if (n + 1 > queueFree()) { outLost = true; return; }
  for (uint16_t i = 0; i <= n; i++) { outq[qHead] = i < n ? s[i] : '\n'; qHead = (uint16_t)((qHead + 1) % OUTQ); }
}
// a line with the check behind it: the CRC-8 (polynomial 0x07, start 0) of its text. A line that was damaged on its way is thrown away by the app, not
// believed. b has room for the check; false: the serial port has no room now
bool Core::sendLine(char* b, uint8_t n) {
  if (hw->txFree() < n + 5) return false;
  uint8_t c = 0;
  for (uint8_t k = 0; k < n; k++) {
    c ^= (uint8_t)b[k];
    for (uint8_t m = 0; m < 8; m++) c = (uint8_t)((c & 0x80) ? (c << 1) ^ 7 : c << 1);
  }
  b[n++] = ' ';
  b[n++] = '*';
  b[n++] = hexCh((uint8_t)(c >> 4));
  b[n++] = hexCh((uint8_t)(c & 15));
  b[n] = 0;
  hw->printLine(b);
  return true;
}
void Core::flush() {
  while (qTail != qHead) {
    char b[LINE_LIMIT + 1];
    uint8_t n = 0;
    uint16_t i = qTail;
    while (outq[i] != '\n') { if (n < TEXT_LIMIT) b[n++] = outq[i]; i = (uint16_t)((i + 1) % OUTQ); }
    if (!sendLine(b, n)) return;
    qTail = (uint16_t)((i + 1) % OUTQ);
  }
}

// an event: numbered, kept in the history, sent (a line lost to a full queue is asked for again with RE)
inline void Core::event(uint8_t type, uint8_t slot, uint8_t role, uint32_t t, uint16_t x) {
  seq = seq == 65535 ? 1 : (uint16_t)(seq + 1);
  Event& e = hist[histAt];
  uint64_t t64 = extendFrom(clock, t);
  uint16_t hi = (uint16_t)(t64 >> 32);
  e.t = t;
  e.kind = (uint8_t)(type | (slot << 4));
  e.x = type == E_CD ? x : hi;
  e.role = type == E_CD ? (uint8_t)hi : role;
  histAt = (uint16_t)((histAt + 1) % SFR_HIST);
  if (histN < SFR_HIST) histN++;
  eventLine(seq, type, slot, role, t64, x);
}
inline void Core::eventLine(uint16_t n, uint8_t type, uint8_t slot, uint8_t role, uint64_t t, uint16_t cdMs) {
  LineBuf b;
  b.strP(flashPtr(&EV_NAMES[type]));
  b.spNum(n);
  b.spNum((uint32_t)slot + 1);
  if (type <= E_H) { b.sp(); b.strP(flashPtr(&IN_NAMES[role & 0x7F])); }
  if (type == E_H) b.spNum(role >> 7);
  if (type == E_M) b.spNum(role);
  b.sp();
  b.num64(t);
  if (type == E_CD) { b.sp(); b.num64(t + cdMs * 1000UL); }
  emit(b.b);
}
inline void Core::resendDone() {
  reOn = false;
  emitNum(SFR_F("I re "), reEnd);
}
// RE: the events from reAt to reEnd again, as there is room
void Core::resendStep() {
  while (reOn && queueFree() >= ROOM) {
    uint16_t age = (uint16_t)(((uint32_t)seq + 65535UL - reAt) % 65535UL);
    if (age >= histN) {  // (gone from the ring: say so once, go on with the oldest it has)
      emitNum(SFR_F("E gone "), reAt);
      if ((uint16_t)(((uint32_t)seq + 65535UL - reEnd) % 65535UL) >= histN) reAt = reEnd;  // (all of them)
      else { reAt = (uint16_t)((((uint32_t)seq - 1 + 65535UL - (histN - 1)) % 65535UL) + 1); continue; }
      resendDone();
      return;
    }
    const Event& e = hist[(uint16_t)((histAt + (uint32_t)SFR_HIST - 1 - age) % SFR_HIST)];
    uint8_t type = (uint8_t)(e.kind & 15);
    uint32_t hi = e.x;
    if (type == E_CD) {  // (its high bits are cut to 8: 12 days)
      uint32_t nowHi = (uint32_t)(clock >> 32);
      hi = (nowHi & ~0xFFUL) | e.role;
      if (hi > nowHi) hi -= 256;
    }
    uint64_t t = ((uint64_t)hi << 32) | e.t;
    eventLine(reAt, type, (uint8_t)(e.kind >> 4), e.role, t, e.x);
    if (reAt == reEnd) { resendDone(); return; }
    reAt = reAt == 65535 ? 1 : (uint16_t)(reAt + 1);
  }
}

// Q: a slot's outputs and run state, when they changed
void Core::emitQ(uint8_t s, bool always) {
  Slot& x = S[s];
  bool lampTest = x.cd == CD_TEST, anyTest = lampTest;
  for (uint8_t i = 0; i < NTESTS; i++) {
    const Test& t = tests[i];
    if (t.kind == T_LIGHTS ? t.id != s : (t.kind != T_FN || t.id / NROLES != s)) continue;
    anyTest = true;
    if (t.kind == T_LIGHTS || t.id % NROLES <= OUT_AMBER) lampTest = true;
  }
  char q[4];
  q[0] = C.slot[s].out[OUT_POWER].pin == NOPIN ? '-' : outWanted(s, OUT_POWER) ? '1' : '0';
  q[1] = lampTest ? 'T' : x.lights;
  q[2] = x.state;
  q[3] = anyTest ? 't' : x.cause;
  if (!always && memcmp(q, x.q, 4) == 0) return;
  if (!always && !hasRole(s)) { memcpy(x.q, q, 4); return; }  // (a slot nobody uses says nothing)
  if (queueFree() < 24) return;  // (later)
  memcpy(x.q, q, 4);
  LineBuf b;
  b.str(SFR_F("Q "));
  b.num((uint32_t)s + 1);
  for (uint8_t i = 0; i < 4; i++) { b.sp(); b.ch(q[i]); }
  emit(b.b);
}
// a function's line: IN <s> <role> <pin> <inv> <blackout> <edge> or OUT <s> <role> <pin> <inv>
inline void Core::emitFn(uint8_t fn) {
  uint8_t o = (uint8_t)(fn < NIN ? fn : fn - NIN), s = (uint8_t)(o / NROLES), r = (uint8_t)(o % NROLES), fl = fnFlags(fn);
  LineBuf b;
  b.str(fn < NIN ? SFR_F("IN") : SFR_F("OUT"));
  b.spNum((uint32_t)s + 1);
  b.sp();
  b.strP(flashPtr(fn < NIN ? &IN_NAMES[r] : &OUT_NAMES[r]));
  b.sp();
  b.pin(fnPin(fn));
  b.spNum(fl & 1);
  if (fn < NIN) {
    b.spNum(C.slot[s].in[r].blackoutMs);
    b.str((fl & 2) ? SFR_F(" c") : SFR_F(" b"));
  }
  emit(b.b);
}
inline void Core::emitMb(uint8_t s) {
  LineBuf b;
  b.str(SFR_F("SO"));
  b.spNum((uint32_t)s + 1);
  b.str(C.slot[s].mb ? SFR_F(" mb rep") : SFR_F(" mb cut"));
  emit(b.b);
}
inline void Core::emitId() {
  LineBuf b;
  b.str(SFR_F("ID "));
  b.ch(idLetter ? (char)idLetter : '-');
  b.sp();
  if (uid) b.hex8(uid);
  else b.ch('-');
  emit(b.b);
}
inline void Core::emitOption(uint8_t k) {
  switch (k) {
    case 0: emitNum(SFR_F("O glitch "), C.glitchUs); break;
    case 1: emitNum(SFR_F("O debounce "), C.debounceMs); break;
    case 2: emitNum(SFR_F("O held "), C.heldMs); break;
    case 3: emitNum(SFR_F("O safe "), C.safeMs); break;
    default: emitNum(SFR_F("O sr "), C.sr); break;
  }
}

// HELLO, CAPS, NAME, a Q per slot with a role, an H (or M) with number 0 per beam blocked (or button pressed) now, the state of the store, "I ready"
void Core::helloStep() {
  while (helloAt >= 0 && queueFree() >= ROOM) {
    int16_t k = helloAt++;
    if (k == 0) {
      for (uint8_t i = 0; i < NIN; i++) in[i].noise = (uint8_t)(in[i].noise & ~N_SAID);  // (the noisy sensors are said again after it)
      LineBuf b;
      b.str(SFR_F("HELLO SFRALLY " SFR_FW_VERSION " "));
      b.num(SFR_PROTO_VERSION);
      b.str(SFR_F(" " SFR_BOARD_NAME " id="));
      b.ch(idLetter ? (char)idLetter : '-');
      b.str(SFR_F(" uid="));
      if (uid) b.hex8(uid);
      else b.ch('-');
      emit(b.b);
    } else if (k == 1) emit(SFR_F(SFR_CAPS1));
    else if (k == 2) emit(SFR_F(SFR_CAPS2));
    else if (k == 3) {
      Identity r;
      readIdentity(r);
      if (r.name[0]) { LineBuf b; b.str(SFR_F("NAME ")); b.str(r.name); emit(b.b); }
    } else if (k < 4 + NSLOTS) {
      uint8_t s = (uint8_t)(k - 4);
      if (hasRole(s)) emitQ(s, true);
      else { S[s].q[0] = '-'; S[s].q[1] = S[s].lights; S[s].q[2] = S[s].state; S[s].q[3] = S[s].cause; }
    } else if (k < 4 + NSLOTS + NIN) {
      uint8_t i = (uint8_t)(k - 4 - NSLOTS), r = (uint8_t)(i % NROLES);
      if (fnPin(i) == NOPIN || !(in[i].st & I_REP)) continue;
      if (r == IN_MARSHAL) { eventLine(0, E_M, (uint8_t)(i / NROLES), 1, clock, 0); continue; }
      in[i].st |= I_HELD;  // (its clearing is reported)
      eventLine(0, E_H, (uint8_t)(i / NROLES), (uint8_t)(r | 0x80), clock, 0);
    } else {
      if (cfgEmpty) emit(SFR_F("I config empty"));
      if (cfgMigrated) emit(SFR_F("I config migrated"));
      emit(SFR_F("I ready"));
      helloAt = -1;
    }
  }
}

// DUMP: per slot its fitted functions and its option, then the options, the identity and "D. <lines before it>"
void Core::dumpStep() {
  const int16_t per = 2 * NROLES + 1;
  while (dumpAt >= 0 && queueFree() >= ROOM) {
    int16_t k = dumpAt++;
    if (k < (int16_t)NSLOTS * per) {
      uint8_t s = (uint8_t)(k / per), r = (uint8_t)(k % per);
      if (r < 2 * NROLES) {
        uint8_t fn = (uint8_t)(s * NROLES + r + (r < NROLES ? 0 : NIN - NROLES));
        if (fnPin(fn) == NOPIN) continue;
        emitFn(fn);
      } else { if (!hasRole(s) && !C.slot[s].mb) continue; emitMb(s); }
      dumpN++;
      continue;
    }
    k = (int16_t)(k - (int16_t)NSLOTS * per);
    if (k < 5) emitOption((uint8_t)k);
    else if (k == 5) emitId();
    else {
      emitNum(SFR_F("D. "), dumpN);
      dumpAt = -1;
      return;
    }
    dumpN++;
  }
}

// the clock tick: printed straight away when nothing waits before it, so its time is as close to its sending as it can be
void Core::tick(uint32_t now) {
  if ((int32_t)(now - nextTick) < 0 || qTail != qHead || hw->txFree() < 24) return;
  LineBuf b;
  b.str(SFR_F("T "));
  readNow();
  b.num64(clock);
  sendLine(b.b, b.n);
  nextTick += TICK_US;
  if ((int32_t)(now - nextTick) >= 0) nextTick = now + TICK_US;  // (late by more than a tick: no burst of catch-up ticks)
}

// a window of the noisy sensors ended: input i, on pin p (or none)
inline void Core::noiseWindow(uint8_t i, uint8_t p) {
  Input& x = in[i];
  uint8_t n = x.edges;
  x.edges = 0;
  if (n >= NOISE_EDGES) {
    if ((x.noise & N_HOT) < N_HOT) x.noise++;
    if ((x.noise & N_HOT) == N_HOT) x.noise |= N_NOISY;
    return;
  }
  x.noise = (uint8_t)(x.noise & ~N_HOT);
  if (n > NOISE_QUIET) return;
  x.noise = (uint8_t)(x.noise & ~N_NOISY);
  if (p != NOPIN && pinFast(p) && !(x.st & I_CAPT)) {  // (quiet again: its interrupt back, then the level as it is now)
    hw->capture(p, 1);
    x.st |= I_CAPT;
    syncAt = noiseT;
    readCaptured(i);
  }
}

inline void Core::poll() {
  uint32_t now = readNow();
  bool lost = resync, window = (uint32_t)(now - noiseT) >= NOISE_US;
  resync = false;
  if (window) { noiseT = now; syncAt = now - NOISE_US; }  // (kept near: it is compared in 32 bits; every edge from before the last reading has come by now)
  if (lost) syncAt = now;
  // the inputs (captured ones come in through onEdge)
  for (uint8_t i = 0, s = 0, r = 0; i < NIN; i++, r++) {
    if (r == NROLES) { r = 0; s++; }
    uint8_t p = C.slot[s].in[r].pin;
    Input& x = in[i];
    if (window) noiseWindow(i, p);
    // N <s> <role> <1|0>: it keeps switching, or is quiet again; sent when there is room, never dropped and forgotten
    if (((x.noise & N_NOISY) != 0) != ((x.noise & N_SAID) != 0) && helloAt < 0 && queueFree() >= 24) {
      x.noise ^= N_SAID;
      LineBuf b;
      b.str(SFR_F("N "));
      b.num((uint32_t)s + 1);
      b.sp();
      b.strP(flashPtr(&IN_NAMES[r]));
      b.str((x.noise & N_SAID) ? SFR_F(" 1") : SFR_F(" 0"));
      emit(b.b);
    }
    if (p == NOPIN) continue;
    // (edges were lost: the level the core has may be wrong, and the next car's break would then look like no change)
    if (x.st & I_CAPT) { if (lost) readCaptured(i); }
    else {
      uint8_t lv = hw->readPin(p) ? 1 : 0;
      if (lv != ((x.st & I_RAW) ? 1 : 0) && x.edges < 255) x.edges++;
      inputLevel(i, lv, now);
    }
    // a change still there its filter time after it began counts now (a captured pin is read again: its edge back may still be in the capture buffer)
    if ((x.st & I_PEND) && (uint32_t)(now - x.pendT) >= filterUs(i) &&
        (!(x.st & I_CAPT) || (hw->readPin(p) ? 1 : 0) == ((x.st & I_RAW) ? 1 : 0))) {
      x.st = (uint8_t)(x.st & ~I_PEND);
      confirm(i, x.pendT);
    }
    if (r == IN_MARSHAL) continue;
    // (a break still pending may lie inside the blackout: the lock stays until it is settled)
    if ((x.st & (I_LOCK | I_PEND)) == I_LOCK && (uint32_t)(now - x.lockT) >= (uint32_t)C.slot[s].in[r].blackoutMs * 1000UL)
      x.st = (uint8_t)(x.st & ~(I_LOCK | I_XBSENT));
    if ((x.st & (I_REP | I_HELD)) == I_REP && (uint32_t)(now - x.brkT) >= C.heldMs * 1000UL) {
      x.st |= I_HELD;
      event(E_H, s, (uint8_t)(r | 0x80), x.brkT);
    }
  }
  if (kaSeen && !safe && C.safeMs && (uint32_t)(now - lastKa) >= C.safeMs * 1000UL) enterSafe();
  for (uint8_t i = 0; i < NTESTS; i++)
    if (tests[i].kind != T_FREE && (int32_t)(now - tests[i].end) >= 0) endTest(i);
  for (uint8_t s = 0; s < NSLOTS; s++)
    if (S[s].beep && (int32_t)(now - S[s].beepEnd) >= 0) { S[s].beep = false; mark(s); }
  if (finder && (int32_t)(now - finderEnd) >= 0) { finderSet(false, now); emit(SFR_F("I finder off")); }
  if (finder && (int32_t)(now - nextFinder) >= 0) finderScan(now);
  countdowns(now);
  // max time (as the board counts it: from RB, plus the margin)
  for (uint8_t s = 0; s < NSLOTS; s++) {
    Slot& x = S[s];
    if (!x.timing || (uint32_t)(now - x.rb) < x.limit) continue;
    x.timing = false;
    if (x.cut) { x.state = 'm'; cutPower(s, 'x'); }
    if (dirty) refresh();  // (the cut first, then the talking)
    event(E_MT, s, 0, x.rb + x.limit);
  }
  if (dirty || srDirty) refresh();
  // what the PC hears
  helloStep();
  if (helloAt < 0)
    for (uint8_t s = 0; s < NSLOTS; s++) emitQ(s, false);
  if (capLost && queueFree() >= ROOM) { capLost = false; emit(SFR_F("E edges lost")); }
  if (outLost && queueFree() >= ROOM) { outLost = false; emit(SFR_F("E queue full: lines lost")); }
  resendStep();
  dumpStep();
  flush();
  tick(now);
}

// ---- the serial line in ----
inline void Core::onByte(char c) {
  if (c != '\n' && (c < 0x20 || c > 0x7E)) return;  // (a CR, a NUL or other control byte never spoils a command)
  if (c == '\n') {
    if (lineBad) emit(SFR_F("E line too long"));
    else if (lineLen) { line[lineLen] = 0; command(readNow()); }
    lineLen = 0;
    lineBad = false;
    return;
  }
  if (lineBad) return;
  if (lineLen >= LINE_LIMIT) { lineBad = true; return; }  // (an over-long line is thrown away whole, never run cut short)
  line[lineLen++] = c;
}

// the configuration stays as it is while any stage of the board is armed or running
inline bool Core::refusedBusy(uint8_t only) {
  for (uint8_t s = 0; s < NSLOTS; s++)
    if (busy(s) && (only == 0xFF || only == s)) {
      LineBuf b;
      b.str(SFR_F("E refused: stage "));
      b.num((uint32_t)s + 1);
      b.str(S[s].state == 'a' ? SFR_F(" armed") : SFR_F(" running"));
      emit(b.b);
      return true;
    }
  return false;
}
inline bool Core::refusedSafe() {
  if (safe) emitError(SFR_F("refused: safe state"));
  return safe;
}
inline bool Core::parseSlot(const char* t, uint8_t& s) {
  if (t[0] < '1' || t[0] >= (char)('1' + NSLOTS) || t[1]) { emitError(SFR_F("bad stage: "), t); return false; }
  s = (uint8_t)(t[0] - '1');
  return true;
}
// "key=value" cut in two: the key ends at the '=', the value is returned ("" without one)
SFR_NOINLINE inline char* valueOf(char* kv) {
  while (*kv && *kv != '=') kv++;
  if (*kv) *kv++ = 0;
  return kv;
}
SFR_NOINLINE inline char oneOf(const char* v, const char* set) {  // v is one character of set (lower case), or 0
  char c = lowerCh(v[0]);
  if (!c || v[1]) return 0;
  for (; *set; set++)
    if (*set == c) return c;
  return 0;
}

void Core::command(uint32_t now) {
  if (lowerCh(line[0]) == 'n' && lowerCh(line[1]) == 'a' && lowerCh(line[2]) == 'm' && lowerCh(line[3]) == 'e' && (line[4] == ' ' || !line[4])) {
    cmdName(line + 4);  // (the rest of the line, spaces and all)
    return;
  }
  char* f[MAXF];
  uint8_t nf = 0;
  char* p = line;
  while (*p) {
    while (*p == ' ') p++;
    if (!*p) break;
    if (nf == MAXF) { emitError(SFR_F("too many fields")); return; }
    f[nf++] = p;
    while (*p && *p != ' ') p++;
    if (*p) *p++ = 0;
  }
  if (!nf) return;
  const char* c = f[0];
  uint8_t s = 0;
  if (eqF(c, SFR_F("?"))) {
    helloAt = 0;
  } else if (eqF(c, SFR_F("!"))) {
    kaSeen = true;
    lastKa = now;
    if (safe) { safe = false; emit(SFR_F("S 0")); }
    emitNum(SFR_F("K "), seq);
  } else if (eqF(c, SFR_F("ARM"))) {
    cmdArm(f, nf);
  } else if (eqF(c, SFR_F("START"))) {
    cmdStart(f, nf, now);
  } else if (eqF(c, SFR_F("STOP")) || eqF(c, SFR_F("ABORT")) || eqF(c, SFR_F("CLR"))) {
    char k = lowerCh(c[0]);
    if (nf != 2) { badCommand(c); return; }
    if (!parseSlot(f[1], s)) return;
    Slot& x = S[s];
    if (k == 's') {  // STOP: the app's engine ended the run; the power is the app's
      if (!busy(s)) return;
      if (x.state == 'c') x.lights = '0';
      stopCountdown(s);
      x.timing = false;
      x.state = 'f';
      mark(s);
      return;
    }
    endSlotTests(s);
    stopCountdown(s);
    x.timing = false;
    x.power = false;
    x.state = k == 'a' ? 'x' : 'i';
    if (k == 'a') x.lights = 'S';
    else {
      x.mlatch = false;
      x.begun = x.gone = false;
      if (!safe) { x.cause = '-'; x.lights = x.prev = '0'; }
    }
    mark(s);
  } else if (eqF(c, SFR_F("P"))) {
    if (nf != 3) { badCommand(c); return; }
    if (!parseSlot(f[1], s)) return;
    char v = oneOf(f[2], "01");
    if (!v) { badValue(f[2]); return; }
    cmdPower(s, v == '1', now);
  } else if (eqF(c, SFR_F("L"))) {
    if (nf != 3) { badCommand(c); return; }
    if (!parseSlot(f[1], s)) return;
    char v = oneOf(f[2], "012345gsya");
    if (!v) { badValue(f[2]); return; }
    if (refusedSafe()) return;
    if (S[s].state == 'c') { refusedBusy(s); return; }
    S[s].lights = v >= 'a' ? (char)(v - 32) : v;
    mark(s);
  } else if (eqF(c, SFR_F("RE"))) {
    uint32_t v;
    if (nf != 2 || !parseU32(f[1], v) || v < 1 || v > 65535UL) { badValue(nf > 1 ? f[1] : c); return; }
    reAt = (uint16_t)v;
    reEnd = seq;
    // (nothing after the last one: only the answer)
    reOn = seq != 0 && ((uint32_t)seq + 65535UL - v) % 65535UL < 32768UL;
    if (!reOn) resendDone();
  } else if (eqF(c, SFR_F("TEST"))) {
    cmdTest(f, nf, now);
  } else if (eqF(c, SFR_F("F"))) {
    char v = nf == 2 ? oneOf(f[1], "01") : 0;
    if (!v) { badCommand(c); return; }
    finderSet(v == '1', now);
  } else if (eqF(c, SFR_F("DUMP"))) {
    dumpAt = 0;
    dumpN = 0;
  } else if (eqF(c, SFR_F("O"))) {
    cmdOption(f, nf);
  } else if (eqF(c, SFR_F("ID")) && nf == 1) {
    emitId();
  } else if (eqF(c, SFR_F("ID"))) {
    char l = (char)(lowerCh(f[1][0]) - 32);
    uint32_t u = 0;
    if (nf > 3 || f[1][1] || l < 'A' || l > 'Z') { badValue(f[1]); return; }
    if (nf == 3 && (!parseHex8(f[2], u) || !u)) { badValue(f[2]); return; }
    if (refusedBusy()) return;
    if (nf == 3 && uid && uid != u) { emitError(SFR_F("refused: the board has a uid")); return; }
    idLetter = (uint8_t)l;
    if (nf == 3) uid = u;
    saveIdentity(0);
    emitId();
  } else if (eqF(c, SFR_F("IN"))) {
    cmdIn(f, nf, now);
  } else if (eqF(c, SFR_F("OUT"))) {
    cmdOut(f, nf, now);
  } else if (eqF(c, SFR_F("SO"))) {
    if (nf != 4) { badCommand(c); return; }
    if (!parseSlot(f[1], s)) return;
    if (!eqF(f[2], SFR_F("mb"))) { emitError(SFR_F("unknown key: "), f[2]); return; }
    bool rep = eqF(f[3], SFR_F("rep"));
    if (!rep && !eqF(f[3], SFR_F("cut"))) { badValue(f[3]); return; }
    if (refusedBusy()) return;
    C.slot[s].mb = rep ? 1 : 0;
    emitMb(s);
  } else if (eqF(c, SFR_F("SAVE"))) {
    if (refusedBusy()) return;
    C.check = checkByte((const uint8_t*)&C, sizeof(C) - 1);
    hw->cfgWrite((const uint8_t*)&C, sizeof(C));
    cfgEmpty = cfgMigrated = false;
    emit(SFR_F("I saved"));
  } else if (eqF(c, SFR_F("LOAD")) || eqF(c, SFR_F("FORGET"))) {
    bool load = lowerCh(c[0]) == 'l', all = nf == 2 && !load && eqF(f[1], SFR_F("ALL"));
    if (nf > 1 && !all) { badCommand(c); return; }
    if (refusedBusy()) return;
    endTests();
    detachAll();
    if (load) loadConfig();
    else configDefaults(C);
    memset(srImg, 0, sizeof(srImg));
    srDirty = true;
    hw->srSetup(C.sr);
    freePins();
    attachAll(now);
    if (all) {
      idLetter = 0;
      uid = 0;
      saveIdentity("");
      emitId();
    }
    if (!load) emit(SFR_F("I forgotten (not saved)"));
    else if (cfgEmpty) emit(SFR_F("I config empty"));
    else emit(SFR_F("I loaded"));
  } else {
    emitError(SFR_F("unknown: "), c);
  }
}

inline void Core::cmdName(char* t) {
  while (*t == ' ') t++;
  uint8_t n = (uint8_t)strlen(t);
  while (n && t[n - 1] == ' ') n--;
  t[n] = 0;
  if (n > NAME_MAX_LEN) { emitError(SFR_F("name too long")); return; }
  if (refusedBusy()) return;
  saveIdentity(t);
  LineBuf b;
  b.str(SFR_F("NAME"));
  if (n) { b.sp(); b.str(t); }
  emit(b.b);
}

// ARM <s> beg=s|l|g|p fin=f|l|- n=1..255 max=<ms> add=<ms> cut=0|1 pf=0|1 go=0|1
inline void Core::cmdArm(char** f, uint8_t nf) {
  uint8_t s;
  if (nf < 2) { badCommand(f[0]); return; }
  if (!parseSlot(f[1], s)) return;
  char beg = 's', fin = 'f', cut = '0', pf = '0', go = '0';
  uint32_t n = 1, mx = 0, add = 0;
  for (uint8_t i = 2; i < nf; i++) {
    char* v = valueOf(f[i]);
    bool ok;
    const char* k = f[i];
    if (eqF(k, SFR_F("beg"))) ok = (beg = oneOf(v, "slgp")) != 0;
    else if (eqF(k, SFR_F("fin"))) ok = (fin = oneOf(v, "fl-")) != 0;
    else if (eqF(k, SFR_F("n"))) ok = parseU32(v, n) && n >= 1 && n <= 255;
    else if (eqF(k, SFR_F("max"))) ok = parseU32(v, mx) && mx <= 3600000UL;
    else if (eqF(k, SFR_F("add"))) ok = parseU32(v, add) && add <= 5000;
    else if (eqF(k, SFR_F("cut"))) ok = (cut = oneOf(v, "01")) != 0;
    else if (eqF(k, SFR_F("pf"))) ok = (pf = oneOf(v, "01")) != 0;
    else if (eqF(k, SFR_F("go"))) ok = (go = oneOf(v, "01")) != 0;
    else { emitError(SFR_F("unknown key: "), k); return; }
    if (!ok) { badValue(v); return; }
  }
  Slot& x = S[s];
  if (refusedSafe()) return;
  if (x.state == 'c' || x.state == 'r') { refusedBusy(s); return; }
  if (x.mlatch) { emitError(SFR_F("refused: marshal stop")); return; }
  endSlotTests(s);
  x.beg = beg;
  x.fin = fin;
  x.n = (uint8_t)n;
  x.maxMs = mx;
  x.addMs = (uint16_t)add;
  x.cut = cut == '1';
  x.pf = pf == '1';
  x.needGo = go == '1';
  x.begun = x.gone = x.jumped = x.timing = false;
  x.t0 = x.goIn = 0;
  // (what the last run left: its reds or its green go out, its reason for no power is over; the lights the app chose stay)
  if (x.state != 'i' || x.cause != '-') x.lights = '0';
  x.cause = '-';
  x.state = 'a';
  mark(s);
}

// START <s> <style> <stepMs> <holdMs> [j=-|r|a] [jb=b|c] [pw=g|n|-] [r=0..5]
inline void Core::cmdStart(char** f, uint8_t nf, uint32_t now) {
  uint8_t s;
  uint32_t step, hold, reds = 5;
  if (nf < 5) { badCommand(f[0]); return; }
  if (!parseSlot(f[1], s)) return;
  char style = oneOf(f[2], "rgfctn"), j = 'a', jb = 'b', pw = 'g';
  if (!style) { badValue(f[2]); return; }
  if (!parseU32(f[3], step) || step < 200 || step > 5000) { badValue(f[3]); return; }
  if (!parseU32(f[4], hold) || hold > HOLD_LIMIT_MS) { badValue(f[4]); return; }
  for (uint8_t i = 5; i < nf; i++) {
    char* v = valueOf(f[i]);
    bool ok;
    const char* k = f[i];
    if (eqF(k, SFR_F("j"))) ok = (j = oneOf(v, "-ra")) != 0;
    else if (eqF(k, SFR_F("jb"))) ok = (jb = oneOf(v, "bc")) != 0;
    else if (eqF(k, SFR_F("pw"))) ok = (pw = oneOf(v, "gn-")) != 0;
    else if (eqF(k, SFR_F("r"))) ok = parseU32(v, reds) && reds <= 5;
    else { emitError(SFR_F("unknown key: "), k); return; }
    if (!ok) { badValue(v); return; }
  }
  Slot& x = S[s];
  if (refusedSafe()) return;
  if (x.mlatch) { emitError(SFR_F("refused: marshal stop")); return; }
  if (x.state != 'a') { emitError(SFR_F("refused: not armed, stage "), f[1]); return; }
  endSlotTests(s);
  x.j = j;
  x.jb = jb;
  x.pw = pw;
  x.gone = x.jumped = false;
  x.cause = '-';
  x.lights = '0';
  if (pw != '-') x.power = pw == 'n';
  setupCountdown(s, (char)(style - 32), (uint8_t)reds, step, hold, now, CD_RUN);
  x.state = 'c';
  mark(s);
  event(E_CD, s, 0, now, (uint16_t)(x.goIn / 1000UL));
}

// P <s> <0|1>: 1 also ends a marshal stop or a max-time cut (the Director decided); the lights go back to what they were in a run, else off
inline void Core::cmdPower(uint8_t s, bool on, uint32_t now) {
  Slot& x = S[s];
  if (on) {
    if (refusedSafe()) return;
    if (x.lights == 'S' && x.cause != '-' && x.cause != 'f') x.lights = x.state == 'r' ? x.prev : '0';
    x.cause = '-';
    x.mlatch = false;
  }
  x.power = on;
  mark(s);
  if (on && x.beg == 'p' && !x.begun && ((x.state == 'a' && !x.needGo) || (x.state == 'r' && x.gone))) {
    refresh();
    beginRun(s, now);
  }
}

// TEST <s> <out>|LIGHTS <ms> | TEST <s> CD <style> <stepMs> | TEST PIN <pin> <ms> | TEST OFF
inline void Core::cmdTest(char** f, uint8_t nf, uint32_t now) {
  uint32_t ms;
  uint8_t s, o;
  if (nf == 2 && eqF(f[1], SFR_F("OFF"))) { endTests(); return; }
  if (nf < 4 || nf > 5) { badCommand(f[0]); return; }
  bool cd = nf == 5;
  if (!parseU32(f[nf - 1], ms)) { badValue(f[nf - 1]); return; }
  if (!cd && eqF(f[1], SFR_F("PIN"))) {
    uint8_t code;
    if (!parsePin(f[2], code) || code == NOPIN) { emitError(SFR_F("bad pin "), f[2]); return; }
    int8_t fn = fnOfPin(code);
    if (fn >= 0 && fn < (int8_t)NIN) { emitPinError(code, SFR_F(" is an input")); return; }
    const FlashStr* why = pinProblem(NIN, code);
    if (why) { emitPinError(code, why); return; }
    if (ms < TEST_LOW_MS) ms = TEST_LOW_MS;
    if (ms > TEST_LIMIT_MS) ms = TEST_LIMIT_MS;
    if (fn < 0) { startTest(T_RAW, code, ms, now); return; }
    o = (uint8_t)(fn - NIN);
    s = (uint8_t)(o / NROLES);
  } else {
    if (!parseSlot(f[1], s)) return;
    if (cd) {
      char style = oneOf(f[3], "rgfctn");
      if (!eqF(f[2], SFR_F("CD"))) { badCommand(f[0]); return; }
      if (!style) { badValue(f[3]); return; }
      if (ms < 200 || ms > 5000) { badValue(f[4]); return; }
      if (refusedBusy(s)) return;
      endSlotTests(s);
      setupCountdown(s, (char)(style - 32), 5, ms, 0, now, CD_TEST);
      mark(s);
      return;
    }
    if (ms < TEST_LOW_MS) ms = TEST_LOW_MS;
    if (ms > TEST_LIMIT_MS) ms = TEST_LIMIT_MS;
    if (eqF(f[2], SFR_F("LIGHTS"))) {
      if (refusedBusy(s)) return;
      startTest(T_LIGHTS, s, ms, now);
      return;
    }
    int8_t r = findName(f[2], OUT_NAMES, NROLES);
    if (r < 0) { emitError(SFR_F("bad role: "), f[2]); return; }
    o = (uint8_t)(s * NROLES + r);
  }
  if (refusedBusy(s)) return;
  if (o % NROLES == OUT_POWER) {
    if (refusedSafe()) return;
    if (S[s].mlatch) { emitError(SFR_F("refused: marshal stop")); return; }
  }
  startTest(T_FN, o, ms, now);
}

inline void Core::pinInUse(uint8_t code, uint8_t fn) {
  LineBuf b;
  uint8_t k = (uint8_t)(fn % NROLES);
  b.str(SFR_F("E "));
  b.pin(code);
  b.str(SFR_F(" in use: "));
  b.num((uint32_t)((fn % NIN) / NROLES) + 1);
  b.sp();
  b.strP(flashPtr(fn < NIN ? &IN_NAMES[k] : &OUT_NAMES[k]));
  emit(b.b);
}

// a function gets a pin (or none), after every check
inline void Core::cmdPinSet(uint8_t fn, uint8_t code, uint8_t flags, uint32_t now) {
  uint8_t old = fnPin(fn), oldInv = (uint8_t)(fnFlags(fn) & 1);
  if (old == code && oldInv == (flags & 1)) { fnSet(fn, code, flags); return; }  // (the pin and its state stay)
  for (uint8_t i = 0; i < NTESTS; i++)
    if ((tests[i].kind == T_RAW && tests[i].id == code) || (fn >= NIN && tests[i].kind == T_FN && tests[i].id == fn - NIN)) endTest(i);
  detach(fn);
  fnSet(fn, code, flags);
  attach(fn, now);
}

// IN <s> <role> <pin|-> [<inv> [<blackoutMs> [<edge b|c>]]]
inline void Core::cmdIn(char** f, uint8_t nf, uint32_t now) {
  uint8_t s, code;
  if (nf < 4 || nf > 7) { badCommand(f[0]); return; }
  if (!parseSlot(f[1], s)) return;
  int8_t r = findName(f[2], IN_NAMES, NROLES);
  if (r < 0) { emitError(SFR_F("bad role: "), f[2]); return; }
  if (!parsePin(f[3], code)) { emitError(SFR_F("bad pin "), f[3]); return; }
  uint8_t fn = (uint8_t)(s * NROLES + r), flags = fnFlags(fn);
  uint32_t bo = C.slot[s].in[r].blackoutMs;
  if (nf > 4) {
    char v = oneOf(f[4], "01");
    if (!v) { badValue(f[4]); return; }
    flags = (uint8_t)((flags & 2) | (v == '1' ? 1 : 0));
  }
  if (nf > 5 && (!parseU32(f[5], bo) || bo > BLACKOUT_LIMIT)) { badValue(f[5]); return; }
  if (nf > 6) {
    char v = oneOf(f[6], "bc");
    if (!v) { badValue(f[6]); return; }
    flags = (uint8_t)((flags & 1) | (v == 'c' ? 2 : 0));
  }
  if (r == IN_MARSHAL) { bo = 0; flags &= 1; }  // (a button has neither)
  const FlashStr* why = pinProblem(fn, code);
  if (why) { emitPinError(code, why); return; }
  int8_t other = code == NOPIN ? -1 : fnOfPin(code);
  if (other >= 0 && other != (int8_t)fn) { pinInUse(code, (uint8_t)other); return; }
  if (refusedBusy()) return;
  C.slot[s].in[r].blackoutMs = (uint16_t)bo;
  cmdPinSet(fn, code, flags, now);
  emitFn(fn);
}

// OUT <s> <role> <pin|-> [<inv>]
inline void Core::cmdOut(char** f, uint8_t nf, uint32_t now) {
  uint8_t s, code;
  if (nf < 4 || nf > 5) { badCommand(f[0]); return; }
  if (!parseSlot(f[1], s)) return;
  int8_t r = findName(f[2], OUT_NAMES, NROLES);
  if (r < 0) { emitError(SFR_F("bad role: "), f[2]); return; }
  if (!parsePin(f[3], code)) { emitError(SFR_F("bad pin "), f[3]); return; }
  uint8_t fn = (uint8_t)(NIN + s * NROLES + r), flags = fnFlags(fn);
  if (nf > 4) {
    char v = oneOf(f[4], "01");
    if (!v) { badValue(f[4]); return; }
    flags = v == '1' ? 1 : 0;
  }
  const FlashStr* why = pinProblem(fn, code);
  if (why) { emitPinError(code, why); return; }
  int8_t other = code == NOPIN ? -1 : fnOfPin(code);
  if (other >= 0 && other != (int8_t)fn) { pinInUse(code, (uint8_t)other); return; }
  if (refusedBusy()) return;
  cmdPinSet(fn, code, flags, now);
  emitFn(fn);
}

// O <key> <value>
inline void Core::cmdOption(char** f, uint8_t nf) {
  uint32_t v = 0;
  if (nf != 3) { badCommand(f[0]); return; }
  const char* k = f[1];
  bool ok = parseU32(f[2], v);
  uint8_t which;
  if (eqF(k, SFR_F("glitch"))) {
    which = 0;
    if ((ok = ok && v <= GLITCH_LIMIT)) C.glitchUs = (uint16_t)v;
  } else if (eqF(k, SFR_F("debounce"))) {
    which = 1;
    if ((ok = ok && v >= 1 && v <= DEBOUNCE_LIMIT)) C.debounceMs = (uint8_t)v;
  } else if (eqF(k, SFR_F("held"))) {
    which = 2;
    if ((ok = ok && v >= HELD_LOW && v <= HELD_LIMIT)) C.heldMs = (uint16_t)v;
  } else if (eqF(k, SFR_F("safe"))) {
    which = 3;
    if ((ok = ok && (v == 0 || (v >= SAFE_LOW && v <= SAFE_LIMIT)))) C.safeMs = (uint16_t)v;
  } else if (eqF(k, SFR_F("sr"))) {
    which = 4;
    ok = ok && v <= SR_MAX;
    if (ok && v != C.sr) {
      if (refusedBusy()) return;
      for (uint8_t fn = 0; fn < NFN; fn++) {
        uint8_t code = fnPin(fn);
        if (code != NOPIN && ((code & QBASE) ? (code & 0x7F) >= 8 * v : (v && pinIsSr(code)))) {
          emitPinError(code, SFR_F(" in use: free it first"));
          return;
        }
      }
      for (uint8_t i = 0; i < NTESTS; i++)
        if (tests[i].kind == T_RAW && ((tests[i].id & QBASE) || pinIsSr(tests[i].id))) endTest(i);
      C.sr = (uint8_t)v;
      hw->srSetup(C.sr);
      srDirty = true;
      if (!C.sr) freePins();  // (the four chain pins are free inputs again)
    }
  } else {
    emitError(SFR_F("unknown key: "), k);
    return;
  }
  if (!ok) { badValue(f[2]); return; }
  emitOption(which);
}

}  // namespace sfr

#endif
