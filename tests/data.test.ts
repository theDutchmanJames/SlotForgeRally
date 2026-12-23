'use strict';
// Phase 3 (data, 2.3.0): automatic backups and driver progress.
process.env.TZ = 'Europe/Amsterdam';
const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');
const AB = require('../auto-backup.js'),
  BK = require('../backup.js'),
  DP = require('../driver-progress.js');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'sf-autobackup-'));

// ---- automatic backups ----
test('automatic backups are on by standard, every day, keeping 7, in the standard folder', () => {
  assert.deepEqual(AB.config({}, 'D:\\Backups'), { on: true, every: 'day', keep: 7, folder: 'D:\\Backups' });
  assert.deepEqual(
    AB.config({ autoBackup: { on: false, every: 'week', keep: 3, folder: 'relative' } }, 'D:\\B'),
    {
      on: false,
      every: 'week',
      keep: 3,
      folder: 'D:\\B'
    },
    'a folder that is not a whole path is not used'
  );
  assert.equal(AB.config({ autoBackup: { keep: 500 } }, 'x').keep, 7);
});

test('a backup is due a day (or a week) after the last one, with an hour of slack', () => {
  const day = 24 * 3600e3,
    at = Date.parse('2026-11-10T20:05:00Z'),
    cfg = AB.config({}, 'x');
  assert.equal(AB.due(cfg, '', at), true, 'never made one');
  assert.equal(AB.due(cfg, new Date(at).toISOString(), at + day - 2 * 3600e3), false);
  assert.equal(AB.due(cfg, new Date(at).toISOString(), at + day - 1800e3), true, 'club night half an hour earlier than yesterday');
  assert.equal(AB.due({ ...cfg, every: 'week' }, new Date(at).toISOString(), at + 3 * day), false);
  assert.equal(AB.due({ ...cfg, on: false }, '', at), false);
});

test('only the automatic backups are ever removed, the oldest first', () => {
  const dir = tmp();
  const names = ['2026-11-01-200000', '2026-11-02-200000', '2026-11-03-200000'].map(d => 'SlotForge-Rally-auto-' + d + '.json');
  const by = (installation: string) => JSON.stringify(BK.make({}, { installation })),
    ME = '11111111-2222-4333-8444-555555555555';
  names.forEach(n => fs.writeFileSync(path.join(dir, n), by(ME)));
  ['my-own-backup.json', 'SlotForge-Rally-auto-notes.txt', 'SlotForge-Rally-auto-2026-11-01.json'].forEach(n =>
    fs.writeFileSync(path.join(dir, n), 'x')
  );
  assert.deepEqual(AB.prune(dir, 2, ''), [], 'without an id nothing is removed');
  assert.deepEqual(AB.prune(dir, 2, ME), [names[0]]);
  assert.deepEqual(fs.readdirSync(dir).sort(), [
    'SlotForge-Rally-auto-2026-11-01.json',
    'SlotForge-Rally-auto-2026-11-02-200000.json',
    'SlotForge-Rally-auto-2026-11-03-200000.json',
    'SlotForge-Rally-auto-notes.txt',
    'my-own-backup.json'
  ]);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a run makes the backup, keeps the newest, says what happened; a failure leaves no half backup; a race waits', async () => {
  const dir = tmp(),
    stateFile = path.join(dir, 'state', 'auto-backup.json');
  let t = Date.parse('2026-11-10T19:00:00Z'),
    fail = false,
    busy = '';
  const changes = [];
  const ab = AB.createAutoBackup({
    settings: () => ({ autoBackup: { keep: 2, folder: path.join(dir, 'out') } }),
    defaultFolder: path.join(dir, 'unused'),
    stateFile,
    busy: () => busy,
    now: () => t,
    make: async (target: string, info: { installation: string }) => {
      fs.writeFileSync(target, fail ? 'half' : JSON.stringify(BK.make({}, info)));
      if (fail) throw Error('Disk full');
    },
    onChange: (st: unknown) => changes.push(st)
  });
  for (let i = 0; i < 3; i++) {
    const r = await ab.run();
    assert.equal(r.ok, true);
    t += 24 * 3600e3;
  }
  assert.equal(AB.own(path.join(dir, 'out')).length, 2);
  assert.equal(ab.status().count, 2);
  assert(ab.status().bytes > 0);
  fail = true;
  const bad = await ab.run();
  assert.equal(bad.ok, false);
  assert.equal(bad.error, 'Disk full');
  assert.equal(AB.own(path.join(dir, 'out')).length, 2, 'the failed one is gone, the good ones stay');
  assert.equal(ab.status().lastAt, new Date(t - 24 * 3600e3).toISOString(), 'the last good one is still named');
  assert.equal(await ab.tick(), null, 'a failure is not tried again at once');
  fail = false;
  busy = 'a car is driving';
  t += 7 * 3600e3;
  assert.deepEqual(await ab.tick(), { skipped: 'a car is driving' });
  busy = '';
  assert.equal((await ab.tick()).ok, true);
  assert(changes.length >= 5);
  fs.rmSync(dir, { recursive: true, force: true });
});



// ---- driver progress ----
test('driver progress: per track and month, the best, the average of the real pace, the consistency and the change', () => {
  const L = (time: number, date: string, more: Partial<SF.Lap> = {}) => ({ trackId: 't1', time, date, sessionId: date.slice(0, 10), ...more });
  const laps = [
    L(5400, '2026-09-05T19:00:00Z'),
    L(5500, '2026-09-05T19:01:00Z'),
    L(5600, '2026-09-05T19:02:00Z'),
    L(9000, '2026-09-05T19:03:00Z'), // (a crash: more than 130% of the best, not pace)
    L(5100, '2026-10-03T19:00:00Z'),
    L(5150, '2026-10-03T19:01:00Z'),
    L(5200, '2026-10-03T19:02:00Z'),
    L(4000, '2026-10-03T19:03:00Z', { invalid: true }),
    L(5000, '2026-10-03T19:04:00Z', { pit: true }),
    { trackId: 't2', time: 7000, sessionId: 'x' } // (the date comes from the session)
  ];
  const p = DP.progress(laps, {
    dateOf: (sid: string) => (sid === 'x' ? '2026-10-10T18:00:00Z' : ''),
    trackName: (id: string) => ({ t1: 'Club oval', t2: 'Garage' } as Record<string, string>)[id]
  });
  assert.equal(p.laps, 8);
  assert.equal(p.sessions, 3);
  const t1 = p.tracks[0];
  assert.equal(t1.name, 'Club oval');
  assert.deepEqual(
    t1.months.map((m: { month: string; laps: number; best: number; avg: number; median: number }) => [m.month, m.laps, m.best, m.avg, m.median]),
    [
      ['2026-09', 4, 5400, 5500, 5500],
      ['2026-10', 3, 5100, 5150, 5150]
    ]
  );
  assert(t1.months[1].consistency > t1.months[0].consistency, 'steadier in October');
  assert.deepEqual({ best: t1.change.best, avg: t1.change.avg }, { best: 300, avg: 350 });
  assert.equal(p.tracks[1].change, null, 'one month: no trend yet');
});

test('driver progress from JSON storage reads the laps of that driver only', () => {
  const db = {
    data: {
      drivers: [{ id: 'a' }, { id: 'b' }],
      tracks: [{ id: 't1', name: 'Club oval' }],
      sessions: [{ id: 's', date: '2026-11-01T19:00:00Z' }],
      laps: [
        { driverId: 'a', trackId: 't1', sessionId: 's', time: 5000 },
        { driverId: 'b', trackId: 't1', sessionId: 's', time: 4000 }
      ]
    }
  };
  const p = DP.jsonDriver(db, 'a');
  assert.equal(p.laps, 1);
  assert.equal(p.tracks[0].best, 5000);
  assert.equal(DP.jsonDriver(db, 'nobody'), null);
});
