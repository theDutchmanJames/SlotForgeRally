// 1.35.0: Distance Racing: a race driven for a distance. The sums (distance.js), the race engine (a lane drives the laps its length makes up), the widgets and the setup fields.
const Ds = require('../renderer/distance.js'), E = require('../renderer/engine.js');
let fails = 0; const ok = (m: string, c: boolean) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
/** a lane of a race by distance (distance.ts config lanes): the distance it is asked for, the laps that make it up, its length and what it drives */
interface DistanceLane {
  asked: number;
  laps: number;
  length: number;
  distance: number;
}
const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;

// ---- which races are limited by a distance ----
ok('a race and heats are limited by a distance when they say so (a setup as saved)', Ds.isOn({ sessionType: 'race', raceBy: 'distance' }) && Ds.isOn({ sessionType: 'heats', heatBy: 'distance' }));
ok('...and are not when they count laps or time (a leftover "distance" of another kind of session means nothing)', !Ds.isOn({ sessionType: 'race' }) && !Ds.isOn({ sessionType: 'race', raceBy: 'laps' }) && !Ds.isOn({ sessionType: 'timed', raceBy: 'distance' })
  && !Ds.isOn({ sessionType: 'heats', heatBy: 'laps' }) && !Ds.isOn(null) && !Ds.isOn(undefined));

// ---- laps for a distance ----
ok('laps for a distance: at least the distance (100 m on 10 m is 10 laps, on 10.5 m it is 10 laps = 105 m, on 9.9 m it is 11 laps)', Ds.lapsFor(100, 10) === 10 && Ds.lapsFor(100, 10.5) === 10 && Ds.lapsFor(100, 9.9) === 11 && Ds.lapsFor(100, 10, 'up') === 10);
ok('...a whole number of laps is not rounded up by the last decimals of a division (30 m on 3 m, 0.3 m on 0.1 m)', Ds.lapsFor(30, 3) === 10 && Ds.lapsFor(0.3, 0.1) === 3 && Ds.lapsFor(9.9, 3.3) === 3);
ok('...or the nearest lap (9.52 laps is 10, 9.4 laps is 9, half a lap goes up), and never less than one lap', Ds.lapsFor(100, 10.5, 'nearest') === 10 && Ds.lapsFor(94, 10, 'nearest') === 9 && Ds.lapsFor(95, 10, 'nearest') === 10 && Ds.lapsFor(2, 10, 'nearest') === 1 && Ds.lapsFor(2, 10) === 1);
ok('...no laps without a distance or a length', Ds.lapsFor(0, 10) === 0 && Ds.lapsFor(100, 0) === 0 && Ds.lapsFor('', 10) === 0 && Ds.lapsFor(100, null) === 0 && Ds.lapsFor(-5, 10) === 0);

// ---- the distance of every lane ----
const measured = { length: 10.5, lanes: 3, laneModifier: 'measured', laneLengths: '10, 10.25, 10.5' };
const same = Ds.config({ sessionType: 'race', raceBy: 'distance', distance: 100 }, measured, 3);
ok('the same distance: every lane is asked for it, and drives the laps its length makes up (10, 10 and 10 laps for 100 m)', same.lanes.length === 3 && same.lanes.every((l: DistanceLane) => l.asked === 100) && same.lanes.map((l: DistanceLane) => l.laps).join() === '10,10,10'
  && same.lanes.map((l: DistanceLane) => l.length).join() === '10,10.25,10.5' && near(same.lanes[1].distance, 102.5) && near(same.lanes[2].distance, 105) && same.max === 0 && same.round === 'up' && same.distance === 100);
const longer = Ds.config({ sessionType: 'race', raceBy: 'distance', distance: 130 }, measured, 3);
ok('...a shorter lane can drive more laps than a longer one (130 m on lanes of 10, 10.25 and 10.5 m: 13, 13 and 13 laps; 120 m: 12, 12 and 12; 125 m: 13, 13 and 12)', longer.lanes.map((l: DistanceLane) => l.laps).join() === '13,13,13' && Ds.config({ sessionType: 'race', raceBy: 'distance', distance: 120 }, measured, 3).lanes.map((l: DistanceLane) => l.laps).join() === '12,12,12'
  && Ds.config({ sessionType: 'race', raceBy: 'distance', distance: 125 }, measured, 3).lanes.map((l: DistanceLane) => l.laps).join() === '13,13,12');
const wide = { length: 20, lanes: 2, laneModifier: 'measured', laneLengths: '19, 20' };
ok('...lanes of 19 m and 20 m drive 6 laps (114 m) and 5 laps (100 m) for 100 m', Ds.config({ sessionType: 'race', raceBy: 'distance', distance: 100 }, wide, 2).lanes.map((l: DistanceLane) => l.laps).join() === '6,5');
const bigger = Ds.config({ sessionType: 'race', raceBy: 'distance', distance: 100 }, { length: 12, lanes: 2, laneModifier: 'measured', laneLengths: '11, 12' }, 2);
ok('...the lanes of 11 m and 12 m drive 10 and 9 laps for 100 m (110 m and 108 m)', bigger.lanes.map((l: DistanceLane) => l.laps).join() === '10,9' && near(bigger.lanes[0].distance, 110) && near(bigger.lanes[1].distance, 108));
ok('the nearest lap: 105 m on 10 m lanes is 11 laps up and 11 nearest (10.5 goes up), 104 m is 11 and 10; the lanes then drive a little less or more than asked', Ds.config({ sessionType: 'race', raceBy: 'distance', distance: 104, distanceRound: 'nearest' }, { length: 10, lanes: 1, laneModifier: 'none' }, 1).lanes[0].laps === 10
  && Ds.config({ sessionType: 'race', raceBy: 'distance', distance: 104 }, { length: 10, lanes: 1, laneModifier: 'none' }, 1).lanes[0].laps === 11 && Ds.config({ sessionType: 'race', raceBy: 'distance', distance: 104, distanceRound: 'nearest' }, { length: 10, lanes: 1, laneModifier: 'none' }, 1).round === 'nearest'
  && Ds.config({ sessionType: 'race', raceBy: 'distance', distance: 104, distanceRound: 'rubbish' }, { length: 10, lanes: 1, laneModifier: 'none' }, 1).round === 'up');
ok('a lane with no length cannot be worked out: no laps (the race has no limit for it), and the other lanes are fine', (() => { const c = Ds.config({ sessionType: 'race', raceBy: 'distance', distance: 100 }, { lanes: 2, laneModifier: 'measured', laneLengths: ', 10' }, 2); return c.lanes[0].laps === 0 && c.lanes[0].length === 0 && c.lanes[0].distance === 0 && c.lanes[1].laps === 10; })());
ok('the longest time: minutes as asked, 0 without one; nothing for a race that is not by distance', Ds.config({ sessionType: 'race', raceBy: 'distance', distance: 100, distanceMax: 12 }, measured, 3).max === 12 && same.max === 0 && Ds.config({ sessionType: 'race', laps: 10 }, measured, 3) === null);
ok('...a heat race is worked out in the same way', Ds.config({ sessionType: 'heats', heatBy: 'distance', distance: 100 }, measured, 3).lanes.length === 3);
ok('laps of a lane: from the config, the nearest lane for a number that is too big, 0 without a config', Ds.lapsOfLane(bigger, 0) === 10 && Ds.lapsOfLane(bigger, 1) === 9 && Ds.lapsOfLane(bigger, 9) === 9 && Ds.lapsOfLane(null, 0) === 0 && Ds.lapsOfLane({}, 0) === 0);

// ---- what stops a distance race ----
const dist = { sessionType: 'race', raceBy: 'distance', distance: 100 };
ok('no problem for a track with lane lengths, nor for a race that is not by distance', Ds.problem(dist, measured, 3) === '' && Ds.problem({ sessionType: 'race', laps: 10 }, { lanes: 2 }, 2) === '' && Ds.problem(dist, null, 2) === '');
ok('a track without a length: the laps cannot be worked out ', /no length/.test(Ds.problem(dist, { lanes: 2 }, 2)) && /Database/.test(Ds.problem(dist, { lanes: 2 }, 2)));
ok('...a lane without a length is named (lane 1, or lanes 1 and 3)', /^Lane 1 has no length/.test(Ds.problem(dist, { lanes: 2, laneModifier: 'measured', laneLengths: ', 10' }, 2)) && /^Lanes 1, 3 have no length/.test(Ds.problem(dist, { lanes: 3, laneModifier: 'measured', laneLengths: ', 10,' }, 3)));
ok('...no distance: the setup has none', /no distance/.test(Ds.problem({ ...dist, distance: 0 }, measured, 3)) && /no distance/.test(Ds.problem({ ...dist, distance: '' }, measured, 3)) && /no distance/.test(Ds.problem({ sessionType: 'race', raceBy: 'distance' }, null, 3)));

// ---- the distance of a car ----
ok('the lap time to expect: the average of the last three laps that count, else the last lap; nothing without a lap', Ds.expectedLap([6000, 5000, 5200, 4800]) === 5000 && Ds.expectedLap([5000]) === 5000 && Ds.expectedLap([]) === null && Ds.expectedLap(undefined) === null
  && Ds.expectedLap([5000, 9000, 5200], [false, true, false]) === 5100 && Ds.expectedLap([9000], [true]) === 9000);
const lk = Ds.look(10, 4, 10, { lapMs: 5000, sinceMs: 2500 });
ok('exact: the laps times the length (4 laps of 10 m: 40 m); smooth: plus the part of the lap (half a lap: 45 m)', Ds.look(10, 4, 10, null).exact === 40 && Ds.look(10, 4, 10, null).driven === 40 && near(lk.driven, 45) && lk.exact === 40);
ok('...the target is the laps to drive times the length (100 m), what is left to the line, the laps left and how far the race is', lk.target === 100 && near(lk.left, 55) && lk.lapsLeft === 6 && lk.lapsTarget === 10 && near(lk.pct, 45));
ok('...the estimate never passes the next crossing (0.99 of a lap), and nothing is estimated for a car that is slower than expected', near(Ds.look(10, 4, 10, { lapMs: 5000, sinceMs: 99999 }).driven, 49.9) && Ds.look(10, 4, 10, { lapMs: 5000, sinceMs: 0 }).driven === 40 && Ds.look(10, 4, 10, { lapMs: 0, sinceMs: 100 }).driven === 40);
ok('...a car that has driven all its laps is exact (no estimate past the finish), and does not go over 100%', Ds.look(10, 10, 10, { lapMs: 5000, sinceMs: 2500 }).driven === 100 && Ds.look(10, 10, 10, { lapMs: 5000, sinceMs: 2500 }).left === 0 && Ds.look(10, 10, 10, null).pct === 100 && Ds.look(10, 12, 10, null).pct === 100 && Ds.look(10, 12, 10, null).left === 0);
ok('...a race with no limit has no target, nothing left and no percentage, but a distance driven', (() => { const l = Ds.look(10, 4, 0, { lapMs: 5000, sinceMs: 2500 }); return near(l.driven, 45) && l.target === 0 && l.left === null && l.lapsLeft === null && l.pct === null; })());
ok('...a lane with no length has no distance at all, but still the laps left', (() => { const l = Ds.look(0, 4, 10, null); return l.driven === null && l.exact === null && l.left === null && l.pct === null && l.lapsLeft === 6; })());

// ---- written ----
ok('a distance as it is shown: 84 m, one or two decimals, kilometres from 1000 m; feet and miles; a dash for nothing', Ds.text(84.3, 'm') === '84 m' && Ds.text(84.3, 'm', 1) === '84.3 m' && Ds.text(84.27, 'm', 2) === '84.27 m' && Ds.text(1234, 'm') === '1.23 km' && Ds.text(999.4, 'm') === '999 m'
  && Ds.text(30.48, 'ft') === '100 ft' && Ds.text(30.48, 'ft', 1) === '100.0 ft' && Ds.text(1609.344, 'ft') === '1.00 mi' && Ds.text(NaN, 'm') === '–' && Ds.text(undefined, 'm') === '–' && Ds.text(5, 'x') === '5 m' && Ds.text(5, 'm', 9) === '5.00 m');
ok('the length of a race in words', Ds.lengthText({ distance: 100 }, 'm') === '100 m' && Ds.lengthText({ distance: 100 }, 'ft') === '328 ft');
ok('the unit of a widget: its own choice, else the setting of App Settings (feet only when it says so)', Ds.unitOf({ unit: 'ft' }, 'm') === 'ft' && Ds.unitOf({ unit: 'm' }, 'ft') === 'm' && Ds.unitOf({ unit: 'setting' }, 'ft') === 'ft' && Ds.unitOf({}, 'ft') === 'ft' && Ds.unitOf({}, 'm') === 'm' && Ds.unitOf(undefined, undefined) === 'm');
ok('smooth is the default; exact only when the widget says so', Ds.smoothOn({}) && Ds.smoothOn(undefined) && Ds.smoothOn({ update: 'smooth' }) && !Ds.smoothOn({ update: 'exact' }));

// ---- the race engine ----
const people = [0, 1, 2].map(i => ({ lane: i, driverId: 'd' + i, carId: 'c' + i, driverName: ['Alex', 'Sam', 'Kim'][i], nickname: '', carName: 'car' }));
const cfgFor = (setup: object, track?: object, lanes?: number) => Ds.config({ sessionType: 'race', raceBy: 'distance', ...setup }, track || measured, lanes || 3);
const mk = (setup: object, over: object = {}, entries: SF.RaceEntry[] = people) => { const e = E.createRace({ type: 'race', laps: 0, distance: cfgFor(setup), endRule: 'all', entries, ...over }); e.start(0); return e; };
// lane 1: 5 s a lap, lane 2: 5.2 s, lane 3: 5.5 s
const drive = (e: SF.Race, ms: number[], upTo: number) => { for (let n = 1; n <= upTo; n++) ms.forEach((m: number, i: number) => { if (!e.cars[i].done) e.cross(i, Math.round(n * m)); }); };
{
  const e = mk({ distance: 52 }); // lanes of 10, 10.25 and 10.5 m: 6, 6 and 5 laps
  ok('the laps every lane has to drive come from its length (52 m: 6 laps on 10 m, 6 laps on 10.25 m, 5 laps on 10.5 m)', e.limitOf(e.cars[0]) === 6 && e.limitOf(e.cars[1]) === 6 && e.limitOf(e.cars[2]) === 5 && e.lapLimit === 6 && !!e.distance);
  drive(e, [5000, 5200, 5500], 6);
  ok('a car finishes when it has driven its own laps (lane 3 after 5 laps, the others after 6)', e.cars[2].laps.length === 5 && e.cars[0].laps.length === 6 && e.cars[1].laps.length === 6 && e.cars.every((c: SF.Car) => c.done));
  ok('...the race is over when every car has finished, and the places go by who crossed first (lane 3 with 5 laps at 27.5 s, lane 1 at 30 s, lane 2 at 31.2 s)', e.status === 'finished' && e.endedBy === 'Every car finished' && e.cars[2].place === 1 && e.cars[0].place === 2 && e.cars[1].place === 3);
  ok('...and the standings are the same, with the gaps in time between the finishes', e.standings().map((r: SF.RaceStanding) => r.car.driverName).join() === 'Kim,Alex,Sam' && e.standings()[1].gap === '+2.500' && e.standings()[2].gap === '+3.700');
  ok('a car that has driven its laps counts as finished by laps (and its time is the finish time), a car that has not does not', e.finishedLaps(e.cars[0]) && e.finishedLaps(e.cars[2]) && e.timeOf(e.cars[2]) === 27500);
}
{
  const e = mk({ distance: 52, }, { endRule: 'leader' });
  drive(e, [5000, 5200, 5500], 5);
  ok('when the lead car finishes the race ends (the first car to drive its distance): lane 3 after 5 laps', e.status === 'finished' && e.endedBy === 'The lead car finished' && e.cars[2].done && !e.cars[0].done);
  ok('...the cars that did not finish rank by the distance they drove, not by the laps (lane 1: 5 laps of 10 m = 50 m, lane 2: 5 laps of 10.25 m = 51.25 m is ahead of it)', e.standings().map((r: SF.RaceStanding) => r.car.driverName).join() === 'Kim,Sam,Alex');
}
{
  const e = mk({ distance: 52 });
  [5000, 10000].forEach(t => e.cross(0, t)); [5200, 10400, 15600].forEach(t => e.cross(1, t)); [5500, 11000, 16500].forEach(t => e.cross(2, t));
  ok('while the race runs, the cars rank by the distance driven (lane 1: 2 laps = 20 m, lane 2: 3 laps = 30.75 m, lane 3: 3 laps = 31.5 m)', e.standings().map((r: SF.RaceStanding) => r.car.driverName).join() === 'Kim,Sam,Alex');
  const g = e.standings().map((r: SF.RaceStanding) => r.gap);
  // Sam has driven 30.75 m at 15.6 s. Kim drove 30.75 m after 2 laps (21 m) at 11 s and 9.75 m of the third lap (of 10.5 m): 11 + 9.75/10.5 * 5.5 = 16.107 s -> Sam is 0 s behind? no, Kim was there at 16.107, Sam at 15.6
  ok('...a gap is the time at the same distance, between the crossings of the line: Sam was at 30.75 m after 15.6 s, Kim after 16.107 s, so Sam is not behind Kim (0)', g[0] === '' && g[1] === '+0.000');
  // Alex has 2 laps = 20 m at 10 s. Kim was at 20 m after 10.5 m (5.5 s) + 9.5 m of lap 2 (5.5 * 9.5/10.5 = 4.976) = 10.476 s
  ok('...a car that is further behind: Alex drove 20 m in 10 s, Kim in 10.476 s, so Alex is not behind her at that distance either (0)', g[2] === '+0.000');
}
{
  // a leader that is slower per metre than the car behind: the gap is how long after the leader the car was at the same distance
  const e = mk({ distance: 60 }, {}, people.slice(0, 2));
  [6000, 12000].forEach(t => e.cross(0, t)); [5000, 10400, 15500].forEach(t => e.cross(1, t));
  const st = e.standings();
  ok('the car with the most distance leads, and the one behind it has the gap at ITS distance (Alex 2 laps = 20 m at 12 s; Sam was at 20 m after 10.25 + 9.75 m... at 10.4 + part of lap 3)', st[0].car.driverName === 'Sam' && st[1].car.driverName === 'Alex');
  // Sam at 20 m: 1 lap = 10.25 m at 5 s; 2 laps = 20.5 m at 10.4 s; 20 m is in lap 2: 5 + (20 - 10.25) / 10.25 * 5.4 = 5 + 5.1366 = 10.1366
  ok('...Alex is behind by 12 - 10.137 = 1.863 s', st[1].gap === '+1.863');
}
{
  const e = mk({ distance: 30 });
  ok('the gaps before anybody has crossed the line are empty (and nothing breaks)', e.standings().every((r: SF.RaceStanding) => r.gap === ''));
  e.cross(1, 5000); const st = e.standings();
  ok('a car with a lap leads cars without one, and the others have no gap yet (they have not driven anything)', st[0].car.driverName === 'Sam' && st[1].gap === '' && st[2].gap === '');
}
{
  const e = mk({ distance: 52, distanceMax: 0.5 }); // half a minute at most; lanes of 10, 10.25 and 10.5 m: 6, 6 and 5 laps
  const times = [5000, 6000, 10000], at: [number, number][] = []; times.forEach((m, i) => { for (let n = 1; n <= 6; n++) at.push([n * m, i]); }); at.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let timeUpBefore: boolean | null = null;
  at.forEach(([t, i]) => { if (e.status === 'finished' || e.cars[i].done) return; if (t >= 30000 && timeUpBefore === null) { e.tick(29999); timeUpBefore = e.timeUp; } e.cross(i, t); });
  ok('a longest time ends the race like the time of a timed race: the time is not up before, and after it every car finishes on its next crossing', timeUpBefore === false && e.timeUp === true && e.status === 'finished' && e.endedBy === 'Every car finished' && e.cars.every((c: SF.Car) => c.done));
  ok('...lane 1 drove its 6 laps (60 m) in time, lane 2 finished on its 5th crossing (51.25 m), lane 3 on its 3rd (31.5 m): laps 6, 5 and 3', e.cars.map((c: SF.Car) => c.laps.length).join() === '6,5,3');
  ok('...the car that reached its distance ranks first, and the others by the distance they drove (Sam 51.25 m, Kim 31.5 m)', e.standings().map((r: SF.RaceStanding) => r.car.driverName).join() === 'Alex,Sam,Kim' && e.finishedLaps(e.cars[0]) && !e.finishedLaps(e.cars[1]) && !e.finishedLaps(e.cars[2]));
}
{
  const e = mk({ distance: 52, distanceMax: 0 });
  e.tick(10 * 3600 * 1000);
  ok('0 is no longest time: the race lasts until the distance is driven', e.timeUp === false && e.status === 'running');
}
{
  const e = mk({ distance: 52 }, {}, people.slice(0, 2));
  e.cross(0, 5000); e.cross(0, 10000); e.cross(1, 5200);
  ok('the estimate of the time a car needs for its laps uses its own laps to drive (lane 1: 6 laps at its average of 5 s)', e.estimateOf(e.cars[0]) === 10000 + 4 * 5000 && e.estimateOf(e.cars[1]) === 5200 + 5 * 5200);
}
{
  const e = mk({ distance: 52 }, { distance: null }, people);
  ok('without the distance settings the laps of the race are the limit of every lane, as they were', e.limitOf(e.cars[0]) === 0 && e.distance === null);
  const f = E.createRace({ type: 'race', laps: 4, distance: null, endRule: 'all', entries: people }); f.start(0);
  ok('...a race by laps: 4 laps for every car, and no distance mode', f.limitOf(f.cars[2]) === 4 && f.lapLimit === 4 && f.distance === null);
  const g = E.createRace({ type: 'timed', duration: 5, distance: cfgFor({ distance: 52 }), entries: people }); g.start(0);
  ok('...and a timed race ignores a distance it is given', g.limitOf(g.cars[0]) === 0 && g.distance === null);
}
{
  const e = mk({ distance: 52 }, {}, people.slice(0, 2));
  e.cross(0, 5000); e.cross(1, 5200); e.cross(0, 10000); e.cross(1, 10400);
  const gi = e.gapInfo();
  ok('the numbers for the spoken calls come from the distance too (Alex 2 laps = 20 m at 10 s; Sam 2 laps = 20.5 m at 10.4 s leads; Alex is behind him)', gi[1].pos === 1 && gi[1].lead === null && gi[0].pos === 2 && gi[0].lead !== null && gi[0].lead >= 0 && gi[0].ahead === gi[0].lead && gi[0].down === 0);
  e.cross(1, 15600); e.cross(1, 20800); e.cross(1, 26000);
  ok('...and how many full laps a car is behind: Sam 5 laps of 10.25 m = 51.25 m, Alex 2 laps of 10 m = 20 m: 3 laps behind', e.gapInfo()[0].down === 3);
}
{
  // a heat race starts a race for every heat with a lane per car; the lane is what decides the laps
  const heatLane: SF.RaceEntry[] = [{ lane: 2, driverId: 'd0', driverName: 'Alex', carName: 'c' }, { lane: 0, driverId: 'd1', driverName: 'Sam', carName: 'c' }];
  const e = mk({ distance: 52 }, {}, heatLane);
  ok('in a heat the lane of the car decides its laps (lane 3: 5 laps, lane 1: 6 laps)', e.limitOf(e.cars[0]) === 5 && e.limitOf(e.cars[1]) === 6);
}

console.log(fails ? fails + ' DISTANCE TESTS FAILED' : 'ALL DISTANCE TESTS PASSED'); process.exit(fails ? 1 : 0);
