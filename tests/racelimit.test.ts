// 1.62.0: a Race can be limited by a time (next to laps and a distance), the old session type Timed race becomes a Race limited by a time, and the Next Heat widget.
const RL = require('../renderer/racelimit.js'), Hs = require('../renderer/homestats.js'), Ds = require('../renderer/distance.js');
let fails = 0; const ok = (m: string, c: boolean) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };

// ---- what limits a race ----
{ const old: Partial<SF.RaceSetup> = { sessionType: 'timed', duration: 7, name: 'Old', laps: 9 };
  ok('a Timed race of before 1.62.0 is a Race limited by a time, with the same minutes and nothing else changed', RL.upgrade(old) === true && old.sessionType === 'race' && old.raceBy === 'time' && old.duration === 7 && old.name === 'Old' && old.laps === 9);
  ok('...and doing it twice changes nothing more', RL.upgrade(old) === false && old.sessionType === 'race' && old.raceBy === 'time');
  ok('any other setup is left alone (a race by laps, a heat race by time, qualifying, nothing at all)', (() => { const l: [Partial<SF.RaceSetup>, Partial<SF.RaceSetup>, ...unknown[]] = [{ sessionType: 'race', raceBy: 'laps' }, { sessionType: 'heats', heatBy: 'time' }, { sessionType: 'qualifying' }, {}, null, undefined, 'x'];
    return l.every((s) => RL.upgrade(s) === false) && l[0].sessionType === 'race' && l[1].sessionType === 'heats'; })());
  ok('a race is limited by a time when it says so, and a Timed race as the race screen works with it is too', RL.isTime({ sessionType: 'race', raceBy: 'time' }) && RL.isTime({ sessionType: 'timed' }) && !RL.isTime({ sessionType: 'race', raceBy: 'distance' }) && !RL.isTime({ sessionType: 'race' }) && !RL.isTime({ sessionType: 'heats', heatBy: 'time' }) && !RL.isTime(null));
  const s = { sessionType: 'race', raceBy: 'time', duration: 4, laps: 20 }, e = RL.effective(s);
  ok('the race screen works with a Timed race, and the setup itself is not changed', e.sessionType === 'timed' && e.duration === 4 && e.raceBy === 'time' && s.sessionType === 'race' && RL.effective({ sessionType: 'race', raceBy: 'laps' }).sessionType === 'race' && RL.effective(null) === null);
  ok('a Race limited by a time is no race by distance', !Ds.isOn(s) && !Ds.isOn(e));
}

// ---- the words on Home ----
{ const rules = (s: Partial<SF.RaceSetup>, n?: Record<string, unknown>) => Object.fromEntries(Hs.rules(s, { typeLabel: 'Race', distUnit: 'm', ...n }));
  ok('the rules on Home say the minutes of a race limited by a time, and the laps or the distance of the other races', rules({ sessionType: 'race', raceBy: 'time', duration: 12, laps: 20 }).Length === '12 minutes' && rules({ sessionType: 'race', raceBy: 'laps', laps: 20 }).Length === '20 laps'
    && rules({ sessionType: 'race', laps: 8 }).Length === '8 laps' && rules({ sessionType: 'race', raceBy: 'distance', distance: 100 }).Length === '100 m' && rules({ sessionType: 'race', raceBy: 'time' }).Length === '5 minutes');
  ok('...and a race limited by a time has the rules of a race (penalties, damage, weather)', (() => { const r = rules({ sessionType: 'race', raceBy: 'time', duration: 3 }); return 'Penalties' in r && 'Damage' in r && 'Weather' in r; })());
}

ok('the lists on Home name the kinds of session "Race" and "Timed race" (a race limited by a time is saved as a Timed race)', Hs.recent({ sessions: [{ id: 'a', sessionType: 'race', date: '2026-10-01T10:00:00Z', standings: [] }, { id: 'b', sessionType: 'timed', date: '2026-10-02T10:00:00Z', standings: [] }], count: 10 }).map((r: { kind: string }) => r.kind).sort().join() === 'Race,Timed race');

console.log(fails ? fails + ' RACE LIMIT TESTS FAILED' : 'ALL RACE LIMIT TESTS PASSED'); process.exit(fails ? 1 : 0);
