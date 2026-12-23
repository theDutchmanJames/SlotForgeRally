// 1.62.0: a Race can be limited by a time (next to laps and a distance), the old session type Timed race becomes a Race limited by a time, and the Next Heat widget.
const fs = require('fs'), os = require('os'), path = require('path');
const RL = require('../renderer/racelimit.js'), Hs = require('../renderer/homestats.js'), Ds = require('../renderer/distance.js');
const Database = require('../db.js'), T = require('../transfer.js'), schema = require('../schema.js');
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

// ---- the setup form ----
const F = schema.racesetups, field = (k: string) => F.fields.find((f: SF.SchemaPickFieldDef) => f.key === k);
const shown = (f: SF.SchemaPickFieldDef, vals: Record<string, string>) => !f.showIf || f.showIf.some((c) => Object.entries(c).every(([k, vs]) => vs.includes(vals[k] ?? '')));
const keys = (vals: Record<string, string>) => F.fields.filter((f: SF.SchemaPickFieldDef) => shown(f, vals)).map((f: SF.SchemaPickFieldDef) => f.key);
ok('the session types: no Timed race any more, and the Race is just "Race"', field('sessionType').options.map((o: string[]) => o[0]).join() === 'practice,race,heats,solo' && field('sessionType').options.find((o: string[]) => o[0] === 'race')[1] === 'Race');
ok('"The race is over after" (1.69.0: it was "The race is limited by") has a time next to laps and a distance, in the order laps, time, distance, and the hint says how a time race is decided', field('raceBy').label === 'The race is over after' && field('raceBy').options.map((o: string[]) => o[0]).join() === 'laps,time,distance' && field('raceBy').options.find((o: string[]) => o[0] === 'time')[1] === 'Time' && /most laps/.test(field('raceBy').hint) && /lowest total time/.test(field('raceBy').hint));
ok('a race limited by a time asks for the minutes and not for the laps, the distance or the rule about the lead car', (() => { const k = keys({ sessionType: 'race', raceBy: 'time' });
  return k.includes('duration') && !k.includes('laps') && !k.includes('endRule') && !k.includes('distance') && !k.includes('distanceMax'); })());
ok('...a race by laps asks for the laps and the lead car rule and not for the minutes (as before), also when raceBy was never saved', ['laps', ''].every(r => { const k = keys({ sessionType: 'race', raceBy: r }); return k.includes('laps') && k.includes('endRule') && !k.includes('duration'); }));
ok('...a race by a distance asks for the distance and the lead car rule', (() => { const k = keys({ sessionType: 'race', raceBy: 'distance' }); return k.includes('distance') && k.includes('endRule') && !k.includes('duration') && !k.includes('laps'); })());
ok('...all the rules of a race (penalties, fuel, damage, weather...) are asked for a race limited by a time too', (() => { const t = keys({ sessionType: 'race', raceBy: 'time' }), l = keys({ sessionType: 'race', raceBy: 'laps' });
  return ['penaltySystem', 'fuelRules', 'damageSystem', 'weather', 'lightsMin', 'trackCallAction'].every(k => t.includes(k) === l.includes(k) && t.includes(k)); })());
ok('a heat race by time still asks for its minutes', keys({ sessionType: 'heats', heatBy: 'time' }).includes('duration')
  && !keys({ sessionType: 'practice' }).includes('duration') && !keys({ sessionType: 'heats', heatBy: 'laps' }).includes('duration'));
ok('a heat is over after laps, a time or a distance, with the same words as a race (1.69.0: it was "Each heat is limited by" with "A time")', field('heatBy').label === 'Each heat is over after' && field('heatBy').options.map((o: string[]) => o.join(':')).join() === 'laps:Laps,time:Time,distance:Distance' && /Time: every heat runs for the same time/.test(field('heatBy').hint));

// ---- old data ----
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rl-'));
{ const f = path.join(tmpDir, 'old.json');
  fs.writeFileSync(f, JSON.stringify({ version: '1.61.2', racesetups: [{ id: 'a', name: 'Club night', sessionType: 'timed', duration: 12, track: '' }, { id: 'b', name: 'Sprint', sessionType: 'race', raceBy: 'laps', laps: 10 }, { id: 'c', name: 'Heats', sessionType: 'heats', heatBy: 'time', duration: 3 }] }));
  const d = new Database(f), by = (id: string) => d.data.racesetups.find((r: SF.RaceSetup) => r.id === id);
  ok('a database from before 1.62.0: the Timed race setup is a Race limited by a time, with its minutes', by('a').sessionType === 'race' && by('a').raceBy === 'time' && by('a').duration === 12 && by('a').name === 'Club night');
  ok('...the other setups are the same as they were', by('b').sessionType === 'race' && by('b').raceBy === 'laps' && by('b').laps === 10 && by('c').sessionType === 'heats' && by('c').heatBy === 'time' && by('c').duration === 3);
  d.add('racesetups', { name: 'New', sessionType: 'race', raceBy: 'time', duration: 5 }); d.saveNow();
  const d2 = new Database(f), again = d2.data.racesetups.find((r: SF.RaceSetup) => r.id === 'a');
  ok('...saved and read again it stays a Race limited by a time', again.sessionType === 'race' && again.raceBy === 'time' && again.duration === 12 && d2.data.racesetups.length === 4 && d2.data.racesetups.filter((r: SF.RaceSetup) => r.sessionType === 'timed').length === 0);
}
{ // a file made by an older version holds a Timed race: it comes in as a Race limited by a time
  const mk = () => new Database(path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'rl-')), 'db.json')), a = mk(), b = mk();
  const s1 = a.add('racesetups', { name: 'Friday', sessionType: 'race', raceBy: 'laps', laps: 5 }), s2 = a.add('racesetups', { name: 'Timed Friday', sessionType: 'race', raceBy: 'time', duration: 9 });
  const bundle = T.collect(a.data, { racesetups: [s1.id, s2.id] }, false); bundle.items.racesetups.find((r: SF.RaceSetup) => r.name === 'Timed Friday').sessionType = 'timed'; delete bundle.items.racesetups.find((r: SF.RaceSetup) => r.name === 'Timed Friday').raceBy; // (as an export of 1.61.2 has it)
  T.apply(b, bundle);
  const t = b.data.racesetups.find((r: SF.RaceSetup) => r.name === 'Timed Friday'), r = b.data.racesetups.find((x: SF.RaceSetup) => x.name === 'Friday');
  ok('an export file of an older version: its Timed race is imported as a Race limited by a time', !!t && t.sessionType === 'race' && t.raceBy === 'time' && t.duration === 9 && !!r && r.sessionType === 'race' && r.raceBy === 'laps' && r.laps === 5);
}

// ---- the words on Home ----
{ const rules = (s: Partial<SF.RaceSetup>, n?: Record<string, unknown>) => Object.fromEntries(Hs.rules(s, { typeLabel: 'Race', distUnit: 'm', ...n }));
  ok('the rules on Home say the minutes of a race limited by a time, and the laps or the distance of the other races', rules({ sessionType: 'race', raceBy: 'time', duration: 12, laps: 20 }).Length === '12 minutes' && rules({ sessionType: 'race', raceBy: 'laps', laps: 20 }).Length === '20 laps'
    && rules({ sessionType: 'race', laps: 8 }).Length === '8 laps' && rules({ sessionType: 'race', raceBy: 'distance', distance: 100 }).Length === '100 m' && rules({ sessionType: 'race', raceBy: 'time' }).Length === '5 minutes');
  ok('...and a race limited by a time has the rules of a race (penalties, damage, weather)', (() => { const r = rules({ sessionType: 'race', raceBy: 'time', duration: 3 }); return 'Penalties' in r && 'Damage' in r && 'Weather' in r; })());
}

ok('the lists on Home name the kinds of session "Race" and "Timed race" (a race limited by a time is saved as a Timed race)', Hs.recent({ sessions: [{ id: 'a', sessionType: 'race', date: '2026-10-01T10:00:00Z', standings: [] }, { id: 'b', sessionType: 'timed', date: '2026-10-02T10:00:00Z', standings: [] }], count: 10 }).map((r: { kind: string }) => r.kind).sort().join() === 'Race,Timed race');

fs.rmSync(tmpDir, { recursive: true, force: true });
console.log(fails ? fails + ' RACE LIMIT TESTS FAILED' : 'ALL RACE LIMIT TESTS PASSED'); process.exit(fails ? 1 : 0);
