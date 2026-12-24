'use strict';
// The virtual SlotForge Rally board (renderer/rallysim.ts): the shared scenarios of tests/rally-scenarios, which the sketch's own logic runs too
// (npm run test:rally:firmware), as a Mega, an Uno and an ESP32; and what only the virtual board has: cars, an older sketch, a clock that runs off.
const test = require('node:test'),
  assert = require('node:assert/strict');
const K = require('../renderer/rallylink.js'),
  Sim = require('../renderer/rallysim.js'),
  S = require('../tools/rallyhost/scenarios.cts');

// a board on a fake clock (us); lines() takes what it sent since the last call, without the ticks
function board(o: Record<string, unknown> = {}) {
  let us = 0;
  const out: string[] = [],
    read = K.lineReader(),
    sim = Sim.createSim({ now: () => us / 1000, ...o });
  let longest = '';
  sim.onData((b: Uint8Array) =>
    read(b).forEach((l: string) => {
      if (l.length > longest.length) longest = l;
      if (!l.startsWith('T ')) out.push(l);
    })
  );
  sim.start();
  return {
    sim,
    us: () => us,
    longest: () => longest,
    run(t: number) {
      us += t;
      sim.tick();
    },
    send: (s: string) => sim.write(Uint8Array.from(Array.from(s + '\n', c => c.charCodeAt(0)))),
    reboot() {
      us = 0;
      sim.start();
    },
    lines: () => out.splice(0)
  };
}

for (const kind of S.BOARDS)
  test(`the shared scenarios, as ${kind}`, async (t: any) => {
    // any: node:test's context
    const list = S.load(kind);
    assert.ok(list.length > 30);
    for (const sc of list)
      await t.test(`${sc.file}: ${sc.title}`, () => {
        const b = board({ board: kind });
        let got = b.lines();
        const told: string[] = [];
        for (const step of [...sc.steps, 'end']) {
          const where = () => `at "${step}" after:\n  ${told.slice(-8).join('; ')}`;
          if (step.startsWith('< ')) {
            const l = got.shift();
            assert.ok(l !== undefined && S.matches(step.slice(2), l), `the board sent ${JSON.stringify(l)} ${where()}`);
          } else if (step === '<...') got = [];
          else {
            assert.deepEqual(got, [], `not expected ${where()}`);
            if (/^>>? /.test(step)) b.send(step.replace(/^>>? /, ''));
            else if (step.startsWith('+')) b.run(S.microseconds(step));
            else if (step.startsWith('pin ')) b.sim.setPin(step.split(' ')[1], Number(step.split(' ')[2]));
            else if (step.startsWith('out ')) {
              const [, p, v] = step.split(' ');
              assert.equal(b.sim.pinLevel(p), Number(v), `${p} ${where()}`);
            } else if (step === 'reboot') b.reboot();
            got = b.lines();
            if (step.startsWith('>> ')) got = [];
          }
          told.push(step);
        }
        assert.ok(b.longest().length <= 62, b.longest());
      });
  });

test('a car over a stage: its beams from the go, a double pulse, the outputs', () => {
  const b = board({ board: 'mega', layout: K.readyLayouts('mega')[0].layout, id: 'A', uid: '7F3A12C4', name: 'Hall board' });
  assert.deepEqual(b.lines().slice(0, 1).concat('...'), ['HELLO SFRALLY 1.0.2 1 mega id=A uid=7F3A12C4', '...']);
  b.send('ARM 2 beg=s fin=f n=1 max=120000 add=200 cut=1 pf=1 go=1');
  b.send('START 2 R 1000 0 j=a jb=b pw=g');
  // the run of the worked example (PROTOCOL.md): 26.310 s, splits 8.420 and 17.950
  b.sim.drive(
    2,
    [
      { role: 'start', ms: 412.31 },
      { role: 'split1', ms: 8832.31 },
      { role: 'split2', ms: 18362.31, bounceMs: 14 },
      { role: 'finish', ms: 26722.31 }
    ],
    { fromGo: true }
  );
  b.run(5000000);
  assert.equal(b.sim.slot(2).outputs.power, true);
  assert.equal(b.sim.slot(1).outputs.power, false);
  b.run(30000000);
  const l = b.lines();
  assert.deepEqual(
    l.filter(x => /^(CD|GO|X|XB|RB|FIN) /.test(x)),
    [
      'CD 1 2 0 5000000',
      'GO 2 2 5000000',
      'X 3 2 start 5412310',
      'RB 4 2 5412310',
      'X 5 2 split1 13832310',
      'X 6 2 split2 23362310',
      'XB 7 2 split2 23376310',
      'X 8 2 finish 31722310',
      'FIN 9 2 31722310'
    ]
  );
  assert.equal(l.at(-1), 'Q 2 0 G f f');
});

test('the dump of Board A, as in PROTOCOL.md: 40 lines', () => {
  const b = board({ board: 'mega', layout: K.readyLayouts('mega')[0].layout, id: 'A', uid: '7F3A12C4' });
  b.lines();
  b.send('DUMP');
  const l = b.lines();
  assert.equal(l.at(-1), 'D. 40');
  assert.equal(l.length, 41);
  assert.ok(l.includes('IN 2 split2 A11 0 50 b') && l.includes('OUT 3 power D42 0') && l.includes('SO 3 mb cut'));
});

test('an older sketch: it does not list the feature and does not know the command', () => {
  const b = board({ board: 'uno', version: '0.9.0', features: ['seq', 'finder', 'test', 'chain', 'name'] });
  const l = b.lines();
  assert.equal(l[0], 'HELLO SFRALLY 0.9.0 1 uno id=- uid=-');
  assert.equal(l[2], 'CAPS f=seq,finder,test,chain,name');
  b.send('START 1 R 1000 0');
  assert.deepEqual(b.lines(), ['E unknown: START']);
});

test('a clock that runs off counts its own microseconds', () => {
  const b = board({ board: 'nano', ppm: 3000, layout: K.readyLayouts('nano')[0].layout });
  b.run(100000000);
  b.lines();
  b.sim.beam(1, 'start', true);
  b.run(1000);
  assert.deepEqual(b.lines(), ['X 1 1 start 100300000']);
});
