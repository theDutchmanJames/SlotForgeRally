'use strict';
// One track as two stages of a rally (ss10): the hall, the points and the Record Book together. A car finishes on the one, the next car runs the other,
// and then the other way round; every pass of the track reaches both stages, as it does in the hall (one beam, two desks).
const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');
const Activation = require('../main/storage-activation'),
  { WorkingStore } = require('../main/sqlite-working'),
  Rally = require('../main/sqlite-rally'),
  H = require('../renderer/rally/hall.js'),
  St = require('../renderer/rally/standings.js'),
  Champ = require('../renderer/rally/championship.js'),
  Rules = require('../renderer/rally/rulebook.js'),
  Store = require('../renderer/hall/hallstore.js'),
  W = require('./fixtures/rally/winter-event.ts');
type Any = any; // the engine's records and the stored rows, as the test reads them
const SEC = 1e6,
  BUSY = (stage: number) => `Stage ${stage} is the same track, and a car is on it: wait until it is done.`;

test('the hand-over from a run on one stage to its twin on the same track: times, points and records stay apart', async (t: import('node:test').TestContext) => {
  const loop = W.STAGES[0],
    start = W.at('19:00');
  // Forest Loop twice: three laps as stage 1, two laps as stage 2, which is the power stage; Jeroen Bakker (e1) and Lotte Visser (e7) drive
  const event = {
    ...W.event('now'),
    id: 'twins',
    state: 'checkin',
    slot: 0,
    groups: [],
    rotation: null,
    runOrders: {},
    championship: null,
    overrides: { groups: { mode: 'none' }, powerStage: { on: true, points: [3, 2, 1] }, champ: { minStages: 1 } },
    entries: W.event('now').entries.filter((e: Any) => ['e1', 'e7'].includes(e.entryId)),
    stages: [
      { ...loop, stage: 1, lightsBy: 'board' },
      { ...loop, stage: 2, laps: 2, use: { laps: 2 }, lightsBy: 'board' }
    ],
    powerStage: 2
  };
  const hall = H.create({ event, rulebook: null, nowUs: 0, wall: start });
  let now = 0;
  const cmd = (stage: number, name: string, args: object = {}) =>
      hall.command(stage, name, args, { nowUs: now, wall: start + now / 1000, by: 'Director' }),
    ok = (stage: number, name: string, args: object = {}) =>
      assert.equal(cmd(stage, name, args).error, undefined, `stage ${stage} ${name}`),
    state = (stage: number) => hall.desk(stage).data.state,
    // a car over the line: both stages hear it
    pass = (tUs: number) => {
      now = Math.max(now, tUs);
      for (const stage of [1, 2]) assert.equal(hall.crossing({ stage, role: 'lap', tUs, source: 'board:A' }).error, undefined);
    },
    call = (stage: number, entryId: string) => ok(stage, 'call', { entryId, override: true, reason: 'test' });
  // a car runs laps of so many seconds; the next one waits at its own stage already, and has to wait until this one is done
  const drive = (stage: number, entryId: string, laps: number[], next: string | null, accept = true) => {
    const twin = 3 - stage;
    if (state(stage) === 'Idle') call(stage, entryId);
    if (next) call(twin, next);
    ok(stage, 'arm');
    ok(stage, 'start');
    now += 5 * SEC;
    for (const s of [1, 2]) hall.status({ stage: s, kind: 'green', tUs: now, source: 'board:A' });
    const heard = () => JSON.stringify(hall.desk(twin).data),
      was = heard();
    let at = now + 0.2 * SEC;
    pass(at);
    for (const sec of laps) {
      assert.equal(heard(), was, 'the other stage hears nothing of the car that runs');
      if (next) assert.equal(cmd(twin, 'arm').error, BUSY(stage));
      pass((at += sec * SEC));
    }
    assert.equal(state(stage), 'Finished');
    // it rolls on over the line once more, before anybody pressed a key
    pass(at + 9 * SEC);
    if (accept) ok(stage, 'accept');
    now += 5 * SEC;
  };
  // the first run is looked at only after the car on the twin is done as well: that one's laps are not laps of this one
  drive(1, 'e1', [14, 14, 14], 'e7', false);
  drive(2, 'e7', [13, 13], null);
  ok(1, 'accept');
  drive(1, 'e7', [15, 15, 15], 'e1');
  drive(2, 'e1', [13.5, 13.5], null);

  // the times: four runs, each on its own stage with its own laps
  const cfg = Rules.resolve(null, event.overrides).cfg,
    stage = (n: number) => St.stageResults(hall.event(), hall.results(), cfg, n).map((r: Any) => [r.pos, r.entryId, r.us]);
  assert.deepEqual(stage(1), [[1, 'e1', 42200000], [2, 'e7', 45200000]]); // prettier-ignore
  assert.deepEqual(stage(2), [[1, 'e7', 26200000], [2, 'e1', 27200000]]); // prettier-ignore

  // the points: Jeroen wins the rally by both stages together; the power stage is the twin of two laps alone, and there Lotte is the faster one
  const round = Champ.round(hall.event(), hall.results(), cfg);
  assert.deepEqual(round.scores.map((x: Any) => [x.entryId, x.place, x.pts, x.ps]), [['e1', 1, 25, 2], ['e7', 2, 20, 3]]); // prettier-ignore

  // the Record Book: a record of three laps and one of two, and each desk reads its own
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-twin-'));
  Activation.requestNew(dir);
  const store = new WorkingStore(path.join((await Activation.startup(dir)).directory, 'working')),
    send = (type: string, key: string, body: object) =>
      store.command({ id: Rally.commandId(type, key), type, save: JSON.parse(JSON.stringify({ saveKey: key, ...body })) } as Any);
  t.after(() => {
    store.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  send('rallyEventSave', 'event', { event: hall.event() });
  hall.runs().forEach((run: Any, i: number) => send('rallyRunSave', 'run' + i, { eventId: 'twins', run }));
  const rows = store.rallyRead('records', [{ stageId: loop.id, classId: '' }]) as Any[];
  assert.deepEqual(rows.map(r => [r.variant, r.entryId, r.us]), [['lapLoop/2/standing', 'e7', 26200000], ['lapLoop/3/standing', 'e1', 42200000]]); // prettier-ignore
  const desks = Store.recordsOf(hall.event(), rows);
  assert.deepEqual([desks[1], desks[2]].map((l: Any) => l.map((x: Any) => [x.us, x.no])), [[[42200000, 1]], [[26200000, 7]]]); // prettier-ignore
});
export type {};
