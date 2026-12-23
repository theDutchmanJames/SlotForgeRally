// What the Database knows of the drivers and cars of a rally (hall/hallpeople.ts): one helper for every rally frame of the main window.
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const P = require('../renderer/hall/hallpeople.js'),
  F = require('../renderer/rallyframe.js'),
  H = require('../renderer/rally/hall.js'),
  Demo = require('../renderer/hall/halldemo.js');
type Any = any; // records of the database
const LOGO = 'data:image/png;base64,AAAA',
  FACE = 'data:image/png;base64,BBBB',
  CAR = 'data:image/png;base64,CCCC';
const T0 = Date.UTC(2026, 11, 22, 19, 0),
  event = Demo.event(T0),
  a = event.entries[0],
  b = event.entries.find((e: Any) => e.driverId !== a.driverId);
const drivers: Any = { [a.driverId]: { nickname: ' Sanne ', callsign: 'SVR', flag: 'nl', avatar: FACE }, [b.driverId]: { nickname: '' } },
  cars: Any = { [a.carId]: { manufacturer: 'Lancia', picture: CAR } },
  teams = [{ name: 'Team Red', drivers: [a.driverId] }],
  makers = [{ id: 'm', name: 'lancia', logo: LOGO }];

test('nickname, callsign, flag, avatar, team, make and make logo by entry; nothing for what is not filled in', () => {
  const r = P.of(event, { drivers, cars, teams, makers });
  assert.deepEqual(r.people[a.entryId], { nickname: 'Sanne', callsign: 'SVR', flag: 'nl', avatar: FACE, team: 'Team Red', make: 'Lancia', makeLogo: LOGO }); // prettier-ignore
  assert.deepEqual(r.people[b.entryId], {});
  assert.deepEqual(r.pictures, { [a.entryId]: CAR });
});
test('the frame reads them by itself; what did not change stays the same object, a changed record comes through', async () => {
  let epoch = 1,
    asked = 0;
  let ms = 1000;
  const was = performance.now;
  performance.now = () => ms;
  const g = globalThis as Any;
  g.api = {
    writeEpoch: () => epoch,
    getRecord: async (e: string, id: string) => (asked++, (e === 'drivers' ? drivers : cars)[id] || null),
    list: async (e: string) => (e === 'teams' ? teams : makers)
  };
  try {
    const h = H.create({ event, nowUs: 0, wall: T0 }),
      frames = F.create({ hall: h, ...P.source(h.event) }),
      rest = () => new Promise(r => setTimeout(r, 30));
    let told = 0;
    const off = P.onChange(() => told++);
    frames.frame(0);
    await rest();
    const one = frames.frame(1),
      n = asked;
    assert.deepEqual([one.cars[a.entryId].nickname, one.cars[a.entryId].picture, P.photos[a.driverId], told], ['Sanne', CAR, FACE, 1]);
    ms += 6000;
    assert.equal(frames.frame(2).cars, one.cars);
    assert.equal(asked, n, 'nothing was written: nothing is read');
    epoch = 2;
    ms += 6000;
    frames.frame(3);
    await rest();
    assert.ok(asked > n);
    assert.equal(frames.frame(4).cars, one.cars, 'something else was written: the same people');
    drivers[a.driverId] = { nickname: 'San' };
    epoch = 3;
    ms += 6000;
    frames.frame(5);
    await rest();
    assert.equal(frames.frame(6).cars[a.entryId].nickname, 'San');
    assert.equal(P.photos[a.driverId], undefined);
    off();
  } finally {
    performance.now = was;
    delete g.api;
  }
});
