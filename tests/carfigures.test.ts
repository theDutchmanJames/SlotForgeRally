// The statistics of a car in its form and on its card with every field (renderer/database/carstats.ts): from the rally runs, by the same book as the
// Database pages. On the sample club of DATA.md in a real database, and on a database of an older build with lap races in it.
const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  vm = require('node:vm'),
  { club } = require('./libraryscene.ts'),
  O = require('./fixtures/olddb/olddb.ts');
const Book = require('../renderer/library/librarybook.js'),
  Cards = require('../renderer/library/librarycards.js'),
  LapFacts = require('../renderer/lapfacts.js'),
  CarStats = require('../renderer/carstats.js');
type Any = any; // records, and what the form shows
(globalThis as Any).state = { settings: {} }; // (the lengths are in metres, as set in the app)
type Ctx = import('node:test').TestContext;

/** the functions of the form, with this storage as window.api: what it shows of a car */
function form(api: Any) {
  const c = vm.createContext({
    api, CarStats, LapFacts, LibraryCards: Cards, LibraryBook: { ...Book, load: () => Book.load(api, api.wall) },
    dUnit: () => 'm', esc: (t: unknown) => String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;'), plainDate: (t: string) => t.slice(0, 10)
  }); // prettier-ignore
  vm.runInContext(require('./source.cjs').code('renderer/database/carstats.js') + ';this.f={loadCarStats,carStatTexts,carTracksHtml,noCarStats,CAR_STATS}', c); // prettier-ignore
  const read = async (id: string) => {
    const d = await c.f.loadCarStats({ id });
    return { d, texts: { ...c.f.carStatTexts(d) }, html: c.f.carTracksHtml(d) as string };
  };
  return { read, f: c.f, rally: async (id: string) => rally((await read(id)).texts) };
}
const rally = (t: Any) => [t._rallies, t._runs, t._wins, t._classWins, t._stageWins, t._deslots].join(' ');
const WHO = { by: 'Tests', role: 'director' };
const withStats = (api: Any) => ({ ...api, carStatistics: (id: string) => api.rt.client.carStatistics(id) });

test('a car has its rallies, runs, wins, class wins and stage wins, and its best time per stage with the length', async () => {
  await club('final', async (raw: Any) => {
    Book.forget();
    const api = withStats(raw),
      page = form(api),
      b = await Book.load(api, api.wall);
    // (DATA: car 3 won the last rally; car 1 its class)
    assert.equal(await page.rally('car3'), '3 10 1 1 6 0');
    assert.equal(await page.rally('car1'), '3 9 0 1 2 0');
    const { texts, html } = await page.read('car1');
    assert.match(html, /<td>Forest Loop<small[^>]*> [^<]*3 laps[^<]*on 13\.4 m<\/small><\/td><td>2<\/td><td>42\.61<\/td><td>42\.78<\/td>/);
    assert.match(html, /Quarry Climb.*on 9\.8 m.*25\.88/);
    assert.doesNotMatch(html, /not final yet/);
    assert.match(texts._mileage, / (m|km)$/);
    assert.equal(page.f.CAR_STATS.map((f: Any) => f.key).join(), Object.keys(texts).join(), 'every row has a figure');
    // one source: the form says what the record card and Statistics of the library say, for every car
    for (const c of await api.list('slotcars')) {
      const f = b.figures('carId', c.id);
      assert.equal(await page.rally(c.id), [f.events, f.runs, f.wins, f.classWins, f.stageWins, f.deslots].join(' '), c.id);
    }
    // a car that is not saved yet
    assert.equal(rally(page.f.carStatTexts(page.f.noCarStats())), '0 0 0 0 0 0');
    assert.match(page.f.carTracksHtml(page.f.noCarStats()), /No stage run in a rally yet/);
  });
});

test('a rally that is not final: its runs count, its wins wait, and the page says so', async () => {
  await club('now', async (raw: Any) => {
    Book.forget();
    const page = form(withStats(raw));
    assert.equal(await page.rally('car3'), '3 8 0 0 4 0');
    assert.match((await page.read('car3')).html, /1 rally is not final yet: wins count when the result is final/);
    assert.match((await page.read('car3')).html, /Practice counts only for the mileage/);
  });
});

test('a corrected run, a rally that is deleted, a car with another class and name: the figures follow', async () => {
  await club('now', async (raw: Any) => {
    Book.forget();
    const api = withStats(raw),
      page = form(api),
      runs = async (id: string) => (await page.read(id)).texts._runs;
    assert.equal(await runs('car4'), '4');
    const b = await Book.load(api, api.wall),
      run = b.runs.find((r: Any) => r.carId === 'car4');
    const input = await api.rallyStandingsInput(run.eventId),
      stored = input.runs.find((r: Any) => r.runId === run.runId);
    assert.ok(stored);
    await api.command('rallyCorrectionAdd', { eventId: run.eventId, runId: run.runId, input: { kind: 'void', reason: 'beam miss' }, saveKey: 'void-1', wall: api.wall, ...WHO }); // prettier-ignore
    assert.equal(await runs('car4'), '3', 'a voided run does not count');
    // another class and another name today: what it won in the class of then stays
    const before = await page.rally('car1'),
      car = (await api.list('slotcars')).find((c: Any) => c.id === 'car1');
    await api.rt.records.update('slotcars', 'car1', { raceClass: 'modern', model: 'Another name' });
    assert.notEqual(car.raceClass, 'modern');
    assert.equal(await page.rally('car1'), before);
    // a rally that is deleted takes its figures along, the mileage too
    const old = await page.read('car1');
    await api.command('rallyEventRemove', { eventId: 'winter-2', saveKey: 'remove-1' });
    const now = await page.read('car1');
    assert.equal(old.texts._rallies, '3');
    assert.equal(now.texts._rallies, '2');
    assert.ok(Number(now.texts._runs) < Number(old.texts._runs));
    assert.ok(now.d.driven.mileage.distance < old.d.driven.mileage.distance);
    assert.equal(Number(now.d.driven.sessions), Number(old.d.driven.sessions) - 1);
  });
});

test('deslots are the notes of the marshal; practice and imaginary cars count for no figure', async () => {
  await club('final', async (raw: Any) => {
    Book.forget();
    const rows = await raw.rallyEvents({ context: 'event' });
    // (two notes on one run of car 1, and another kind of note that is no deslot)
    const noted = async (id: string) => {
      const x = await raw.rallyStandingsInput(id),
        e = x.event.entries.find((y: Any) => y.carId === 'car1').entryId,
        run = x.runs.find((r: Any) => r.entryId === e);
      if (id === rows[0].eventId) run.attempts.at(-1).notes = ['deslot', 'deslot', 'barrier'].map(kind => ({ kind, wall: 1 }));
      return x;
    };
    assert.equal(await form(withStats({ ...raw, rallyStandingsInput: noted })).rally('car1'), '3 9 0 1 2 2');
    // (the last rally had an imaginary car in it: the whole rally counts for nothing)
    Book.forget();
    const asked: Any[] = [],
      api = withStats({ ...raw, rallyEvents: async () => rows.map((r: Any, i: number) => ({ ...r, simulated: !i })), rallyBests: (o: Any) => (asked.push(o), raw.rallyBests(o)) }); // prettier-ignore
    assert.match(await form(api).rally('car1'), /^2 /);
    assert.deepEqual(asked, [{ context: 'event', carId: 'car1' }], 'the times of this car in rallies, and nothing else');
    Book.forget();
  });
});

test('no page reads the bests of the whole club; what was not asked for is an error, not an empty table', async () => {
  await club('final', async (raw: Any) => {
    Book.forget();
    const asked: Any[] = [],
      b = await Book.load({ ...raw, rallyBests: (o: Any) => (asked.push(o), raw.rallyBests(o)) }, raw.wall),
      all = await raw.rallyBests({ context: 'event' });
    assert.deepEqual(asked, []);
    assert.throws(() => b.bests({ carId: 'car1' }), /not read yet/);
    await b.want({ carId: 'car1' });
    await b.want({ carId: 'car1' });
    await b.want({ carId: 'car1', stageId: 'forest-loop' });
    assert.deepEqual(asked, [{ context: 'event', carId: 'car1' }], 'once');
    const key = (l: Any[]) => l.map(x => [x.stageId, x.driverId, x.us].join()).sort();
    assert.deepEqual(key(b.bests({ carId: 'car1' })), key(all.filter((x: Any) => x.carId === 'car1' && x.now)));
    assert.throws(() => b.bests({ stageId: 'forest-loop' }), /not read yet/);
    // the storage fails: the page says why, and shows no figures as if they were all of them
    const bad = await Book.load({ ...raw, rallyBests: async () => { throw Error('disk'); } }, raw.wall); // prettier-ignore
    await bad.want({ carId: 'car1' });
    assert.equal(bad.message, 'disk');
    Book.forget();
  });
});

test('a profile of an older build with lap races: rally figures from the rallies, the mileage from both', async (t: Ctx) => {
  const answers = O.read('answers');
  await O.use(O.unpack(t, 'profile'), async (app: Any) => {
    Book.forget();
    const read = (kind: string, ...a: Any[]) => app.rally.read(kind, ...a).then(structuredClone),
      cars = await app.records.list('slotcars');
    const page = form({
      wall: Date.now(),
      list: (e: string) => app.records.list(e),
      carStatistics: (id: string) => app.client.carStatistics(id),
      rallyEvents: (o: Any) => read('events', o),
      rallyStandingsInput: (id: string) => read('standingsInput', id),
      rallyRecords: (o: Any) => read('records', o),
      rallyBests: (o: Any) => read('bests', o)
    });
    // counted in the file of that build: the rallies where the car has an accepted run and was not excluded (EXC, as the library has it)
    const file = O.read('backup').rally.events.filter((e: Any) => e.context !== 'practice' && !e.event.simulated);
    let lapWins = 0,
      wins = 0;
    for (const c of cars) {
      const { texts, d } = await page.read(c.id),
        old = answers.cars[c.id];
      const drove = file.filter((e: Any) =>
        e.runs.some(
          (r: Any) =>
            r.run.accepted &&
            !r.run.corrections.some((x: Any) => x.value === 'EXC') &&
            e.event.entries.find((x: Any) => x.entryId === r.run.entryId)?.carId === c.id
        )
      );
      assert.equal(Number(texts._rallies), drove.length, c.id);
      assert.deepEqual([d.driven.mileage, d.driven.lastDriven, d.driven.sessions], [old.mileage, old.lastDriven, old.sessions], 'the laps of the lap races are still in what it drove'); // prettier-ignore
      lapWins += old.wins;
      wins += Number(texts._wins);
    }
    // (nobody finished every stage of the two final rallies in that file: no rally win; the two wins in lap races are not shown as one)
    assert.deepEqual([lapWins, wins], [2, 0]);
    Book.forget();
  });
});

test('the runs of a car are found by an index that begins with the car, also in an older database', async (t: Ctx) => {
  const profile = O.unpack(t, 'profile');
  await O.use(profile, async () => {});
  assert.ok(O.table(O.fileOf(profile), 'sqlite_master', 'name,type').some((r: Any) => r.type === 'index' && r.name === 'rally_run_car')); // prettier-ignore
});
export type {};
