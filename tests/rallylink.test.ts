'use strict';
// The app side of the SlotForge Rally board (renderer/rallylink.ts, docs/slotforge-rally/PROTOCOL.md): pins and layouts, the parser and the builders, the
// clock (offset and rate), and the link: guard, numbered events and their gaps, restarts, versions, configuration.
const test = require('node:test'),
  assert = require('node:assert/strict');
const K = require('../renderer/rallylink.js'),
  Sim = require('../renderer/rallysim.js');
const bytes = (s: string) => Uint8Array.from(Array.from(s, c => c.charCodeAt(0)));
const str = (b: Uint8Array) => String.fromCharCode(...b);
const near = (a: number, b: number, by: number, text = '') => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b} ± ${by} ${text}`);

test('the boards: pins, fast pins and capacities as the protocol has them', () => {
  assert.equal(K.infoOf('mega').fast.size, 24);
  assert.deepEqual([K.infoOf('mega').slots, K.infoOf('uno').slots, K.infoOf('esp32').slots], [4, 2, 3]);
  assert.deepEqual(K.infoOf('nano').chain, { data: 'D11', clock: 'D13', latch: 'D8', oe: 'D10' });
  const uno = K.infoOf('uno');
  assert.equal(uno.pins.filter((p: string) => !K.problemOf(p, 'start', 'uno')).length, 14);
  assert.equal(K.normPin('gpio13', 'esp32'), 'IO13');
  assert.equal(K.normPin('d1', 'mega'), null);
  assert.match(K.problemOf('IO14', 'power', 'esp32'), /relay/);
  assert.equal(K.problemOf('IO14', 'red1', 'esp32'), '');
  assert.equal(K.pinLabel('Q9'), 'Q9 (chip 2, QB)');
});

test('the ready-made layouts: every pin allowed and used once, and nothing to warn about but the ESP32 pins without a pull-up', () => {
  for (const b of K.BOARDS) {
    const list = K.readyLayouts(b);
    assert.ok(list.length >= 1);
    for (const r of list) {
      assert.ok(K.sameLayout(K.cleanLayout(r.layout, b), r.layout), `${b} ${r.key}`);
      const warn = K.check(r.layout, b).filter((w: { text: string }) => !/no pull-up/.test(w.text));
      assert.deepEqual(warn, [], `${b} ${r.key}`);
    }
  }
});

test('a layout is cleaned: wrong pins, a pin twice, wrong settings', () => {
  const l = K.cleanLayout(
    {
      slots: [
        {
          inputs: { start: { pin: 'A8', inv: 1, blackoutMs: 70000, edge: 'c' }, finish: { pin: 'a8' }, lap1: { pin: 'D0' } },
          outputs: { red1: { pin: 'D13' } },
          mb: 'rep'
        },
        { inputs: { marshal: { pin: 'D2', blackoutMs: 50, edge: 'c' } }, outputs: { power: { pin: 'Q2' } } }
      ],
      options: { glitch: 99999, safe: 0, held: 400 }
    },
    'mega'
  );
  assert.deepEqual(l.slots[0], { inputs: { start: { pin: 'A8', inv: 1, blackoutMs: 20, edge: 'c' } }, outputs: {}, mb: 'rep' });
  assert.deepEqual(l.slots[1], { inputs: { marshal: { pin: 'D2', inv: 0, blackoutMs: 0, edge: 'b' } }, outputs: {}, mb: 'cut' });
  assert.equal(l.slots.length, 4);
  assert.deepEqual(l.options, { glitch: 300, debounce: 20, held: 400, safe: 0, sr: 0 });
  assert.deepEqual(K.cleanLayout(null, 'uno'), K.emptyLayout('uno'));
});

test('every command fits in 63 bytes with its newline, with the largest values', () => {
  const all = [
    K.C.hello(),
    K.C.keepalive(),
    K.C.id('w', 'ffffffff'),
    K.C.name('W'.repeat(40)),
    K.C.input(4, 'marshal', { pin: 'IO39', inv: 1, blackoutMs: 60000, edge: 'c' }),
    K.C.output(4, 'power', { pin: 'Q31', inv: 1 }),
    K.C.arm(4, { beg: 'l', fin: 'l', n: 999, maxMs: 1e9, addMs: 1e9, cut: true, powerOffAtFinish: true, waitForGo: true }),
    K.C.start(4, { style: 'G', stepMs: 1e6, holdMs: 1e6, reds: 9, jump: 'r', jumpEdge: 'c', power: 'n' }),
    K.C.testCountdown(4, 'C', 9999),
    K.C.testOutput(4, 'green', 99999),
    K.C.resend(65535),
    ...K.BOARDS.flatMap((b: string) => K.readyLayouts(b).flatMap((r: { layout: unknown }) => K.layoutCommands(r.layout, b)))
  ];
  for (const c of all) assert.ok(K.enc(c).length <= 63, c);
  assert.equal(K.C.arm(4, { n: 999, maxMs: 1e9, addMs: 1e9 }), 'ARM 4 beg=s fin=f n=255 max=3600000 add=5000 cut=0 pf=0 go=0');
  assert.throws(() => K.enc('X'.repeat(63)), RangeError);
  assert.throws(() => K.enc('a\nb'), RangeError);
  assert.equal(K.cleanName('  Hällboard – één  '), 'Hallboard  een');
});

test('the parser: every message, and what is not the protocol', () => {
  const p = K.parseLine;
  assert.deepEqual(p('HELLO SFRALLY 1.0.0 1 mega id=A uid=7F3A12C4 new=1').version, {
    fw: '1.0.0',
    proto: 1,
    board: 'mega',
    id: 'A',
    uid: '7F3A12C4'
  });
  assert.deepEqual(p('HELLO SFRALLY 1.0.0 1 esp32 id=- uid=-').version, { fw: '1.0.0', proto: 1, board: 'esp32', id: null, uid: null });
  assert.deepEqual(p('HELLO SFMEGA 1.2.0 1 mega'), { type: 'otherSketch', sketch: 'SFMEGA', fw: '1.2.0' });
  assert.deepEqual(p('X 65535 4 split4 4294967296123'), { type: 'pass', seq: 65535, slot: 4, role: 'split4', us: 4294967296123 });
  assert.deepEqual(p('X 1 2 finish 5 later field'), { type: 'pass', seq: 1, slot: 2, role: 'finish', us: 5 });
  assert.deepEqual(p('H 0 1 lap1 1 9'), { type: 'held', seq: 0, slot: 1, role: 'lap1', on: true, us: 9 });
  assert.deepEqual(p('CD 311 2 4521000000 4526000000'), { type: 'countdown', seq: 311, slot: 2, us: 4521000000, goUs: 4526000000 });
  assert.deepEqual(p('MT 420 1 4800612310'), { type: 'maxTime', seq: 420, slot: 1, us: 4800612310 });
  assert.deepEqual(p('Q 3 0 S r m').state, { slot: 3, power: false, lights: 'S', state: 'running', cause: 'marshal' });
  assert.equal(p('Q 3 - 0 i -').state.power, null);
  assert.deepEqual(p('IN 2 split2 A11 0 50 b'), {
    type: 'in',
    slot: 2,
    role: 'split2',
    pin: { pin: 'A11', inv: 0, blackoutMs: 50, edge: 'b' }
  });
  assert.deepEqual(p('F IO34 0 77'), { type: 'finder', pin: 'IO34', level: 0, us: 77 });
  assert.deepEqual(p('K 12'), { type: 'ack', seq: 12 });
  for (const bad of [
    '',
    'ets Jun  8 2016 00:22:57',
    'X 0 1 start 5',
    'X 1 5 start 5',
    'X 1 1 stort 5',
    'X 1 1 start -5',
    'Q 1 2 0 i -',
    'GO 1 1',
    'M 1 1 2 5',
    'T x'
  ])
    assert.equal(p(bad), null, bad);
});

test('the clock: the rate of a board that is 0.3 % off, through USB jitter, within 2 ppm; a run mapped to the hundredth of a ms', () => {
  // (a fixed series of numbers: the test is the same every time)
  let seed = 7;
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (const ppm of [3000, -3000, 40]) {
    const c = K.createClock(),
      f = 1 + ppm / 1e6; // (board us per real us)
    let last = 0;
    for (let i = 1; i <= 4 * 300; i++) {
      const real = i * 250;
      // most ticks come 0.3 to 1.3 ms later, some much later
      c.tick(Math.round(real * 1000 * f), 5000 + real + 0.3 + rnd() + (rnd() < 0.05 ? 20 * rnd() : 0));
      last = real;
      if (real === 60000) near(c.ppm(), ppm, 15, 'after a minute');
    }
    assert.equal(c.sure(), true);
    near(c.ppm(), ppm, 2);
    near(c.toPc((last - 1000) * 1000 * f), 5000 + last - 1000 + 0.3, 0.4);
    near(c.toPc(last * 1000 * f) - c.toPc((last - 120000) * 1000 * f), 120000, 0.3, '120 s on this board');
  }
});

test('the clock: a restart starts a new offset and keeps the rate; the correction can be off', () => {
  const c = K.createClock({ ppm: 1000 });
  assert.equal(c.toPc(5), null);
  assert.equal(c.tick(10000000, 20000), false);
  near(c.toPc(10000000), 20000, 1e-6);
  near(c.factor(), 1 / 1.001, 1e-9);
  assert.equal(c.tick(250000, 21000), true, 'the time went back: a restart');
  near(c.toPc(250000), 21000, 1e-6);
  near(c.ppm(), 1000, 1e-6);
  assert.equal(K.createClock({ ppm: 1000, correct: false }).factor(), 1);
});

test('the clock: ticks that come late are late, and only a lateness that stays is another clock', () => {
  const c = K.createClock();
  for (let i = 1; i <= 40; i++) assert.equal(c.tick(i * 250000, 1000 + i * 250), false);
  // 8 s in one go, and then on time again
  for (let i = 41; i <= 72; i++) assert.equal(c.tick(i * 250000, 1000 + 72 * 250), false);
  near(c.toPc(60 * 250000), 1000 + 60 * 250, 1e-6);
  // a queue that empties slowly is no restart
  for (let i = 73; i <= 113; i++) assert.equal(c.tick(i * 250000, 1000 + i * 250 + (113 - i) * 200), false);
  near(c.toPc(113 * 250000), 1000 + 113 * 250, 1e-6);
  // a board that started again, longer ago than it had run before: its time never went back
  let again = 0;
  for (let i = 114; i <= 160; i++) again += c.tick(i * 250000, 60000 + i * 250) ? 1 : 0;
  assert.equal(again, 1);
  near(c.toPc(160 * 250000), 60000 + 160 * 250, 1e-6);
});

// a link on a virtual board and a fake clock; `drop` loses lines on the way
function rig(o: Record<string, unknown> = {}) {
  let now = 0,
    drop: ((l: string) => boolean) | null = null;
  const ev: any[] = [], // any: the link's messages
    sent: string[] = [],
    sim = Sim.createSim({ now: () => now, board: 'mega', ...o }),
    link = K.createLink({ now: () => now }),
    read = K.lineReader();
  link.on((e: unknown) => ev.push(e));
  link.setSender((b: Uint8Array) => {
    sent.push(str(b).trim());
    sim.write(b);
  });
  sim.onData((b: Uint8Array) => read(b).forEach((l: string) => (!drop || !drop(l)) && link.feed(bytes(l + '\n'))));
  const r = {
    sim,
    link,
    ev,
    sent,
    now: () => now,
    drop: (f: ((l: string) => boolean) | null) => (drop = f),
    run(ms: number) {
      for (const end = now + ms; now < end;) {
        now = Math.min(end, now + 10);
        sim.tick();
        if (now % 500 === 0) link.keepalive();
      }
    },
    take: (t?: string) => ev.splice(0).filter(e => !t || e.type === t)
  };
  sim.start();
  link.setConnected(true);
  return r;
}
const hall = () => K.readyLayouts('mega')[0].layout;

test('the link: hello, the features, events with both clocks', () => {
  const r = rig({ layout: hall(), id: 'A', uid: '7F3A12C4', name: 'Hall board' });
  assert.equal(r.link.version.uid, '7F3A12C4');
  assert.equal(r.link.name, 'Hall board');
  assert.ok(r.link.has('cut') && r.link.ready);
  assert.deepEqual(r.link.sketch(), { state: 'match', fw: '1.0.2', expects: '1.0.2', missing: [], usable: true });
  r.run(1000);
  r.take();
  r.sim.beam(2, 'start', true);
  r.run(300);
  const [p, h] = r.take().filter(e => e.type !== 'state');
  assert.equal(p.type, 'pass');
  assert.deepEqual([p.uid, p.boot, p.slot, p.role, p.seq, p.boardUs], ['7F3A12C4', 1, 2, 'start', 1, 1000000]);
  near(p.at, 1000, 0.01);
  assert.deepEqual([h.type, h.on], ['held', true]);
  assert.ok(r.link.held.has('2 start'));
  assert.equal(r.link.health().replyMs, 0);
});

test('the link: a lost line is asked for again, and events stay in order', () => {
  const r = rig({ layout: hall() });
  r.run(600);
  r.take();
  r.drop(l => /^X 2 /.test(l) && !r.sent.some(s => s.startsWith('RE ')));
  for (const role of ['start', 'split1', 'split2', 'finish']) {
    r.sim.beam(2, role, true);
    r.run(20);
    r.sim.beam(2, role, false);
    r.run(20);
  }
  assert.deepEqual(
    r.take('pass').map(e => [e.seq, e.role]),
    [
      [1, 'start'],
      [2, 'split1'],
      [3, 'split2'],
      [4, 'finish']
    ]
  );
  assert.deepEqual(
    r.sent.filter(s => s.startsWith('RE')),
    ['RE 2']
  );
  // the last line before a silence: the keep-alive's answer shows it
  r.drop(l => /^X 5 /.test(l) && !r.sent.includes('RE 5'));
  r.sim.beam(2, 'start', true);
  r.run(20);
  assert.equal(r.take('pass').length, 0);
  r.run(600);
  assert.deepEqual(
    r.take('pass').map(e => e.seq),
    [5]
  );
});

test('the link: what the board has no more is told, and the rest goes on', () => {
  const r = rig({ board: 'uno', layout: K.readyLayouts('uno')[0].layout });
  r.run(600);
  r.take();
  r.drop(() => true);
  for (let i = 0; i < 30; i++) {
    r.sim.beam(1, 'start', true);
    r.run(10);
    r.sim.beam(1, 'start', false);
    r.run(30);
  }
  r.drop(null);
  r.run(2000);
  const got = r.take();
  assert.deepEqual(
    got.filter(e => e.type === 'gone'),
    [{ type: 'gone', from: 1, to: 6 }]
  );
  assert.deepEqual(
    got.filter(e => e.type === 'pass').map(e => e.seq),
    Array.from({ length: 24 }, (_, i) => i + 7)
  );
  // the board never answers RE at all: after a few tries the app goes on
  r.drop(l => /^X 31 /.test(l) || /^(I re|E gone)/.test(l));
  for (let i = 0; i < 2; i++) {
    r.sim.beam(1, 'start', true);
    r.run(10);
    r.sim.beam(1, 'start', false);
    r.run(30);
  }
  r.run(3000);
  const later = r.take();
  assert.deepEqual(
    later.filter(e => e.type === 'gone' || e.type === 'pass').map(e => e.seq || [e.from, e.to]),
    [[31, 31], 32]
  );
});

test('the link: a restart is seen by an unasked HELLO; the runs on it are lost', () => {
  const r = rig({ layout: hall() });
  r.run(3000);
  r.link.send(K.C.arm(2, {}));
  r.run(100);
  r.take();
  r.sim.start();
  r.run(300);
  assert.deepEqual(r.take('restart'), [{ type: 'restart', boot: 2, lost: [2] }]);
  r.sim.beam(1, 'lap1', true);
  r.run(20);
  const [p] = r.take('pass');
  assert.deepEqual([p.seq, p.boot], [1, 2]);
  near(p.at, r.now() - 20, 0.01);
  // an asked HELLO is no restart
  r.link.send(K.C.hello());
  r.run(3000);
  assert.deepEqual(r.take('restart'), []);
});

test('the link: a restart of which only the numbers tell: its hello was lost, and its clock is past the last tick', () => {
  const r = rig({ layout: hall() });
  r.run(1000);
  for (let i = 0; i < 3; i++) {
    r.sim.beam(1, 'lap1', true);
    r.run(100);
    r.sim.beam(1, 'lap1', false);
    r.run(100);
  }
  r.take();
  r.drop(() => true);
  r.sim.start();
  r.run(2600);
  r.drop(null);
  r.run(1200);
  assert.deepEqual(r.take('restart').map(e => e.boot), [2]); // prettier-ignore
  r.sim.beam(1, 'lap1', true);
  r.run(20);
  const [p] = r.take('pass');
  assert.deepEqual([p.seq, p.boot], [1, 2]);
  near(p.at, r.now() - 20, 0.01);
});

test('the link: nothing goes to an AVR in its bootloader; a START never goes out late', () => {
  let now = 0;
  const sent: string[] = [],
    link = K.createLink({ now: () => now });
  link.setSender((b: Uint8Array) => sent.push(str(b).trim()));
  link.setGuard(true);
  link.setConnected(true);
  assert.deepEqual(sent, []);
  now = 1100;
  link.keepalive();
  assert.deepEqual(sent, []);
  now = 1250;
  link.keepalive();
  assert.deepEqual(sent, ['?'], 'silent for 1.2 s: ask');
  link.feed(bytes('HELLO SFRALLY 1.0.0 1 uno id=- uid=-\r\nCAPS f=seq,start\r\n'));
  now = 1300;
  assert.equal(link.send('!'), 'sent');
  now = 2000;
  assert.equal(link.send(K.C.start(1, {})), 'refused');
  assert.equal(link.send(K.C.power(1, true)), 'refused');
  assert.equal(link.send(K.C.power(1, false)), 'held');
  assert.equal(link.send('!'), 'held');
  assert.equal(link.send('!'), 'held');
  link.feed(bytes('T 5\n'));
  assert.deepEqual(sent, ['?', '!', 'P 1 0', '!']);
  link.setConnected(false);
  assert.equal(link.send('!'), 'closed');
});

test('versions: older is amber and usable, a newer protocol and another sketch are not', () => {
  const s = (fw: string, proto: number, f: string[]) => K.sketchState({ fw, proto, board: 'mega', id: null, uid: null }, f, null, '1.2.0');
  const older = s('1.1.9', 1, ['seq', 'start']);
  assert.deepEqual([older.state, older.usable], ['older', true]);
  assert.ok(older.missing.includes('cut') && K.DEGRADE.cut);
  assert.equal(s('1.10.0', 1, K.FEATURES).state, 'newer');
  assert.deepEqual([s('2.0.0', 2, []).state, s('2.0.0', 2, []).usable], ['proto', false]);
  const link = K.createLink({ now: () => 0 });
  link.setSender(() => {});
  link.setConnected(true);
  link.feed(bytes('\xff\x00garbage\r\nHELLO SFSTAGE 1.0.0 1 mega lanes=2 pins=70 q=32 res=4 store=eeprom\n'));
  assert.equal(link.sketch().state, 'other');
  assert.equal(link.otherSketch, 'SFSTAGE');
});

test('a layout goes to the board, is read back and saved; a refusal puts the saved pins back', async () => {
  const r = rig();
  const a = await r.link.saveLayout(hall());
  assert.deepEqual(a, { ok: true, errors: [] });
  assert.ok(K.sameLayout(r.sim.saved(), hall()));
  assert.ok(r.sent.every((s: string) => s.length <= 62));
  // with a stage armed the board refuses, and keeps its pins
  r.link.send(K.C.arm(1, {}));
  const b = await r.link.saveLayout(K.readyLayouts('mega')[1].layout);
  assert.deepEqual(b, { ok: false, errors: [{ cmd: 'FORGET', text: 'refused: stage 1 armed' }] });
  assert.ok(K.sameLayout(r.sim.layout(), hall()));
  r.link.send(K.C.clear(1));
  const c = await r.link.identify({ letter: 'B', uid: '1C88E05B', name: 'Hall board' });
  assert.equal(c.ok, true);
  assert.deepEqual([r.link.version.id, r.link.version.uid, r.link.name], ['B', '1C88E05B', 'Hall board']);
});

test('an unanswered question ends, and so does one on a closed port', async () => {
  let now = 0;
  const link = K.createLink({ now: () => now });
  link.setSender(() => {});
  link.setConnected(true);
  const a = link.request('DUMP'),
    b = link.request('SAVE');
  now = 2000;
  link.keepalive();
  assert.deepEqual(await a, { ok: false, text: 'no answer' });
  link.setConnected(false);
  assert.deepEqual(await b, { ok: false, text: 'disconnected' });
});

test('the check behind a line: a damaged one is not believed, the event is asked for again, and the state is asked once more', () => {
  assert.equal(K.withCheck('123456789'), '123456789 *F4'); // (the known answer of this CRC-8)
  let now = 0,
    hurt: ((l: string) => string) | null = null;
  const sim = Sim.createSim({ now: () => now, board: 'mega', layout: hall() }),
    link = K.createLink({ now: () => now }),
    ev: any[] = [], // any: the link's messages
    sent: string[] = [];
  link.on((e: unknown) => ev.push(e));
  link.setSender((b: Uint8Array) => {
    sent.push(str(b).trim());
    sim.write(b);
  });
  let raw = '';
  sim.onData((b: Uint8Array) => {
    raw += str(b);
    for (let i = raw.indexOf('\n'); i >= 0; i = raw.indexOf('\n')) {
      const l = raw.slice(0, i);
      raw = raw.slice(i + 1);
      assert.match(l, / \*[0-9A-F]{2}$/);
      link.feed(bytes((hurt ? hurt(l) : l) + '\n'));
    }
  });
  const run = (ms: number) => {
    for (const end = now + ms; now < end;) {
      now += 10;
      sim.tick();
      if (now % 500 === 0) link.keepalive();
    }
  };
  sim.start();
  link.setConnected(true);
  run(1000);
  assert.equal(link.health().damaged, 0);
  ev.length = sent.length = 0;
  // one digit of a time is wrong
  let once = true;
  hurt = l => (once && l.startsWith('X ') ? ((once = false), l.replace('1000000', '1000400')) : l);
  sim.beam(2, 'start', true);
  run(700);
  assert.deepEqual(
    ev.filter(e => e.type === 'pass').map(e => [e.seq, e.boardUs]),
    [[1, 1000000]]
  );
  assert.equal(link.health().damaged, 1);
  assert.ok(sent.includes('RE 1'));
  // the state of a stage is wrong: thrown away, and asked for
  run(6000);
  once = true;
  hurt = l => (once && /^Q 2 1/.test(l) ? ((once = false), l.replace('Q 2 1', 'Q 2 0')) : l);
  link.send(K.C.power ? K.C.power(2, true) : 'P 2 1');
  run(1200);
  assert.equal(once, false);
  assert.equal(link.slots[1].power, true);
  assert.equal(link.boot, 1);
  assert.ok(!ev.some(e => e.type === 'restart'));
  // a line that lost its check
  hurt = l => (l.startsWith('T ') ? l.replace(/ \*..$/, '') : l);
  const before = link.health().damaged;
  run(300);
  assert.ok(link.health().damaged > before);
  // the boot banner of an ESP32 is no damaged line
  const count = link.health().damaged;
  link.feed(bytes('ets Jul 29 2019 12:21:46\\nrst:0x1 (POWERON_RESET),boot:0x13\\n'));
  assert.equal(link.health().damaged, count);
});

test('an older sketch sends no check, and its lines are believed', () => {
  const link = K.createLink({ now: () => 0 }),
    got: string[] = [];
  link.on((e: any) => got.push(e.type)); // any: the link's messages
  link.setSender(() => {});
  link.setConnected(true);
  link.feed(bytes('HELLO SFRALLY 1.0.1 1 mega id=A uid=7F3A12C4\nX 1 1 start 5000\n'));
  assert.deepEqual(got, ['hello', 'pass']);
  assert.equal(link.health().damaged, 0);
});

test('the link: a sensor that keeps switching, until it is quiet or the board starts again', () => {
  const r = rig({ layout: hall() }),
    pin = hall().slots[1].inputs.start.pin;
  r.run(600);
  r.take();
  const flicker = (n: number) => {
    for (let i = 0; i < n; i++) {
      r.sim.setPin(pin, i % 2);
      r.run(10);
    }
  };
  flicker(100);
  assert.deepEqual(
    r.take('noisy').map(e => [e.slot, e.role, e.on]),
    [[2, 'start', true]]
  );
  assert.ok(r.link.noisy.has('2 start'));
  r.run(700);
  assert.deepEqual(
    r.take('noisy').map(e => e.on),
    [false]
  );
  assert.equal(r.link.noisy.size, 0);
  flicker(100);
  assert.equal(r.link.noisy.size, 1);
  r.link.setConnected(false);
  assert.equal(r.link.noisy.size, 0);
});
