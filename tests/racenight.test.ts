'use strict';
/** a frame the DS decoder read (DS FrameStream push): a lane's marker or a lap with its count and time */
interface DsFrame {
  lane: number;
  kind: string;
  counter: number;
  timeTicks: number;
}
// Phase 2 (race night, 2.3.0): the virtual DS box,
// timing hardware that is found when it is plugged in, and the setup guide of a fresh install.
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const DsSim = require('../renderer/dssim.js'),
  P = require('../renderer/dsprotocol.js'),
  HD = require('../renderer/hwdetect.js');

// ---- the virtual DS box ----
test('the virtual DS box sends frames the DS decoder accepts: a marker per lane, then laps counted 1, 2, 3 with their times', () => {
  for (const model of ['ds200', 'ds300']) {
    const sim = DsSim.createSim({ model, lanes: model === 'ds200' ? 2 : 6, random: () => 0.5 }),
      fs = new P.FrameStream(model),
      ev: DsFrame[] = [];
    sim.onData((b: Uint8Array) => ev.push(...fs.push(b)));
    sim.start(0);
    for (let t = 0; t <= 40000; t += 20) sim.tick(t);
    assert.equal(fs.rejectedCandidates, 0, model);
    const lanes = model === 'ds200' ? 2 : 6;
    for (let lane = 1; lane <= lanes; lane++) {
      const mine = ev.filter(e => e.lane === lane);
      assert.equal(mine[0].kind, 'first-crossing-marker', model + ' lane ' + lane);
      assert.deepEqual(
        mine.slice(1, 4).map(e => e.counter),
        [1, 2, 3]
      );
      assert(
        mine.slice(1).every(e => e.kind === 'lap' && e.timeTicks > 40000 && e.timeTicks < 70000),
        'lap times between 4 and 7 s'
      );
    }
  }
});

// ---- hardware found when it is plugged in ----
test('a plugged-in USB device: the remembered one connects, a new one is asked about', () => {
  const ch340 = { usbVendorId: 0x1a86, usbProductId: 0x7523 },
    ftdi = { usbVendorId: 0x0403, usbProductId: 0x6001 };
  const S = { tmDevice: { vid: 0x0403, pid: 0x6001 } };
  assert.deepEqual(HD.decide(S, ftdi, { chosen: 'trackmate', open: false }), { action: 'connect', hw: 'trackmate' });
  assert.deepEqual(HD.decide(S, ftdi, { chosen: 'trackmate', open: true }), { action: 'none' }, 'already connected');
  assert.deepEqual(HD.decide(S, ftdi, { chosen: 'trackmate', racing: true }), { action: 'none' }, 'never in the middle of a race');
  // (SlotForge Rally: several devices at the same time, so a known one connects beside the others)
  assert.deepEqual(HD.decide(S, ftdi, { chosen: 'ds', open: false }), { action: 'connect', hw: 'trackmate' });
  assert.deepEqual(
    HD.decide(S, ftdi, { chosen: 'ds', open: true }),
    { action: 'connect', hw: 'trackmate' },
    'also while the DS is connected'
  );
  assert.deepEqual(HD.decide(S, ftdi, { chosen: 'ds', connected: { trackmate: true } }), { action: 'none' }, 'it is connected itself');
  assert.deepEqual(HD.decide(S, ftdi, { chosen: 'ds', racing: true }), { action: 'none' }, 'nothing new in the middle of a race');
  assert.deepEqual(HD.decide(S, ftdi, { inUse: true }), { action: 'none' }, 'nor a port that is in use');
  const twins = { ...S, dsDevice: S.tmDevice };
  assert.deepEqual(
    HD.decide(twins, ftdi, {}),
    { action: 'ask', hw: null },
    'a DS and a Trackmate on the same USB chip: a person says which'
  );
  assert.deepEqual(
    HD.decide(twins, ftdi, { connected: { ds: true } }),
    { action: 'connect', hw: 'trackmate' },
    '...until one of them is there'
  );
  assert.deepEqual(HD.decide(S, ch340, { chosen: 'ds' }), { action: 'ask', hw: null });
  assert.deepEqual(
    HD.decide(S, { usbVendorId: 0x2341, usbProductId: 0x43 }, { chosen: 'ds' }),
    { action: 'ask', hw: null },
    'an Arduino without the Rally boards of the app: a person says what it is'
  );
  assert.deepEqual(
    HD.decide({ hwIgnored: ['1A86:7523'] }, ch340, { chosen: 'ds' }),
    { action: 'none' },
    '"not timing hardware" is remembered'
  );
  assert.deepEqual(HD.decide(S, {}, { chosen: 'ds' }), { action: 'none' }, 'a COM port without USB numbers cannot be told apart');
  assert.deepEqual(HD.decide(S, { ...ch340, virtual: true }, { chosen: 'ds' }), { action: 'none' }, 'nor the virtual boxes');
});

test('the Home card asks what a new device is', () => {
  const ask = HD.homeHtml([{ key: '1A86:7523', info: { usbVendorId: 0x1a86, usbProductId: 0x7523 }, action: 'ask', hw: null }]);
  assert.match(ask, /A USB device was plugged in: CH340 USB serial \(1A86:7523\)/);
  ['data-detect-use="trackmate"', 'data-detect-use="ds"', 'data-detect-later', 'data-detect-ignore'].forEach(x =>
    assert(ask.includes(x), x)
  );
  assert(!ask.includes('data-detect-use="arduino"'), 'the retired SlotForge box is no answer');
});
