const S = require('../renderer/stats.js');
let fails = 0;
const ok = (name: string, cond: boolean) => { console.log((cond ? 'ok   ' : 'FAIL ') + name); if (!cond) fails++; };
const near = (a: number, b: number, e = 1e-6) => Math.abs(a - b) < e;
const lap = (time: string | number | null, extra?: Record<string, unknown>) => ({ driverId: 'd1', carId: 'c1', trackId: 't1', time, ...extra });
const track = { id: 't1', name: 'Living room', length: 10, lanes: 2, scale: '1:32', laneModifier: 'none' };

// ---- the figures of the laps ----
let f = S.figures([lap(5000), lap(5200), lap(5800)], track, '');
ok('average, median and count of three laps', f.count === 3 && near(f.avg, 5333.3333333) && f.median === 5200);
ok('median of an even number of laps is the middle of the two', S.figures([lap(4000), lap(6000), lap(5000), lap(9000)], track).median === 5500);
ok('consistency is the standard deviation of the lap times (population)', near(S.figures([lap(5000), lap(5200), lap(5800)], track).spread, Math.sqrt((333.33333 ** 2 + 133.33333 ** 2 + 466.66667 ** 2) / 3), 1e-3));
ok('a driver who drove steadily has no spread', S.figures([lap(5000), lap(5000), lap(5000)], track).spread === 0);
ok('one lap has no consistency, no laps have nothing at all', S.figures([lap(5000)], track).spread === null && S.figures([], track).avg === null && S.figures([], track).speed === null && S.figures(undefined, track).count === 0);
f = S.figures([lap(5000), lap(5200, { invalid: true }), lap(9000, { tooSlow: true }), lap(7000, { late: true }), lap(6000, { pit: true }), lap(5400)], track);
ok('invalid, too slow, late and pit laps are left out of the lap figures', f.count === 2 && f.avg === 5200 && f.median === 5200);
ok('...the distance counts the pit lap too (the car drove it), but not an invalid, too slow or late lap', near(f.distance, 30));
ok('speed is the distance of the valid laps over their time: 20 m in 10.4 s', near(f.speed, 20 / 10.4 * 3.6));
ok('laps without a time are ignored', S.figures([lap(5000), lap(0), lap(null), lap('x')], track).count === 1);
// lanes
const bends = { id: 't1', length: 10, lanes: 2, laneModifier: 'bends', laneSpacing: 100, scale: '1:32' }; // lane 2 is the outside lane, lane 1 is shorter
const inner = S.figures([lap(5000, { lane: 1 })], bends), outer = S.figures([lap(5000, { lane: 2 })], bends), unknown = S.figures([lap(5000)], bends);
ok('a lap in a lane is measured on the length of that lane', near(inner.distance, 10 - 2 * Math.PI * 0.1) && near(outer.distance, 10));
ok('a lap saved without its lane (older sessions) is measured on the track length', near(unknown.distance, 10));
ok('so the inside lane is slower for the same lap time', inner.speed < outer.speed);
ok('measured lane lengths are used', near(S.figures([lap(4000, { lane: 2 })], { ...track, laneModifier: 'measured', laneLengths: '9.5, 10.5' }).distance, 10.5));
ok('no track length: no distance and no speed, the lap figures still work', (g => g.distance === null && g.speed === null && g.avg === 5000)(S.figures([lap(5000)], { id: 't1' })) && S.figures([lap(5000)], undefined).avg === 5000);
// scale
ok('scale speed: speed times the scale of the track', near(S.figures([lap(4000)], track).scalespeed, 10 / 4 * 3.6 * 32));
ok('...the scale of the car comes first', near(S.figures([lap(4000)], track, '1:24').scalespeed, 10 / 4 * 3.6 * 24));
ok('...no scale at all: no scale speed (the real speed stays)', (g => g.scalespeed === null && g.speed > 0)(S.figures([lap(4000)], { ...track, scale: '' }, '')));

// ---- a session ----
const session = { id: 's1', trackId: 't1', sessionType: 'race', standings: [
  { pos: 1, driverId: 'd1', carId: 'c1', driverName: 'Alex', carName: 'A', laps: 3, best: 5000, total: 16000, pits: 1, pitTime: 4000, penaltyPoints: 2 },
  { pos: 2, driverId: 'd2', carId: 'c2', driverName: 'Sam', carName: 'B', laps: 2, best: 5600, total: 12000 }] };
const laps = [lap(5000, { sessionId: 's1' }), lap(5200, { sessionId: 's1' }), { driverId: 'd2', carId: 'c2', trackId: 't1', time: 5600, sessionId: 's1' }, lap(5000, { sessionId: 'other' })];
const cars = [{ id: 'c1', scale: '1:24' }, { id: 'c2' }];
const figs = S.forSession(session, laps, [track], cars);
ok('one row of figures for every row of the standings', figs.length === 2);
ok('...each from the laps of that driver in that session only', figs[0].count === 2 && figs[1].count === 1 && figs[0].avg === 5100);
ok('...the pit stops, pit time and penalty points are the ones saved with the session', figs[0].pits === 1 && figs[0].pitTime === 4000 && figs[0].penalty === 2 && figs[1].pits === undefined && figs[1].penalty === undefined);
ok('...the car decides the scale of the scale speed (car c1 is 1:24, c2 has none so the track\'s 1:32 counts)', near(figs[0].scalespeed / figs[0].speed, 24) && near(figs[1].scalespeed / figs[1].speed, 32));
ok('a session whose track was deleted still has its lap figures', (g => g[0].avg === 5100 && g[0].speed === null)(S.forSession(session, laps, [], cars)));

console.log(fails ? fails + ' STATS TESTS FAILED' : 'ALL STATS TESTS PASSED'); process.exit(fails ? 1 : 0);
