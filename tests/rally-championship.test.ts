// SlotForge Rally: championship points and season standings (renderer/rally/championship.ts, ENGINE-SPEC §8), against DATA.md.
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const C = require('../renderer/rally/championship.js'),
  S = require('../renderer/rally/standings.js'),
  F = require('./fixtures/rally/winter-event.ts');

interface Score {
  driverId: string;
  entryId: string | null;
  classId?: string | null;
  place: number | null;
  pts: number;
  ps: number;
  excluded?: boolean;
  junior?: boolean;
}
interface Round {
  n: number;
  provisional: boolean;
  scores: Score[];
}
interface Cell {
  state: string;
  pts: number;
  place: number | null;
  dropped: boolean;
  provisional: boolean;
}
interface Row {
  id: string;
  pos: number;
  total: number;
  gap: number;
  cells: Cell[];
  tie: { with: string[]; decidedBy: string } | null;
  guest: boolean;
}
const cfg = (more = {}, more2 = {}) => F.cfg({ powerStage: { on: true }, champ: more, ...more2 });
const finalEvent = () => ({ ...F.event(), state: 'final' });
const r3 = (c = cfg(), runs = F.results(), ev: Record<string, unknown> = finalEvent()): Round => C.round(ev, runs, c);
const champ = (more = {}) => ({
  id: 'winter-2026',
  name: 'Winter Series 2026–27',
  rulebookId: 'default',
  rounds: F.ROUNDS,
  roster: [],
  ...more
});
const of = (r: Round, name: string) => r.scores.find(s => s.driverId === F.driverId(name))!;
// a round given as plain scores: [driver, place, points]
const plain = (n: number, list: [string, number | null, number][], more: Partial<Score> = {}): Round => ({
  n,
  provisional: false,
  scores: list.map(([driverId, place, pts]) => ({ driverId, entryId: null, place, pts, ps: 0, ...more }))
});
// rounds 1 and 2 of DATA (their bonuses are in the points; the places are the order of the points)
const early = (n: 1 | 2): Round => {
  const list = F.SEASON.map((x: [string, number, number, number]) => [F.driverId(x[0]), x[n + 1]] as [string, number]).sort(
    (a: [string, number], b: [string, number]) => b[1] - a[1]
  );
  return plain(
    n,
    list.map(([d, pts]: [string, number], i: number) => [d, i + 1, pts])
  );
};

test('driver places use the best car and close up', () => {
  const r = r3();
  assert.equal(r.provisional, false);
  assert.deepEqual(
    r.scores.map(s => [s.place, s.driverId, s.entryId, s.pts, s.ps, s.pts + s.ps]),
    [
      [1, 'Pieter Jansen', 3, 25, 0, 25],
      [2, 'Lotte Visser', 7, 20, 2, 22],
      [3, 'Jeroen Bakker', 1, 16, 3, 19],
      [4, 'Sanne de Vries', 12, 13, 0, 13],
      [5, 'Sem Willems', 19, 11, 0, 11],
      [6, 'Bram Mulder', 5, 10, 1, 11],
      [7, 'Noor Peters', 16, 9, 0, 9],
      [8, 'Kees Dekker', 11, 8, 0, 8],
      [9, 'Tom Hendriks', 8, 7, 0, 7],
      [10, 'Daan Vos', 15, 6, 0, 6],
      [11, 'Iris Smit', 10, 5, 0, 5],
      [12, 'Ruben Meijer', 17, 4, 0, 4],
      [13, 'Mila Bos', 14, 3, 0, 3],
      [14, 'Fleur Kok', 18, 2, 0, 2],
      [15, 'Eva de Boer', 9, 1, 0, 1],
      [16, 'Julia de Graaf', 20, 0, 0, 0]
    ].map(([p, d, no, ...rest]) => [p, F.driverId(d), 'e' + no, ...rest])
  );
});

test('who started on no stage scores nothing: a no-show, and a car that was at the hall but never started', () => {
  const few = { points: [25, 20, 16], minStages: 0 };
  for (const how of ['noShow', 'typed']) {
    const ev = finalEvent(),
      all: { entryId: string; stage: number; status: string; measuredUs: number | null; stageUs: number | null; shownUs: number | null }[] =
        F.results();
    ev.entries = ev.entries.filter((e: { no: number }) => [3, 7, 20].includes(e.no));
    if (how === 'noShow') ev.entries.find((e: { no: number }) => e.no === 20)!.checkIn = 'dns';
    const runs = all
      .filter(r => ['e3', 'e7', ...(how === 'typed' ? ['e20'] : [])].includes(r.entryId))
      .map(r => (r.entryId === 'e20' ? { ...r, status: 'DNS', measuredUs: null, stageUs: null, shownUs: null } : r));
    const s = r3(cfg(few), runs, ev).scores;
    assert.deepEqual(s.map(x => [x.entryId, x.place, x.pts]), [['e3', 1, 25], ['e7', 2, 20], ['e20', null, 0]], how); // prettier-ignore
  }
});

test('one imaginary car in a rally that was planned as a normal one: the round does not count', () => {
  const runs = F.results(),
    real = r3(),
    c = cfg({ bestN: 0 });
  runs.find((r: { runId: string }) => r.runId === 'e9@2').sim = true;
  const unreal = r3(cfg(), runs) as Round & { simulated?: boolean };
  assert.equal((real as Round & { simulated?: boolean }).simulated, undefined);
  assert.equal(unreal.simulated, true);
  const total = (r: Round) => C.standings(champ(), [early(1), early(2), r], c).rows.reduce((n: number, x: Row) => n + x.total, 0);
  assert.equal(total(unreal), C.standings(champ(), [early(1), early(2)], c).rows.reduce((n: number, x: Row) => n + x.total, 0)); // prettier-ignore
  assert.ok(total(real) > total(unreal));
});

test('power stage bonus by driver; equal times share the higher bonus', () => {
  const bonus = (r: Round) => r.scores.filter(s => s.ps).map(s => [s.driverId, s.ps]).sort(); // prettier-ignore
  assert.deepEqual(bonus(r3()), [['bram-mulder', 1], ['jeroen-bakker', 3], ['lotte-visser', 2]]); // prettier-ignore
  assert.equal(
    r3(F.cfg()).scores.some(s => s.ps),
    false,
    'off in the default rulebook'
  );
  // Lotte as fast as Jeroen: both 3, and Bram (third) gets the 1
  const runs = F.results();
  runs.find((r: { runId: string }) => r.runId === 'e7@5').measuredUs = F.us(20.05);
  assert.deepEqual(bonus(r3(cfg(), runs)), [['bram-mulder', 1], ['jeroen-bakker', 3], ['lotte-visser', 3]]); // prettier-ignore
  // a max time on the power stage earns nothing
  Object.assign(
    runs.find((r: { runId: string }) => r.runId === 'e7@5'),
    { status: 'MT', measuredUs: F.us(120) }
  );
  assert.equal(of(r3(cfg(), runs), 'Lotte Visser').ps, 0);
  // per class: 3-2-1 in every class
  const per = r3(cfg({}, { powerStage: { on: true, perClass: true } }));
  assert.deepEqual(
    [of(per, 'Jeroen Bakker').ps, of(per, 'Lotte Visser').ps, of(per, 'Bram Mulder').ps, of(per, 'Pieter Jansen').ps],
    [3, 3, 3, 2]
  );
  // no power stage chosen: the last stage is
  assert.deepEqual(bonus(r3(cfg(), F.results(), { ...finalEvent(), powerStage: null })), bonus(r3()));
});

test('season totals', () => {
  const t = C.standings(champ(), [early(1), early(2), r3()], cfg());
  assert.deepEqual(
    t.rows.map((r: Row) => [r.pos, r.id, r.cells[0].pts, r.cells[1].pts, r.cells[2].pts, r.total, r.gap]),
    F.SEASON.map(([d, , a, b, c, total, gap]: [string, ...number[]], i: number) => [i + 1, F.driverId(d), a, b, c, total, gap])
  );
  assert.deepEqual(
    t.cols.map((c: { state: string }) => c.state),
    ['final', 'final', 'final', 'open', 'open']
  );
  assert.equal(t.rows[0].cells[3].state, 'open');
});

const five = (pts: number[], more: Partial<Score>[] = []): Round[] =>
  pts.map((p, i) => ({ n: i + 1, provisional: false, scores: [{ driverId: 'a', entryId: null, place: 3, pts: p, ps: 0, ...more[i] }] }));
const dropped = (rounds: Round[], c = cfg()) => {
  const r: Row = C.standings(champ(), rounds, c).rows[0];
  return [r.cells.flatMap((x, i) => (x.dropped ? [i + 1] : [])), r.total];
};

test('best 4 of 5 drops the lowest, the earlier round first when equal', () => {
  assert.deepEqual(dropped(five([10, 8, 25, 8, 20])), [[2], 63]);
  assert.deepEqual(dropped(five([10, 8, 25, 8])), [[], 51], 'nothing is dropped before there are more than four');
  assert.deepEqual(dropped(five([10, 8, 25, 8, 20]), cfg({ bestN: 2 })), [[1, 2, 4], 45]);
  assert.deepEqual(dropped(five([10, 8, 25, 8, 20]), cfg({ bestN: 0 })), [[], 71]);
  // the bonus goes with its round
  assert.deepEqual(dropped(five([10, 8, 25, 8, 20], [{}, { ps: 3 }])), [[4], 66]);
  // a round the driver was not in is not a result
  const four = five([10, 8, 25, 8, 20]);
  four[2].scores = [];
  assert.deepEqual(dropped(four), [[], 46]);
});

test('dsqCannotDrop and cannotDropLast', () => {
  const exc = five([10, 0, 25, 8, 20], [{}, { excluded: true, place: null }]);
  assert.deepEqual(dropped(exc), [[4], 55]);
  assert.deepEqual(dropped(exc, cfg({ drop: { dsqCannotDrop: false } })), [[2], 63]);
  const last = five([10, 8, 25, 9, 1]);
  assert.deepEqual(dropped(last), [[5], 52]);
  assert.deepEqual(dropped(last, cfg({ drop: { cannotDropLast: true } })), [[2], 45]);
  // an exclusion of tonight comes out of the event itself
  const runs = F.results();
  runs.find((r: { runId: string }) => r.runId === 'e7@1').status = 'EXC';
  const s = of(r3(cfg(), runs), 'Lotte Visser');
  assert.deepEqual([s.place, s.pts, s.ps, s.excluded], [null, 0, 0, true]);
});

test('tie on points: most wins, then seconds, then best last result, then shared', () => {
  const season = (a: [number, number][], b: [number, number][], tieBreaks?: string[]): [Row, Row] => {
    const rounds = a.map((_, i) => plain(i + 1, [['a', ...a[i]], ['b', ...b[i]]])); // prettier-ignore
    return C.standings(champ(), rounds, cfg(tieBreaks ? { tieBreaks } : {})).rows;
  };
  const say = ([x, y]: [Row, Row]) => [x.id, x.pos, y.pos, x.tie!.decidedBy, y.tie!.decidedBy];
  assert.deepEqual(say(season([[2, 20], [2, 20]], [[1, 25], [5, 15]])), ['b', 1, 2, 'mostWins', 'mostWins']); // prettier-ignore
  assert.deepEqual(say(season([[3, 16], [4, 14]], [[2, 20], [6, 10]])), ['b', 1, 2, 'mostSeconds', 'mostSeconds']); // prettier-ignore
  assert.deepEqual(say(season([[3, 16], [5, 11]], [[5, 11], [3, 16]])), ['b', 1, 2, 'bestLast', 'bestLast']); // prettier-ignore
  assert.deepEqual(say(season([[3, 16]], [[3, 16]])), ['a', 1, 1, 'shared', 'shared']);
  assert.deepEqual(say(season([[2, 20], [2, 20]], [[1, 25], [5, 15]], ['shared'])), ['a', 1, 1, 'shared', 'shared']); // prettier-ignore
  // the latest round both drove: a was not in round 3
  const rounds = [plain(1, [['a', 3, 16], ['b', 5, 11]]), plain(2, [['a', 5, 11], ['b', 6, 10]]), plain(3, [['b', 7, 6]])]; // prettier-ignore
  assert.deepEqual(say(C.standings(champ(), rounds, cfg()).rows), ['a', 1, 2, 'bestLast', 'bestLast']);
  // a shared place skips the next one
  const three = C.standings(champ(), [plain(1, [['a', 3, 16], ['b', 3, 16], ['c', 5, 11]])], cfg()).rows; // prettier-ignore
  assert.deepEqual(
    three.map((r: Row) => r.pos),
    [1, 1, 3]
  );
});

test('per class points', () => {
  const r = r3(cfg({ perClass: true }));
  const cls = (id: string) => r.scores.filter(s => s.classId === id && s.pts > 10).map(s => [s.place, s.entryId, s.pts, s.ps]); // prettier-ignore
  assert.deepEqual(cls('modern'), [[1, 'e3', 25, 0], [2, 'e5', 20, 1], [3, 'e13', 16, 0], [4, 'e16', 13, 0], [5, 'e11', 11, 0]]); // prettier-ignore
  assert.deepEqual(cls('classic').slice(0, 3), [[1, 'e1', 25, 3], [2, 'e4', 20, 0], [3, 'e6', 16, 0]]); // prettier-ignore
  assert.equal(r.scores.length, 22, 'a driver scores in each class they have a car in');
  const t = C.tables(champ(), [r], cfg({ perClass: true }));
  assert.equal(t.drivers, null);
  assert.deepEqual(t.classes['80s90s'].rows.slice(0, 2).map((x: Row) => [x.id, x.total]), [['lotte-visser', 27], ['sanne-de-vries', 20]]); // prettier-ignore
});

test('junior and team tables', () => {
  const roster = F.SEASON.map(([d]: [string]) => ({
    driverId: F.driverId(d),
    from: 1,
    ...(d === 'Pieter Jansen' || d === 'Kees Dekker' || d === 'Eva de Boer' ? { teamId: 't1' } : {}),
    ...(d === 'Lotte Visser' || d === 'Jeroen Bakker' ? { teamId: 't2' } : {})
  }));
  const c = cfg({ junior: true, teams: { on: true, best: 2 } });
  const t = C.tables(champ({ roster }), [early(1), early(2), r3(c)], c);
  assert.deepEqual(t.juniors.rows.map((r: Row) => [r.pos, r.id, r.total]), [[1, 'mila-bos', 4], [2, 'fleur-kok', 3]]); // prettier-ignore
  // t1: Pieter + Kees (Eva is the third): 28 + 33 + 33; t2: Lotte + Jeroen: 44 + 33 + 41
  assert.deepEqual(
    t.teams.rows.map((r: Row) => [r.pos, r.id, r.cells.slice(0, 3).map(x => x.pts), r.total]),
    [
      [1, 't2', [44, 33, 41], 118],
      [2, 't1', [28, 33, 33], 94]
    ]
  );
  const off = C.tables(champ({ roster }), [r3()], cfg());
  assert.deepEqual([off.juniors, off.teams, off.classes], [null, null, null]);
});

test('guests noPoints moves the others up', () => {
  const roster = F.SEASON.map(([d]: [string]) => ({ driverId: F.driverId(d), from: d === 'Jeroen Bakker' ? 4 : 1 })).filter(
    (r: { driverId: string }) => r.driverId !== 'pieter-jansen'
  );
  const c = cfg({ guests: 'noPoints' }),
    r: Round = C.round(finalEvent(), F.results(), c, champ({ roster }));
  // Pieter is a guest and Jeroen joins in round 4: Lotte wins, Sanne is second (and third on the power stage, behind Bram)
  assert.deepEqual(r.scores.slice(0, 2).map(s => [s.driverId, s.place, s.pts, s.ps]), [['lotte-visser', 1, 25, 3], ['sanne-de-vries', 2, 20, 1]]); // prettier-ignore
  const t = C.standings(champ({ roster }), [r], c);
  assert.ok(!t.rows.some((x: Row) => x.id === 'pieter-jansen'));
  assert.equal(t.rows.find((x: Row) => x.id === 'jeroen-bakker').cells[2].state, 'na');
  // by default a guest scores like everyone, and is marked
  const def = C.standings(champ({ roster }), [C.round(finalEvent(), F.results(), cfg(), champ({ roster }))], cfg());
  assert.deepEqual([def.rows[0].id, def.rows[0].total, def.rows[0].guest], ['pieter-jansen', 25, true]);
});

test('a provisional round shows amber and does not count until final', () => {
  const rounds = (event: Record<string, unknown>) => [early(1), early(2), C.round(event, F.results(), cfg())];
  const live = C.standings(champ(), rounds(F.event()), cfg());
  const pieter = live.rows.find((r: Row) => r.id === 'pieter-jansen');
  assert.deepEqual([pieter.cells[2].pts, pieter.cells[2].provisional, pieter.total], [25, true, 45]);
  assert.equal(live.cols[2].state, 'provisional');
  const pub = S.publish(F.event(), F.results(), cfg(), { wall: F.at('21:41'), by: 'Director' });
  const done = C.standings(champ(), rounds(pub.event), cfg());
  assert.deepEqual([done.rows[0].total, done.cols[2].state], [70, 'final']);
});

test('not classified, too few stages, withdrawn: no points', () => {
  const runs = F.results();
  Object.assign(
    runs.find((r: { runId: string }) => r.runId === 'e7@2'),
    { status: 'DNF', measuredUs: null }
  );
  const dnf = r3(cfg(), runs);
  assert.deepEqual([of(dnf, 'Lotte Visser').place, of(dnf, 'Lotte Visser').pts], [null, 0]);
  assert.equal(of(dnf, 'Jeroen Bakker').place, 2, 'the places close up');
  // car 20 missed a stage: four driven, five needed
  assert.equal(of(r3(cfg({ minStages: 5, points: Array(20).fill(5) })), 'Julia de Graaf').pts, 0);
  assert.equal(of(r3(cfg({ minStages: 4, points: Array(20).fill(5) })), 'Julia de Graaf').pts, 5);
  const ev = finalEvent();
  ev.entries[2].checkIn = 'wd'; // (car 3; his other car, 4, is the best one now)
  const wd = of(r3(cfg(), F.results(), ev), 'Pieter Jansen');
  assert.deepEqual([wd.entryId, wd.place], ['e4', 11]);
});
test('a simulated rally never counts for a real championship, only for a simulated one', () => {
  const roster = F.SEASON.map(([d]: [string]) => ({ driverId: F.driverId(d), from: 1 })),
    sim: Round & { simulated?: true } = r3(cfg(), F.results(), { ...finalEvent(), simulated: true });
  assert.equal(sim.simulated, true);
  const total = (extra: Record<string, unknown>) =>
    C.standings({ ...champ({ roster }), ...extra }, [sim], cfg()).rows.reduce((n: number, r: { total: number }) => n + r.total, 0);
  assert.equal(total({}), 0);
  assert.ok(total({ simulated: true }) > 0);
});
export type {};
