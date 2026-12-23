// The Database pages of the rally (renderer/library/): the book of the club on the sample of DATA.md read from a real database, the Record Book with its
// exports, the statistics, the stage library and the class page.
const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  { club } = require('./libraryscene.ts');
const Book = require('../renderer/library/librarybook.js'),
  Records = require('../renderer/library/libraryrecords.js'),
  Cards = require('../renderer/library/librarycards.js'),
  Classes = require('../renderer/library/libraryclasses.js'),
  Stages = require('../renderer/library/librarystages.js'),
  Look = require('../renderer/library/librarylook.js'),
  Rec = require('../renderer/rallyrecords.js'),
  Ev = require('../renderer/rally/event.js'),
  S = require('../renderer/rally/stage.js');
type Any = any; // stored records and what the pages make of them

const LOOP = 'lapLoop/3/standing';
/** the lists around the book, as librarypages.ts makes them */
async function around(api: Any) {
  const [tracks, classes, drivers, cars] = await Promise.all(['tracks', 'raceclasses', 'drivers', 'slotcars'].map(e => api.list(e)));
  const stages = tracks.map((r: Any) => {
    const s = Rec.stageOf(r);
    return { id: r.id, name: r.name, line: '', variant: Rec.variantOf(S.cfgFor(s)) };
  });
  return { a: { stages, classes, now: (id: string) => stages.find((s: Any) => s.id === id)?.variant || '' }, drivers, cars };
}
const view = (o: object = {}) => ({ practice: false, only: 'all', q: '', at: null, ...o });
const sec = (us: number | null) => (us === null ? null : us / 1e6);

test('a run that is corrected during the rally changes the figures at once: the book does not keep the rally of before', async () => {
  await club('now', async (api: Any) => {
    Book.forget();
    const before = await Book.load(api, api.wall),
      run = before.runs.find((r: Any) => r.carId === 'car4'),
      read: string[] = [],
      again = () => Book.load({ ...api, rallyStandingsInput: (id: string) => (read.push(id), api.rallyStandingsInput(id)) }, api.wall);
    await again();
    assert.deepEqual(read, [], 'nothing changed: nothing is worked out again');
    await api.command('rallyCorrectionAdd', { eventId: run.eventId, runId: run.runId, input: { kind: 'void', reason: 'beam miss' }, saveKey: 'void-1', wall: api.wall, by: 'Tests', role: 'director' }); // prettier-ignore
    const after = await again();
    assert.equal(after.figures('carId', 'car4').runs, before.figures('carId', 'car4').runs - 1);
    assert.deepEqual(read, [run.eventId], 'only that rally');
    Book.forget();
  });
});

test('the book reads no list of whole rallies: one record for tonight, and again only when it was saved', async () => {
  await club('now', async (api: Any) => {
    const rows = await api.rallyEvents({ context: 'event' }),
      events = await api.list('events'),
      asked: string[] = [];
    let bump = 0,
      shown = rows;
    const from = {
      ...api,
      list: (e: string) => (asked.push('list ' + e), api.list(e)),
      getRecord: async (_e: string, id: string) => (asked.push('one ' + id), events.find((e: Any) => e.id === id) || null),
      rallyEvents: async () => shown.map((r: Any) => ({ ...r, revision: r.revision + bump }))
    };
    Book.forget();
    const old = Book.make({ digests: [], records: [], bests: [], events, now: api.wall }),
      b = await Book.load(from, api.wall),
      night = 'one ' + b.tonight.eventId;
    assert.deepEqual(b.tonight.eventId, old.tonight.eventId, 'the same rally as from the whole list');
    assert.deepEqual(asked, ['list tracks', night]);
    await Book.load(from, api.wall);
    assert.deepEqual(asked, ['list tracks', night, 'list tracks'], 'kept');
    bump = 1;
    await Book.load(from, api.wall);
    assert.deepEqual(asked.slice(3), ['list tracks', night], 'saved since: read again');
    // (nothing runs and nothing is of today: no record is read, and there is no tonight)
    shown = rows.filter((r: Any) => r.state === 'final');
    assert.ok(shown.length);
    asked.length = 0;
    assert.equal((await Book.load(from, api.wall)).tonight, null);
    assert.deepEqual(asked, ['list tracks']);
    // (without the reading of one record, a phone: from the list)
    Book.forget();
    shown = rows;
    assert.equal((await Book.load({ ...from, getRecord: undefined }, api.wall)).tonight.eventId, b.tonight.eventId);
    Book.forget();
  });
});

test('the history of a car and a driver, and the list of rallies, write each total as the rulebook of that rally does', async () => {
  await club('final', async (api: Any) => {
    Book.forget();
    const plain = await Book.load(api, api.wall),
      one = plain.entries.find((e: Any) => e.pos === 1 && e.totalUs > 60e6),
      own = {
        ...api,
        rallyStandingsInput: async (id: string) => {
          const x = await api.rallyStandingsInput(id);
          return id === one.eventId ? { ...x, event: { ...x.event, overrides: { ...x.event.overrides, timing: { dp: 3, longTimes: 'seconds' } } } } : x; // prettier-ignore
        }
      };
    Book.forget();
    const b = await Book.load(own, api.wall),
      { a } = await around(api),
      total = (one.totalUs / 1e6).toFixed(3),
      mine = b.entries.filter((e: Any) => e.eventId === one.eventId);
    assert.ok(
      mine.every((e: Any) => e.timing === mine[0].timing),
      'worked out once for a rally'
    );
    for (const [key, id] of [
      ['driverId', one.driverId],
      ['carId', one.carId]
    ]) {
      assert.ok(Cards.historyTable(b, a, key, id).includes(`>${total}<`), key);
      assert.ok(!Cards.historyTable(plain, a, key, id).includes(`>${total}<`));
    }
    // (without that rule: minutes, with two decimals)
    assert.ok(Cards.historyTable(plain, a, 'driverId', one.driverId).includes(`>${require('../renderer/rally/units.js').fmtTotal(one.totalUs)}<`)); // prettier-ignore
    Book.forget();
  });
});

test("tonight's rally follows from the rallies themselves: the same after a restore, which writes them in another order and at another moment", async () => {
  const Rec = require('../renderer/rallyrecords.js'),
    row = (eventId: string, date: string, state: string, lastRunAt: number | null, more: Any = {}) => ({ eventId, name: 'Rally ' + eventId, date, state, lastRunAt, updatedAt: 0, ...more }), // prettier-ignore
    day = '2026-12-23',
    pick = (rows: Any[], open?: string, picked?: string) => {
      const ids = [rows, [...rows].reverse()].map(
        list =>
          Rec.tonight(
            list.map((r, i) => ({ ...r, updatedAt: i })),
            day,
            open,
            picked
          )?.eventId ?? null
      );
      assert.equal(ids[0], ids[1], 'whatever the order and the moment of saving');
      return ids[0];
    };
  // the two rallies of the rally night: both final, both of the same day
  const workshop = row('w', day, 'final', 5000),
    harbour = row('h', day, 'final', 9000);
  assert.equal(pick([workshop, harbour]), 'h', 'the one with the last run');
  assert.equal(
    pick([row('w', day, 'provisional', 5000), row('r', day, 'running', 9000)], 'w'),
    'w',
    'the one that is open in Hall Control'
  );
  assert.equal(pick([workshop, harbour], 'w'), 'h', 'published but still open there: as after a restart, when nothing is open');
  assert.equal(pick([workshop, harbour], undefined, 'w'), 'w', 'else the one that was picked on Home');
  assert.equal(pick([workshop, row('r', day, 'running', 100)], 'r', 'w'), 'r', 'the open one goes before it');
  assert.equal(pick([harbour, row('n', '2026-12-30', 'setup', null)], undefined, 'n'), 'h', 'a pick for another day is not tonight');
  assert.equal(pick([workshop, harbour, row('r', day, 'running', 100)]), 'r', 'one that is not finished comes first');
  assert.equal(pick([harbour, row('y', '2026-12-22', 'running', 8000)]), 'y', 'also after midnight');
  assert.equal(pick([harbour, row('o', '2026-11-02', 'provisional', 100)]), 'h', 'not one of weeks ago that was never published');
  assert.equal(pick([row('o', '2026-11-02', 'provisional', 100), row('f', '2026-11-03', 'final', 200)]), 'o');
  assert.equal(pick([row('a', day, 'setup', null), row('b', day, 'setup', null)]), 'a', 'nothing driven yet: by name');
  assert.equal(pick([row('a', day, 'setup', null, { startAt: 200 }), row('b', day, 'setup', null, { startAt: 100 })]), 'b', 'or the one that starts first'); // prettier-ignore
  assert.equal(pick([row('f', '2026-11-03', 'final', 200)]), null);
});

test('after a change of length the Record Book has no record yet, and shows the ones of before with their length', async () => {
  await club('final', async (api: Any) => {
    Book.forget();
    const b = await Book.load(api, api.wall),
      x = await around(api);
    await b.want({ stageId: 'forest-loop' }); // (the pages ask for the bests they show)
    // (what the storage says of a stage that was made longer today)
    const longer = (r: Any) => (r.stageId === 'forest-loop' ? { ...r, current: false } : r),
      records = b.records.map(longer).map((r: Any) => (r.stageId === 'forest-loop' && r.us === 42610000 ? { ...r, lapM: null } : r)),
      made = Book.make({ digests: b.digests, records, bests: [{ stageId: 'forest-loop', variant: LOOP, us: 1, now: false }], now: api.wall }), // prettier-ignore
      at = { stageId: 'forest-loop', variant: LOOP, classId: '' },
      row = Records.matrix(made, x.a, view()).rows.find((r: Any) => r.stageId === 'forest-loop'),
      html = Records.page(made, x.a, view({ at }), x.cars);
    assert.deepEqual([made.record('forest-loop', LOOP), row.all, row.before.includes('')], [null, null, true]);
    assert.match(html, /No time on this length yet/);
    assert.match(html, /The length of this stage has changed/);
    assert.match(html, /41\.52[^]*on 13\.4 m/);
    assert.match(html, /length not known/);
    assert.deepEqual(made.bests({ stageId: 'forest-loop' }), [], 'a best time of the old length is no best time of now');
    assert(!Records.page(b, x.a, view({ at }), x.cars).includes('on 13.4 m'), 'one length: nothing to say');
  });
});

test('the statistics keep the lengths of a stage apart: the length of now, how many runs are left out, and the other lengths', async () => {
  await club('final', async (api: Any) => {
    Book.forget();
    const b = await Book.load(api, api.wall),
      { a, drivers, cars } = await around(api),
      before = b.stageStats('forest-loop', LOOP);
    assert.deepEqual([b.lapNow('forest-loop'), before.left, before.unknown, b.lengths('forest-loop', LOOP)], [13.4, 0, 0, [13.4]]);
    await b.want({ stageId: 'forest-loop' });
    const plain = Cards.detail(b, a, 'tracks', 'forest-loop', []);
    assert(!/data-seg="length"|left out|length not known/.test(plain), 'one length: nothing to say');
    // (five runs were driven on a shorter stage, and nobody wrote down the length of the two of the second rally)
    const forest = b.runs.filter((r: Any) => r.stageId === 'forest-loop'),
      first = forest.filter((r: Any) => r.eventId === 'winter-3').slice(2, 7),
      two = forest.filter((r: Any) => r.eventId === 'winter-2');
    const digests = b.digests.map((d: Any) => ({ ...d, runs: d.runs.map((r: Any) => (first.includes(r) ? { ...r, lapM: 9.1 } : two.includes(r) ? { ...r, lapM: null } : r)) })), // prettier-ignore
      old = { ...b.records.find((r: Any) => r.stageId === 'forest-loop' && r.classId === ''), us: 30000000, current: false, lapM: 9.1 },
      made = Book.make({ digests, records: [...b.records, old], bests: [{ stageId: 'forest-loop', variant: LOOP, us: 30000000, now: false, lapM: 9.1, driverId: 'd', driverName: 'Old', carName: 'Car', runs: 1 }], tracks: b.tracks, now: api.wall }), // prettier-ignore
      s = made.stageStats('forest-loop', LOOP),
      kept = b.runs.filter((r: Any) => r.stageId === 'forest-loop' && !first.includes(r) && r.us !== null).map((r: Any) => r.us),
      was = made.stageStats('forest-loop', LOOP, 9.1);
    assert.deepEqual([first.length, two.length], [5, 2]);
    assert.deepEqual([s.runs, s.left, s.unknown], [before.runs - first.length, first.length, 2]);
    assert.equal(s.avgUs, Math.round(kept.reduce((n: number, us: number) => n + us, 0) / kept.length), 'only times of the length of now');
    assert.deepEqual(
      [was.runs, was.left, was.unknown],
      [first.length, before.runs - first.length, 0],
      'a run without a length is not counted twice'
    );
    assert.deepEqual(made.lengths('forest-loop', LOOP), [13.4, 9.1]);
    assert.equal(made.record('forest-loop', LOOP).us, 41520000);
    assert.equal(made.record('forest-loop', LOOP, '', 9.1).us, 30000000);
    assert.equal(made.stageStats('forest-loop').runs, b.stageStats('forest-loop').runs, 'all that was ever driven, to count');
    // (a lap of a crossover is both lanes; the rallies of the sample do not say how the lanes are used)
    assert.deepEqual(
      [b.stageStats('twin-ridge', a.now('twin-ridge')).left, b.stageStats('twin-ridge', a.now('twin-ridge')).runs > 0],
      [0, true]
    );
    // the page of the stage
    const now = Cards.detail(made, a, 'tracks', 'forest-loop', []);
    assert.match(now, new RegExp(`${first.length} older runs on another length are left out`));
    assert.match(now, /2 runs with the length not known are counted in/);
    assert.match(now, /data-seg="length" data-v="" aria-pressed="true">13\.4 m \(now\)</);
    const other = Cards.detail(made, a, 'tracks', 'forest-loop', [], LOOP, '9.1');
    assert.match(other, /data-seg="length" data-v="9\.1" aria-pressed="true">9\.1 m</);
    assert.match(other, /The stage is 13\.4 m now/);
    assert.match(other, /30\.00/);
    assert(!other.includes('41.52'), 'no record of the length of now among the times of before');
    // the lists: a row says how many runs are not in it
    const rows = Cards.statRows(made, a, 'tracks', []);
    assert.equal(rows.find((r: Any) => r.id === 'forest-loop').left, first.length);
    assert.match(Cards.overview(made, a, 'tracks', [], { by: 'runs', up: false }, ''), new RegExp(`\\+${first.length} on another length`));
    // the stages of a driver
    const who = first[0].driverId,
      mine = (x: Any) => x.perStage('driverId', who).find((r: Any) => r.stageId === 'forest-loop'),
      gone = first.filter((r: Any) => r.driverId === who).length;
    await made.want({ driverId: who });
    await b.want({ driverId: who });
    assert.deepEqual([mine(made).runs, mine(made).left], [mine(b).runs - gone, gone]);
    assert.match(Cards.detail(made, a, 'drivers', who, drivers), new RegExp(`\\+${gone} on another length`));
    assert(cars.length);
    // a deleted stage has the length of its last run
    const goneStage = Book.make({ digests, records: [], bests: [], tracks: [], now: api.wall });
    assert.equal(goneStage.lapNow('forest-loop'), 13.4);
  });
});

test('the club after the final: runs, wins, gaps and records of DATA.md, each from the engine', async () => {
  await club('final', async (api: Any) => {
    Book.forget();
    const b = await Book.load(api, api.wall);
    assert.equal(b.message, '');
    assert.equal(b.runs.length, 125);
    const car = b.figures('carId', 'car7');
    assert.deepEqual(
      [car.runs, car.stageWins, car.classWins, car.gapUs, car.held, car.heldOverall],
      [8, 3, 1, 198750, 3, 1],
      'the car of Lotte Visser'
    );
    const pieter = b.figures('driverId', 'pieter-jansen');
    assert.deepEqual([pieter.runs, pieter.events, pieter.stageWins, pieter.wins, pieter.held, pieter.heldOverall], [15, 3, 6, 1, 5, 2]);
    // several drivers together (a team): their runs, a rally once
    const lotte = b.figures('driverId', 'lotte-visser'),
      two = b.figures('driverId', ['pieter-jansen', 'lotte-visser']);
    assert.deepEqual([two.runs, two.stageWins, two.events], [pieter.runs + lotte.runs, pieter.stageWins + lotte.stageWins, 3]);
    // a stage has one winner a rally: nobody's win is counted twice, none is lost
    const wins = b.runs.filter((r: Any) => r.win).length;
    assert.equal(
      [...new Set(b.runs.map((r: Any) => r.driverId))].reduce((n: number, d) => n + b.figures('driverId', d).stageWins, 0),
      wins
    );
    // the record with its history
    assert.deepEqual(
      b.history('forest-loop', LOOP).map((r: Any) => [sec(r.us), r.days, r.byUs === null ? null : sec(r.byUs)]),
      [
        [41.52, 28, 0.46],
        [41.98, 0, 0.63],
        [42.61, 27, null]
      ]
    );
    // the times of a stage
    const s = b.stageStats('forest-loop', LOOP);
    assert.deepEqual([s.runs, s.timed, s.events, sec(s.bestUs)], [25, 25, 3, 41.52]);
    const steps = Cards.steps(s.times);
    assert.equal(
      steps.reduce((n: number, x: Any) => n + x.n, 0),
      25,
      'every time is in one bar'
    );
    // the championship
    const c = b.championship((await api.list('championships'))[0], await api.list('rulebooks'));
    assert.deepEqual(c.tables.drivers.rows.slice(0, 4).map((r: Any) => r.total), [70, 67, 51, 43]); // prettier-ignore
  });
});

test('during the rally: runs count at once, wins and gaps wait for the final result; tonight against the record', async () => {
  await club('now', async (api: Any) => {
    Book.forget();
    const b = await Book.load(api, api.wall);
    assert.equal(b.runs.length, 89);
    assert.equal(b.figures('driverId', 'pieter-jansen').stageWins, 4, 'of the two rallies before');
    assert(b.runs.filter((r: Any) => !r.final).every((r: Any) => !r.win && !r.classWin));
    assert.equal(b.tonight.stages.length, 5);
    await b.want({ stageId: 'forest-loop', practice: false });
    const { a, cars } = await around(api),
      html = Records.page(b, a, view({ at: { stageId: 'forest-loop', variant: LOOP, classId: a.classes.find((c: Any) => c.name === 'Classic').id } }), cars); // prettier-ignore
    assert.match(html, /Tonight's best in Classic: <b>42\.95<\/b> Jeroen Bakker, \+0\.34 to the record\./);
  });
});

test('practice and simulated runs are never records or figures of the club', async () => {
  await club('final', async (api: Any) => {
    Book.forget();
    const before = await Book.load(api, api.wall),
      rows = await api.rallyEvents({ context: 'event' });
    const input = await api.rallyStandingsInput(rows.find((r: Any) => r.state === 'final').eventId);
    // (a rally whose runs came from the virtual hall)
    const sim = Book.digest(rows[0], { ...input, runs: input.runs.map((r: Any) => ({ ...r, sim: true })) });
    assert.equal(sim.runs.length, 0, 'simulated runs are left out');
    assert.equal(sim.entries.length, 0);
    assert(Book.digest(rows[0], input).runs.length > 0);
    // (a simulated rally in the list of the storage)
    Book.forget();
    const asked: string[] = [],
      b = await Book.load(
        {
          ...api,
          rallyEvents: async () => rows.map((r: Any, i: number) => ({ ...r, simulated: i === 0 })),
          rallyStandingsInput: (id: string) => (asked.push(id), api.rallyStandingsInput(id))
        },
        api.wall
      );
    assert(!asked.includes(rows[0].eventId) && b.digests.length === before.digests.length - 1);
    // (planned as a real rally: it can still be found, apart from the others)
    const { a } = await around(api),
      page = Records.archive(b, a, '');
    assert.deepEqual(b.unreal.map((r: Any) => r.eventId), [rows[0].eventId]); // prettier-ignore
    assert.match(page, new RegExp(`With imaginary cars.*data-event="${rows[0].eventId}".*Does not count`));
    assert.doesNotMatch(Records.archive(before, a, ''), /imaginary/);
    // practice: a page of its own, not among the bests
    const p = Book.make({ digests: [], records: [], bests: [], practice: [{ stageId: 's', variant: LOOP, driverId: 'd', carId: 'c', driverName: 'Anna', carName: 'Escort', us: 40e6, wall: 1 }] }); // prettier-ignore
    assert.equal(p.bests({ stageId: 's' }).length, 0);
    assert.equal(p.bests({ stageId: 's', practice: true }).length, 1);
    Book.forget();
  });
});

test('progress on the card of a driver: the stage with the most runs first, the newest month on top, only the length of now', () => {
  const P = require('../renderer/library/libraryprogress.js'),
    row = (more: Any) => ({ context: 'event', stageId: 's', stageName: 'Old <name>', variant: 'v', lapM: 13, now: true, month: '2026-11', bestUs: 42e6, avgUs: 43e6, runs: 2, carId: 'c1', carName: 'Fast <car>', classId: 'm', className: 'Modern', ...more }), // prettier-ignore
    rows = [row({}), row({ month: '2026-12', bestUs: 41.86e6, avgUs: 42.5e6 }), row({ month: '2026-12', context: 'practice', bestUs: 41.5e6, runs: 9 }), row({ month: '2026-10', now: false, bestUs: 1e6 }), row({ stageId: 't', runs: 1 })], // prettier-ignore
    [s, t] = P.stages(rows);
  assert.deepEqual([s.id, s.runs, s.months.map((m: Any) => m.month), t.id], ['s', 13, ['2026-12', '2026-11'], 't']);
  assert.equal(P.change(s), 500000);
  assert.deepEqual([P.said(P.change(s)), P.said(-20000), P.said(P.change(t))], ['0.50 s faster than the month before', '0.02 s slower than the month before', 'one month so far']); // prettier-ignore
  const html = P.html(rows, { name: (_id: string, was: string) => was, now: () => 'v' });
  assert.ok(html.includes('Old &lt;name&gt;') && !html.includes('<name>'));
  assert.match(html, /<td>Dec 2026<\/td><td class="lib-n">41\.86<\/td><td class="lib-n">42\.50<\/td><td class="lib-n">2<\/td><td class="lib-n">41\.50<\/td>/); // prettier-ignore
  assert.ok(!html.includes('<select') && !html.includes('mixed'), 'one car: nothing to choose');
  assert.equal(P.html([], { name: String, now: String }), '');
  // a slower car in the last month: with all cars nothing is said about faster or slower
  const two = [row({ bestUs: 42e6, avgUs: 43e6, runs: 2 }), row({ month: '2026-12', bestUs: 41e6, avgUs: 41e6, runs: 1 }), row({ month: '2026-12', carId: 'c2', carName: 'Slow', classId: 'c', className: 'Classic', bestUs: 45e6, avgUs: 47e6, runs: 2 })], // prettier-ignore
    o = { name: (_id: string, was: string) => was, now: () => 'v' },
    all = P.html(two, o);
  assert.deepEqual(P.stages(two)[0].months[0].event, { runs: 3, bestUs: 41e6, avgUs: 45e6 }, 'the average counts every run once');
  assert.match(all, /several cars<\/span>/);
  assert.ok(!/faster than|slower than/.test(all) && all.includes('All cars are mixed'));
  assert.match(all, /<option value="">All cars<.*<option value="car:c1">Fast &lt;car&gt;<.*<option value="class:c">Classic</);
  assert.match(P.body(two, 'car:c1', o), /1\.00 s faster than the month before/);
  assert.ok(!P.body(two, 'car:c1', o).includes('mixed'));
  assert.match(P.body(two, 'class:c', o), /one month so far/);
});

test('the practice page of the Record Book reads only the fastest of each stage and class, and shows what all of them would', async () => {
  await club('final', async (api: Any) => {
    // (the runs of the last rally, driven again at home)
    const x = await api.rallyStandingsInput('winter-3'),
      event = { ...structuredClone(x.event), id: 'home-1', state: 'running', championship: null };
    await api.command('rallyEventSave', { context: 'practice', event, saveKey: 'home-1' });
    for (const run of x.runs) await api.command('rallyRunSave', { eventId: 'home-1', run, saveKey: 'home-1|' + run.runId });
    Book.forget();
    const asked: Any[] = [],
      b = await Book.load({ ...api, rallyBests: (o: Any) => (asked.push(o), api.rallyBests(o)) }, api.wall),
      all = await api.rallyBests({ context: 'practice' }),
      { a, cars } = await around(api);
    await b.want({ practice: true, top: true });
    assert.deepEqual(asked, [{ context: 'practice', kept: true, top: true }]);
    assert.throws(() => b.bests({ practice: true }), /not read yet/, 'the fastest are not taken for all of them');
    const read = b.bests({ practice: true, top: true });
    assert.ok(read.length && read.length < all.length / 2, `${read.length} of ${all.length}`);
    const whole = Book.make({ digests: b.digests, records: b.records, bests: [], practice: all, tracks: a.stages, now: api.wall });
    const rows = (y: Any) =>
      Records.matrix(y, a, view({ practice: true }), cars).rows.sort((x: Any, z: Any) => (x.stageId < z.stageId ? -1 : 1));
    assert.equal(rows(b).length, 5);
    assert.deepEqual(rows(b), rows(whole));
    Book.forget();
  });
});

test('the Record Book: a row per stage, a cell per class; every time names its run; search and tonight', async () => {
  await club('final', async (api: Any) => {
    Book.forget();
    const b = await Book.load(api, api.wall),
      { a, cars } = await around(api),
      m = Records.matrix(b, a, view(), cars);
    assert.deepEqual(
      m.rows.map((r: Any) => [r.name, ...r.cells.map((c: Any) => sec(c.us)), sec(r.all.us)]),
      [
        ['Forest Loop', 42.61, 41.98, 41.52, 41.52],
        ['Quarry Climb', 25.88, 25.61, 25.7, 25.61],
        ['Twin Ridge', 52.2, 51.4, 51.62, 51.4],
        ['Snow Pass', 47.92, 47.05, 47.31, 47.05],
        ['Harbour Sprint', 19.99, 19.97, 19.84, 19.84]
      ]
    );
    assert(
      b.current.every((r: Any) => r.runId && r.eventId),
      'a record names its run'
    );
    assert.equal(Records.matrix(b, a, view({ q: 'sanne' }), cars).rows.length, 1);
    // the file for a spreadsheet: every record with the ones before it
    const rows = Records.csvRows(b, a, view(), cars);
    assert.deepEqual(
      rows.filter((r: Any) => r[0] === 'Forest Loop' && r[2] === 'Overall').map((r: Any) => [sec(r[3].us), r[4], r[8], r[9]]),
      [
        [41.52, 'Pieter Jansen', 'now', 28],
        [41.98, 'Lotte Visser', 'before', 0],
        [42.61, 'Jeroen Bakker', 'before', 27]
      ]
    );
    // names that are a formula or HTML
    const bad = { ...b, history: (...x: [string, string, string]) => b.history(...x).map((r: Any) => ({ ...r, driverName: '=HYPERLINK("x")', carName: '<img src=x>' })) }; // prettier-ignore
    const text = Records.csv(Records.csvRows(bad, a, view(), cars), 'comma');
    assert(!/(^|,)"?=/m.test(text) && text.includes("'=HYPERLINK"), 'a formula is text');
    assert.match(Records.csv(rows, 'semicolon'), /;41,520;/, 'a comma in the number where the list goes by semicolons');
    const evil = { ...b, record: (...x: [string, string, string]) => ({ ...b.record(...x), driverName: '<script>x</script>', carName: '"><img src=x>' }) }; // prettier-ignore
    for (const html of [Records.paper(evil, a, view(), cars), Records.page(evil, a, view(), cars)])
      assert(!/<script>x|<img src=x/.test(html) && html.includes('&lt;script&gt;'), 'escaped on the page and on paper');
    assert.match(Records.paper(b, a, view(), cars), /41\.52.*Pieter Jansen/s);
  });
});

test('statistics: sorted by any column, nobody without a run on top', async () => {
  await club('final', async (api: Any) => {
    Book.forget();
    const b = await Book.load(api, api.wall),
      { a, drivers, cars } = await around(api),
      rows = Cards.statRows(b, a, 'drivers', drivers);
    const top = Cards.sorted(rows, { by: 'stageWins', up: false })[0];
    assert.equal(top.name, 'Pieter Jansen');
    const html = Cards.overview(b, a, 'cars', cars, { by: 'stageWins', up: false }, 'lancia');
    assert.match(html, /Lancia 037/);
    assert.doesNotMatch(html, /Subaru/);
    await b.want({ stageId: 'forest-loop' });
    assert.match(Cards.detail(b, a, 'tracks', 'forest-loop', []), /How the times are spread/i);
  });
});

test('a class: its rules in words, what stops it from being saved, and the engine checks the same rules', () => {
  assert.equal(Classes.years({ yearTo: 1979 }), 'before 1980');
  assert.equal(Classes.years({ yearFrom: 1980, yearTo: 1999 }), '1980–1999');
  assert.equal(Classes.years({ yearFrom: 2000 }), '2000 and later');
  assert.equal(Classes.years({}), 'any year');
  assert.deepEqual([Classes.letters('Classic'), Classes.letters('80s & 90s'), Classes.letters('Modern')], ['C', '80', 'M']);
  const others = [{ name: 'Classic' }];
  assert.match(Classes.problem({ name: ' classic ' }, others), /already/);
  assert.match(Classes.problem({ name: '' }, others), /name/);
  assert.match(Classes.problem({ name: 'X', yearFrom: 2000, yearTo: 1990 }, others), /after/);
  assert.match(Classes.problem({ name: 'X' }, others, 'before'), /year/);
  assert.equal(Classes.problem({ name: 'X', yearTo: 1979 }, others), '');
  // the three rules the class page adds
  const cls = Rec.classOf({ id: 'k', name: 'K', yearTo: 1979, magnets: 'no', motorType: 'inline', rtrAllowed: 'no' }),
    check = (car: object) => {
      const r = Ev.eligible(Rec.carOf({ id: 'c', firstRallied: 1970, ...car }), cls);
      return [r.failed.map((f: { field: string }) => f.field), r.unknown];
    };
  assert.deepEqual(check({ noMagnet: 'yes', motorInline: 'yes' }), [[], []]);
  assert.deepEqual(check({ motorInline: 'yes' }), [[], ['noMagnet']], 'not filled in on the car: asked for, not refused');
  assert.deepEqual(check({ noMagnet: 'no', motorInline: 'yes' }), [['noMagnet'], []], 'has a magnet: refused');
  assert.match(Cards.classCheck({ id: 'c', noMagnet: 'no' }, { id: 'k', name: 'K', magnets: 'no' }), /lib-chk bad.*Has a magnet/s);
  assert.deepEqual(check({ noMagnet: 'yes', motorInline: 'yes', rtr: 'yes' }), [['rtr'], []], 'ready to run is refused');
  assert.deepEqual(check({ noMagnet: 'yes', motorInline: 'yes', firstRallied: 1985 })[0].length, 1);
  const back = Rec.classRecord(cls);
  assert.deepEqual([back.magnets, back.motorType, back.rtrAllowed, Number(back.yearTo)], ['no', 'inline', 'no', 1979], 'there and back');
});

test('the motor of a class: three choices; the card of a car says what its motor is, and asks when it is not filled in', () => {
  const [classic, , modern] = Rec.defaultClasses();
  const row = (c: Any) => Classes.rows(c, 0).find((r: string[]) => r[0] === 'Motor')[1];
  assert.deepEqual([row(classic), row(modern), row({})], ['inline', 'inline or angled', 'any']);
  const card = (o: object, cls: Any) => Cards.classCheck({ id: 'c', firstRallied: 2005, rearAxleMm: 61, noMagnet: 'yes', ...o }, cls);
  assert.match(card({ motorInline: 'angled' }, modern), /lib-chk ok.{0,900}Angled motor/s);
  assert.match(card({ motorInline: 'sidewinder' }, modern), /lib-chk bad.*Sidewinder motor/s);
  assert.match(card({}, modern), /lib-chk unknown.*Motor: not filled in/s);
  assert.doesNotMatch(card({}, modern), /lib-chk bad/);
});

test('a stage in plain words, its length, and what is not mapped', () => {
  const words = (r: object) => Stages.plainWords(Stages.hardware({ id: 'new', name: 'S', ...r })).replace(/<[^>]+>/g, '');
  assert.match(words({ type: 'lapLoop', laps: 3, surface: 'gravel', length: 12.4 }), /^A lap loop on gravel, 12\.4 m a lap\. A run is 3 laps\. Cars start standing/); // prettier-ignore
  assert.match(
    words({ type: 'pointToPoint', splits: 2, surface: 'tarmac' }),
    /from the start beam to the finish beam with 2 split beams\./
  );
  assert.match(words({ type: 'crossover', laps: 1 }), /comes back to the line\. /);
  assert.match(words({ type: 'crossover', laps: 2 }), /comes back to the line, 2 times\. /);
  assert.equal(Stages.lengthText({ type: 'crossover', lengthM: 14 }), '2 × 14 m');
  assert.equal(Stages.missing(Stages.hardware({ id: 'new', name: 'S', type: 'lapLoop' })), 'Not timed yet');
  // (a board that is not plugged in: what was chosen stays chosen; plugged in without that input, it is not mapped)
  const v = { device: { connected: false }, issues: [{ level: 'bad', code: 'unknownInput', role: 'finish' }] };
  assert.equal(Stages.missing(v), '');
  assert.equal(Stages.missing({ ...v, device: { connected: true } }), 'Not mapped');
});

test('names are escaped in the badges and notes', () => {
  assert(!Look.badge({ name: '<b>x', color: '"><i>' }).includes('<b>x'));
  assert(!/"><i>/.test(Look.badge({ name: 'x', color: '"><i>' })), 'a colour that is not one');
});
