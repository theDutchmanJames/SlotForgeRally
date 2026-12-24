// The SlotForge Rally sketch's logic (firmware/SlotForgeRally/rally_core.h) run on a desktop against a fake board: a simulated clock, pin levels, a
// 74HC595 chain, a store and the lines the board sends. Built and run by tools/rallyhost/run.cts (npm run test:rally:firmware), once per board: as a Mega,
// with -DRALLY_BOARD_UNO as an Uno / Nano, with -DRALLY_BOARD_ESP32 as an ESP32. It runs the shared scenarios (tests/rally-scenarios, put into
// scenarios.inc by run.cts), which the app's virtual board runs too, and what only the sketch has: the store's bytes, the order in which pins become
// outputs, a full serial buffer. The board files (board_*.h: interrupts, registers) need a real board.
//
// Plain C++11 without the STL and without stdio, so it also runs under tools/rallyhost/rv32.cts (see there).
#include <stdint.h>
// (the core's busy wait covers exactly the time to the harness's next look, so a countdown step comes at its own time)
static uint32_t g_spin = 0;
#define SFR_SPIN_US ((int32_t)g_spin)
#include "rally_core.h"
#include <string.h>

using namespace sfr;

// ---- the outside: text out, and the end ----
#if defined(__riscv)
extern "C" int main();
static long sys(long n, long a) {
  register long a0 asm("a0") = a;
  register long a7 asm("a7") = n;
  asm volatile("ecall" : "+r"(a0) : "r"(a7) : "memory");
  return a0;
}
static void out(const char* s) { while (*s) sys(1, *s++); }
extern "C" __attribute__((naked, used, section(".text.start"))) void _start() {
  asm volatile(".option push\n.option norelax\nla gp, __global_pointer$\n.option pop\nli sp, 0x7ffff0\ncall main\nli a7, 0\necall\n");
}
#else
#include <stdio.h>
static void out(const char* s) { fputs(s, stdout); }
#endif

// ---- the fake board ----
static uint64_t g_now;
static unsigned g_calls;          // nowUs() calls since the harness last called into the core: after the first few the clock moves on, so a busy wait ends
static uint8_t g_in[NPINS];       // the level outside drives an input to (1 = idle, pulled up)
static uint8_t g_out[NPINS];      // the level last written
static uint8_t g_mode[NPINS];     // 0xFF = never set
static uint8_t g_cap[NPINS];
static uint8_t g_id[32], g_cfg[300];
static uint8_t g_txFree = 63;
static uint8_t g_sr[SR_MAX];      // what the chain shows (after the latch)
static uint8_t g_srRegs = 0;
static bool g_srOn = false;       // OE low: the chain's outputs enabled
static int g_badWrites = 0;       // a pin made an output while it was not at its inactive level
static uint8_t g_activeLow[NPINS];
static const int MAXLINES = 400;
static char g_lines[MAXLINES][72];
static int g_nlines, g_ticks;
static unsigned g_longest;
static int g_badChecks = 0;       // lines without the right check behind them
static Core g_core;

static uint8_t fRead(uint8_t p) { return g_mode[p] == HWM_OUT ? g_out[p] : g_in[p]; }
static void fWrite(uint8_t p, uint8_t l) { g_out[p] = l; }
static void fMode(uint8_t p, uint8_t m) {
  if (m == HWM_OUT && g_mode[p] != HWM_OUT && g_out[p] != g_activeLow[p]) g_badWrites++;
  g_mode[p] = m;
}
static void fPrint(const char* s) {
  unsigned n = (unsigned)strlen(s);
  if (n > g_longest) g_longest = n;
  // the check behind the line: verified here, and left out of what the tests see
  static char t[72];
  uint8_t c = 0;
  if (n < 4 || n > 70) { g_badChecks++; return; }
  for (unsigned i = 0; i < n - 4; i++) for (int k = (c ^= (uint8_t)s[i], 0); k < 8; k++) c = (uint8_t)((c & 0x80) ? (c << 1) ^ 7 : c << 1);
  if (s[n - 4] != ' ' || s[n - 3] != '*' || s[n - 2] != "0123456789ABCDEF"[c >> 4] || s[n - 1] != "0123456789ABCDEF"[c & 15]) { if (!g_badChecks++) { out("first bad check: "); out(s); out("\n"); } }
  strcpy(t, s);
  t[n - 4] = 0;
  s = t;
  if (s[0] == 'T' && s[1] == ' ') { g_ticks++; return; }
  if (g_nlines < MAXLINES) { strncpy(g_lines[g_nlines], s, 71); g_lines[g_nlines][71] = 0; g_nlines++; }
}
static uint8_t fTxFree() { return g_txFree; }
static uint64_t fNow() {
  if (++g_calls > 8) g_now += 1;
  return g_now;
}
static void fIdRead(uint8_t* d, uint16_t n) { memcpy(d, g_id, n); }
static void fIdWrite(const uint8_t* s, uint16_t n) { memcpy(g_id, s, n); }
static void fCfgRead(uint8_t* d, uint16_t n) { memcpy(d, g_cfg, n); }
static void fCfgWrite(const uint8_t* s, uint16_t n) { memcpy(g_cfg, s, n); }
static void fCapture(uint8_t p, uint8_t on) { g_cap[p] = on; }
static void fSrSetup(uint8_t n) { g_srRegs = n; g_srOn = false; }
static void fSrWrite(const uint8_t* img, uint8_t n) {
  memset(g_sr, 0, sizeof(g_sr));
  memcpy(g_sr, img, n);
  g_srOn = true;
}
static const Hw HW = {fRead, fWrite, fMode, fPrint, fTxFree, fNow, fIdRead, fIdWrite, fCfgRead, fCfgWrite, fCapture, fSrSetup, fSrWrite};

// ---- driving it ----
static void look(uint32_t spin) {
  g_calls = 0;
  g_spin = spin;
  g_core.poll();
}
// (a long answer comes in parts, as the queue empties)
static void settle() { for (int i = 0; i < 40; i++) look(0); }
static void boot(bool keep, uint64_t at = 0) {
  g_now = at;
  g_calls = 0;
  memset(g_out, 0, sizeof(g_out));
  memset(g_mode, 0xFF, sizeof(g_mode));
  memset(g_cap, 0, sizeof(g_cap));
  memset(g_sr, 0, sizeof(g_sr));
  g_srRegs = 0;
  g_srOn = false;
  if (!keep) {
    memset(g_cfg, 0xFF, sizeof(g_cfg));
    memset(g_id, 0xFF, sizeof(g_id));
    memset(g_in, 1, sizeof(g_in));
    memset(g_activeLow, 0, sizeof(g_activeLow));
  }
  g_txFree = 63;
  g_nlines = g_ticks = 0;
  g_core.begin(&HW);
  settle();
}
static void run(uint64_t us) {
  uint64_t end = g_now + us, step = us / 200;
  if (step < 100) step = 100;
  while (g_now < end) {
    uint64_t next = g_now + step > end ? end : g_now + step;
    g_now = next;
    look((uint32_t)(end - next < step ? end - next : step));
  }
  settle();
}
static void send(const char* cmd) {
  g_calls = 0;
  for (const char* c = cmd; *c; c++) g_core.onByte(*c);
  g_core.onByte('\n');
  settle();
}
// an input changes now (an interrupt delivers it at once on a captured pin, the loop reads it on the next poll otherwise)
static void setIn(uint8_t p, uint8_t l) {
  if (g_in[p] == l) return;
  g_in[p] = l;
  if (g_cap[p]) g_core.onEdge(p, l, g_now);
  settle();
}
static uint8_t pinOf(const char* name) { uint8_t c = NOPIN; parsePin(name, c); return c; }
static int levelOf(uint8_t code) {
  if (code & QBASE) return g_srOn && (code & 0x7F) < 8 * g_srRegs ? (g_sr[(code & 0x7F) >> 3] >> (code & 7)) & 1 : -1;
  return g_mode[code] == HWM_OUT ? g_out[code] : -1;
}

// ---- checking ----
static int g_fails = 0, g_passes = 0;
static void check(const char* name, bool ok, const char* extra = "") {
  if (ok) { g_passes++; return; }
  g_fails++;
  out("FAIL ");
  out(name);
  out("  -- ");
  out(extra);
  out("\n");
}
static void outNum(uint32_t v) { char t[11]; fmtU32(v, t); out(t); }
static bool has(const char* s) { for (int i = 0; i < g_nlines; i++) if (!strcmp(g_lines[i], s)) return true; return false; }
static uint64_t number(const char* s, int n) { uint64_t v = 0; for (int i = 0; i < n; i++) v = v * 10 + (uint64_t)(s[i] - '0'); return v; }
static int wordLen(const char* s) { int n = 0; while (s[n] && s[n] != ' ') n++; return n; }
// as matches() in scenarios.cts
static bool matches(const char* w, const char* g) {
  for (;;) {
    int a = wordLen(w), b = wordLen(g);
    if (!(a == 1 && w[0] == '*')) {
      if (a > 1 && w[a - 1] == '~') {
        for (int i = 0; i < b; i++) if (g[i] < '0' || g[i] > '9') return false;
        uint64_t x = number(w, a - 1), y = number(g, b);
        if (!b || y < x || y - x > 200) return false;
      } else if (a != b || memcmp(w, g, (size_t)a)) return false;
    }
    if (!w[a] || !g[b]) return !w[a] && !g[b];
    w += a + 1;
    g += b + 1;
  }
}

struct Scene { const char* title; const char* const* steps; };
#include "scenarios.inc"

static void fail(const char* title, const char* step, const char* why, const char* what) {
  g_fails++;
  out("FAIL ");
  out(title);
  out("\n     at \"");
  out(step);
  out("\": ");
  out(why);
  out(what);
  out("\n");
}
static void scene(const Scene& s) {
  boot(false);
  int at = 0;  // (the next line to be named)
  for (int i = 0;; i++) {
    const char* st = s.steps[i] ? s.steps[i] : "end";
    if (st[0] == '<' && st[1] == '.') { at = g_nlines; continue; }
    if (st[0] == '<') {
      if (at >= g_nlines) { fail(s.title, st, "nothing came", ""); return; }
      if (!matches(st + 2, g_lines[at])) { fail(s.title, st, "the board sent ", g_lines[at]); return; }
      at++;
      continue;
    }
    if (at < g_nlines) { fail(s.title, st, "not expected before it: ", g_lines[at]); return; }
    if (!s.steps[i]) break;
    if (strncmp(st, "out ", 4) != 0) g_nlines = at = 0;
    if (st[0] == '>' && st[1] == '>') { send(st + 3); at = g_nlines; }
    else if (st[0] == '>') send(st + 2);
    else if (st[0] == '+') {
      int n = 1;
      while (st[n] >= '0' && st[n] <= '9') n++;
      run(number(st + 1, n - 1) * (st[n] == 'u' ? 1ULL : st[n] == 'm' ? 1000ULL : 1000000ULL));
    } else if (!strcmp(st, "reboot")) boot(true);
    else {
      char name[8];
      int n = wordLen(st + 4);
      memcpy(name, st + 4, (size_t)n);
      name[n] = 0;
      uint8_t lv = (uint8_t)(st[5 + n] - '0');
      if (st[0] == 'p') setIn(pinOf(name), lv);
      else if (levelOf(pinOf(name)) != lv) { fail(s.title, st, "it is not", ""); return; }
    }
  }
  g_passes++;
}

// a function and its answer thrown away
static void quiet(const char* c) { send(c); g_nlines = 0; }

int main() {
  for (const Scene* s = SCENES; s->title; s++) scene(*s);

  // ---- the store: other magic, a broken byte, another board, an unknown version = empty; version 0 is migrated ----
  boot(false);
  quiet("ID A 7F3A12C4");
  quiet("NAME Hall board");
  quiet("IN 1 start " T_BEAM);
  quiet("OUT 1 power " T_POWER " 1");
  quiet("O held 400");
  send("SAVE");
  check("saved", has("I saved"));
  uint8_t good[sizeof(g_cfg)];
  memcpy(good, g_cfg, sizeof(good));
  boot(true);
  check("a saved configuration comes back", g_core.config().heldMs == 400 && g_core.config().slot[0].in[IN_START].pin == pinOf(T_BEAM) && !has("I config empty"));
  check("the identity comes back", has("NAME Hall board") && !strncmp(g_lines[0], "HELLO SFRALLY 1.0.2 1 " SFR_BOARD_NAME " id=A uid=7F3A12C4", 60));
  for (int k = 0; k < 5; k++) {
    memcpy(g_cfg, good, sizeof(good));
    if (k == 0) g_cfg[0] ^= 1;
    if (k == 1) g_cfg[sizeof(Config) - 1] ^= 0x10;
    if (k == 2) g_cfg[20] ^= 0x40;
    if (k == 3) { g_cfg[3] = (uint8_t)(BOARD_KIND % 3 + 1); g_cfg[sizeof(Config) - 1] = checkByte(g_cfg, sizeof(Config) - 1); }
    if (k == 4) { g_cfg[2] = 9; g_cfg[sizeof(Config) - 1] = checkByte(g_cfg, sizeof(Config) - 1); }
    boot(true);
    check("a store that is not ours is empty", has("I config empty") && g_core.config().slot[0].in[IN_START].pin == NOPIN);
    check("the identity stays", has("NAME Hall board"));
  }
  memcpy(g_cfg, good, sizeof(good));
  g_cfg[2] = 0;
  g_cfg[sizeof(Config) - 1] = checkByte(g_cfg, sizeof(Config) - 1);
  boot(true);
  check("version 0 is migrated: the pins stay", has("I config migrated") && g_core.config().slot[0].in[IN_START].pin == pinOf(T_BEAM) && g_core.config().heldMs == 250);
  quiet("SAVE");
  boot(true);
  check("and saved as this version", !has("I config migrated") && !has("I config empty"));
  // a saved pin a function cannot have, or has twice, is dropped
  memcpy(g_cfg, good, sizeof(good));
  {
    Config c;
    memcpy(&c, g_cfg, sizeof(c));
    c.slot[1].in[IN_LAP1].pin = c.slot[0].in[IN_START].pin;
    c.slot[1].out[OUT_POWER].pin = 1;
    c.check = checkByte((const uint8_t*)&c, sizeof(c) - 1);
    memcpy(g_cfg, &c, sizeof(c));
  }
  boot(true);
  check("bad pins in the store are dropped", g_core.config().slot[1].in[IN_LAP1].pin == NOPIN && g_core.config().slot[1].out[OUT_POWER].pin == NOPIN &&
        g_core.config().slot[0].in[IN_START].pin == pinOf(T_BEAM));
  g_id[5] ^= 1;
  boot(true);
  check("a broken identity is none", !has("NAME Hall board"));

  // ---- power-up: an output is at its inactive level before it is an output; the chain's first image has every relay off ----
  g_badWrites = 0;
  {
    uint8_t p = pinOf(T_POWER);
    memcpy(g_cfg, good, sizeof(good));
    if (!(p & QBASE)) g_activeLow[p] = 1;
    boot(true);
    check("no blip at power-up", g_badWrites == 0);
    check("an inverted relay is off (HIGH)", levelOf(p) == 1);
    check("a pin without a role is an input without pull-up", g_mode[pinOf(T_FREE)] == HWM_IN);
    quiet("F 1");
    check("finder mode pulls the free pins up", g_mode[pinOf(T_FREE)] == HWM_IN_PULLUP);
    quiet("F 0");
    check("and lets them go", g_mode[pinOf(T_FREE)] == HWM_IN);
  }

  // ---- the longest lines ----
  boot(false, 9999999999000000ULL);
  g_nlines = 0;
  quiet("ID W FFFFFFFF");
  quiet("NAME WWWWWWWWWWWWWWWWWWWW");
  quiet("IN 1 marshal " T_BEAM);
  quiet("IN 2 split4 " T_BEAM2 " 1 60000 c");
  quiet("ARM 2 beg=l fin=- n=255 max=3600000 add=5000 cut=1 pf=1 go=1");
  send("START 2 R 5000 10000 j=a jb=b pw=g r=5");
  check("a time of 16 digits is whole", has("CD 1 2 9999999999000000 10000000034000000"));
  setIn(pinOf(T_BEAM), 0);
  setIn(pinOf(T_BEAM2), 0);
  run(1000000);
  setIn(pinOf(T_BEAM2), 1);
  run(40000000);
  send("?");
  send("DUMP");
  send("XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX");
  check("no line is longer than 62 characters", g_longest <= LINE_LIMIT);

  // ---- a serial port that takes nothing: lines are lost, said, and sent again on request; no tick while something waits ----
  boot(false);
  quiet("IN 1 start " T_BEAM);
  g_txFree = 0;
  g_ticks = 0;
  for (int i = 0; i < 100; i++) {
    setIn(pinOf(T_BEAM), 0);
    run(30000);
    setIn(pinOf(T_BEAM), 1);
    run(30000);
  }
  check("no tick while lines wait", g_ticks == 0);
  g_nlines = 0;
  g_txFree = 63;
  settle();
#if !defined(RALLY_BOARD_ESP32)
  check("lost lines are told", has("E queue full: lines lost"));
#endif
  run(300000);
  check("the ticks go on", g_ticks > 0);
  g_nlines = 0;
  send("!");
  check("the keep-alive names the last event", has("K 100"));
  send("RE 99");
  check("RE brings the lost ones", has("X 99 1 start 5880000") && has("X 100 1 start 5940000") && has("I re 100"));

  // ---- the numbers wrap from 65535 to 1 ----
  boot(false);
  quiet("IN 1 start " T_BEAM " 0 0");
  quiet("O glitch 0");
  for (long i = 0; i < 65536; i++) {
    uint8_t p = pinOf(T_BEAM);
    g_now += 3000;  // (faster would be a flood, and take the pin's interrupt away)
    g_core.onEdge(p, 0, g_now);
    g_core.onEdge(p, 1, g_now + 10);
    if ((i & 3) == 3) look(0);
    g_nlines = 0;
  }
  settle();
  check("event 65536 is number 1", g_core.lastSeq() == 1);
  g_nlines = 0;
  send("RE 65534");
  check("RE over the wrap", g_nlines == 4 && has("X 65534 1 start 196602000") && has("X 65535 1 start 196605000") && has("X 1 1 start 196608000") && has("I re 1"));

  // ---- the 64-bit clock of an AVR ----
  {
    ClockExt c = {0, 0};
    c.extend(4294967290UL);
    uint64_t t = c.extend(5);
    check("micros() runs over", t == 4294967301ULL);
    check("an edge before the wrap, read after it", extendFrom(t, 4294967295UL) == 4294967295ULL);
    char b[24];
    fmtU64(18446744073709551615ULL, b);
    check("64 bits in words", !strcmp(b, "18446744073709551615"));
    fmtU64(10000000005ULL, b);
    check("zeros inside a number", !strcmp(b, "10000000005"));
  }
  g_nlines = 0;
  g_core.captureLost();
  settle();
  check("a full edge ring is told", has("E edges lost"));

  // ---- edges are lost: the pins are read again, so the next car still counts ----
  {
    uint8_t p = pinOf(T_BEAM);
    boot(false);
    quiet("IN 1 start " T_BEAM);
    run(1000000);
    setIn(p, 0);
    run(20000);
    g_nlines = 0;
    g_in[p] = 1;  // (the beam is clear again, and that edge is lost)
    g_core.captureLost();
    run(300000);
    check("a lost 'clear' leaves no car on the beam", !has("H 2 1 start 1 1000000"));
    setIn(p, 0);
    run(20000);
    check("the car after a lost edge counts", has("X 2 1 start 1320000"));
    setIn(p, 1);
    run(300000);
    // an edge that was still in the buffer when the pins were read is not older than that reading
    g_nlines = 0;
    uint64_t before = g_now;
    run(1000);
    g_core.captureLost();
    settle();
    uint64_t at = g_now;
    g_core.onEdge(p, 0, before);
    g_in[p] = 0;
    run(20000);
    char want[40], num[24];
    fmtU64(at, num);
    strcpy(want, "X 3 1 start ");
    strcat(want, num);
    check("an edge from before the reading gets the time of the reading", has(want), want);
    setIn(p, 1);
  }

  // ---- a sensor that keeps switching ----
  {
    uint8_t p = pinOf(T_BEAM), q = pinOf(T_BEAM2);
    boot(false);
    quiet("IN 1 start " T_BEAM);
    quiet("IN 1 finish " T_BEAM2);
    run(300000);
    // a ragged pass: 24 changes, over two windows at most
    for (int i = 0; i < 24; i++) { setIn(p, (uint8_t)(i & 1)); run(400); }
    run(1000000);
    check("one ragged pass is no noisy sensor", !has("N 1 start 1"));
    for (int i = 0; i < 100; i++) { setIn(p, (uint8_t)(i & 1)); run(10000); }
    check("a sensor that keeps switching is named, once", has("N 1 start 1") && !has("N 1 start 0"));
    check("...and keeps its interrupt", g_cap[p] == 1);
    g_nlines = 0;
    send("?");
    run(1000);
    check("...and is named again after HELLO", has("N 1 start 1"));
    run(600000);
    check("quiet again is told", has("N 1 start 0"));
    // a flood: the interrupt goes, the loop reads the pin, the other beam goes on
    uint64_t t = g_now;
    for (int i = 0; i < 400 && g_cap[p]; i++) { t += 20; g_core.onEdge(p, (uint8_t)(i & 1), t); }
    check("a flood takes the interrupt away before the loop comes round", !g_cap[p]);
    g_now = t + 1000;
    settle();
    check("the other beam keeps its own", g_cap[q] == 1);
    g_nlines = 0;
    setIn(p, 0);
    run(20000);
    setIn(p, 1);
    check("without its interrupt a beam still counts", g_nlines > 0 && !strncmp(g_lines[0], "X ", 2));
    run(700000);
    check("quiet: its interrupt is back", g_cap[p] == 1);
    // no room for the line: sent as soon as there is
    g_txFree = 0;
    send("DUMP");
    for (int i = 0; i < 100; i++) { setIn(p, (uint8_t)(i & 1)); run(10000); }
    g_nlines = 0;
    g_txFree = 63;
    for (int i = 0; i < 20; i++) { setIn(p, (uint8_t)(i & 1)); run(10000); }
    check("a noisy sensor is told late rather than never", has("N 1 start 1"));
    // another pin, or none: it is over
    send("IN 1 start -");
    run(600000);
    check("a sensor that is taken off is quiet", has("N 1 start 0"));
  }

#if !defined(RALLY_BOARD_UNO) && !defined(RALLY_BOARD_ESP32)
  // ---- a Mega's slow pin is read in the loop ----
  boot(false);
  quiet("IN 1 start D9");
  check("D9 is no interrupt pin", !g_cap[9]);
  run(1000);
  setIn(9, 0);
  run(1000);
  check("a beam on a slow pin counts", has("X 1 1 start 1000"));
#endif

  check("every line had the right check behind it", g_badChecks == 0);

  outNum((uint32_t)g_passes);
  out(" passed, ");
  outNum((uint32_t)g_fails);
  out(" failed\n");
  return g_fails ? 1 : 0;
}
