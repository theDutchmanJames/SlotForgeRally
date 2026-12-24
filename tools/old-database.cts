'use strict';
// Makes tests/fixtures/olddb: a database as an earlier build of SlotForge Rally 0.1 left it, with its lap races. tests/olddatabase.test.ts opens it.
// Everything is written and read by the code of that build, never by the code of this folder. To make it again (commit ae2413e is the last one before the
// removal of the lap race):
//   git archive ae2413e | tar -x -C <empty folder>
//   node <that folder>/tools/node-ts.cts tools/old-database.cts <that folder>
// (without a node_modules folder there, NODE_PATH may point to one)
// The profile is a new folder in the temporary folder of the system and is removed again: no profile of a user is opened.
//   profile.json.gz  the files of the profile: { "storage-backend.json": base64, "sqlite/<id>/working/working.sqlite": base64 }
//   json.json.gz     the same records as a JSON database (the storage of the tests and tools): { "slotforge-rally.json": base64, ... }
//   backup.json.gz   the backup file that build made of the profile (Back up now)
//   export.json.gz   the export file that build made of every record and rally
//   native.json.gz   the backup folder of the database itself that build made of that profile: made apart, from the profile.json.gz that is there:
//                    node <that folder>/tools/node-ts.cts tools/old-database.cts <that folder> native
//   answers.json.gz  what that build read from the profile: [{ ask, answer }], and the ids of the lap-race rows
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path'),
  zlib = require('node:zlib');
type Any = any; // records and rally data of the older build, as its own modules give them
const OUT = path.join(__dirname, '../tests/fixtures/olddb');

/** a small picture of one colour (a real PNG) */
function png(rgb: number[]): string {
  const crc = (b: Buffer) => {
      let c = 0xffffffff;
      for (const x of b) {
        c ^= x;
        for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
      }
      return (c ^ 0xffffffff) >>> 0;
    },
    chunk = (type: string, body: Buffer) => {
      const head = Buffer.alloc(4),
        tail = Buffer.alloc(4),
        data = Buffer.concat([Buffer.from(type), body]);
      head.writeUInt32BE(body.length);
      tail.writeUInt32BE(crc(data));
      return Buffer.concat([head, data, tail]);
    },
    size = Buffer.from([0, 0, 0, 2, 0, 0, 0, 2, 8, 2, 0, 0, 0]),
    row = [0, ...rgb, ...rgb];
  return (
    'data:image/png;base64,' +
    Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      chunk('IHDR', size),
      chunk('IDAT', zlib.deflateSync(Buffer.from([...row, ...row]))),
      chunk('IEND', Buffer.alloc(0))
    ]).toString('base64')
  );
}

async function make(old: string) {
  const from = (file: string): Any => require(path.join(old, file)),
    schema = from('schema.js'),
    Activation = from('storage-activation.js'),
    Load = from('tools/qa/fixtures/load-rally.cts'),
    K = from('renderer/rally/corrections.js'),
    Widgets = from('renderer/widgets.js'),
    profile = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-rally-olddb-')),
    lap: Record<string, string[]> = {};
  let open: Any = null;
  try {
    await from('storage-rollout.js').startup(profile);
    const { directory } = Activation.selected(profile),
      runtime = await from('sqlite-runtime.js').open(directory, { profileRoot: profile }),
      { records, lifecycle, client, bulk } = runtime,
      rally = from('rally-ipc.js').service(runtime);
    open = runtime;
    // a form of that build with every field at its default, and what is given
    const form = (entity: string, more: Any) => ({
      ...Object.fromEntries(schema[entity].fields.filter((f: Any) => f.default !== undefined).map((f: Any) => [f.key, f.default])),
      ...more
    });
    const add = async (entity: string, value: Any): Promise<string> => (await records.add(entity, value)).id;
    const lapRow = async (entity: string, value: Any): Promise<string> => {
      const id = await add(entity, value);
      (lap[entity] ||= []).push(id);
      return id;
    };
    const write = async (type: string, key: 'save' | 'remove', value: Any) => {
      const r = await rally.write(type, key, value);
      if (!r.ok) throw Error(type + ': ' + r.error);
      return r;
    };

    // the club: stages, cars, drivers, the championship and the first two rallies come from the sample; the third is saved run by run
    const f = Load.fixture('now'),
      whole = Load.bundle('now');
    await bulk.importItems({ ...whole, rally: { v: whole.rally.v, events: f.rally.events.slice(0, 2) } });
    const third = f.rally.events[2];
    await write('rallyEventSave', 'save', { saveKey: 'third', event: third.event, rulebook: third.rulebook, audit: third.audit });
    for (const { run } of third.runs.slice(0, 30)) await write('rallyRunSave', 'save', { saveKey: 'run-' + run.runId, eventId: third.event.id, run }); // prettier-ignore
    const who = { by: 'Director', wall: f.wall + 1000 },
      timed = third.runs.slice(0, 30).filter((x: Any) => x.run.status === 'ok');
    await write('rallyCorrectionAdd', 'save', { saveKey: 'c1', eventId: third.event.id, runId: timed[0].run.runId, input: { kind: 'penalty', value: { sec: 5 }, reason: 'cut a corner' }, ...who }); // prettier-ignore
    await write('rallyCorrectionAdd', 'save', { saveKey: 'c2', eventId: third.event.id, runId: timed[1].run.runId, input: { kind: 'setStatus', value: 'EXC', reason: 'wrong axle' }, ...who }); // prettier-ignore
    // practice at home, and the rally that was running when the app was closed
    const home = { ...structuredClone(third.event), id: 'home-1', name: 'Practice', overrides: { groups: { mode: 'none' } }, groups: [], rotation: null, runOrders: {}, championship: null, powerStage: null }; // prettier-ignore
    await write('rallyEventSave', 'save', { saveKey: 'home', context: 'practice', event: home });
    for (const [i, sec] of [27, 25.5].entries()) {
      const run = K.newRun(home.entries[i].entryId, 2),
        go = 10e6,
        at = (role: string, s: number) => ({ stage: 2, role, tUs: Math.round(go + s * 1e6), source: 'board:A' });
      run.attempts.push({ n: 1, kind: 'timed', wall: f.wall + i * 1e5, endWall: f.wall + i * 1e5 + 60000, end: 'finished', notes: [], greenUs: go, countdownUs: go - 5e6, raw: [at('start', 0.2), at('split1', sec * 0.3), at('split2', sec * 0.6), at('finish', sec)] }); // prettier-ignore
      run.corrections.push({ id: run.runId + '#1', kind: 'accept', value: null, reason: '', by: 'Desk', wall: f.wall + 61000, attempt: 1 });
      await write('rallyRunSave', 'save', { saveKey: 'home-' + i, eventId: home.id, run, setupName: 'Soft rears', conditions: 'dusty' });
    }
    await client.request('rallyCheckpoint', null, f.rally.checkpoints[0].snapshot);

    // photos
    const driver = await add('drivers', form('drivers', { name: 'Club guest', avatar: png([200, 30, 30]) })),
      other = await add('drivers', form('drivers', { name: 'Second guest', avatar: png([30, 30, 200]) })),
      car = await add('slotcars', form('slotcars', { manufacturer: 'Ford', model: 'Lap car', scale: '1:32', picture: png([30, 200, 30]), tyreCompound: 'soft', damageFactor: 1.2, failureFactor: 0.8 })), // prettier-ignore
      track = await add('tracks', form('tracks', { name: 'Club circuit', lanes: 2, length: 20, picture: png([90, 90, 90]) }));
    await records.update('drivers', f.catalogue.drivers[0].id, { avatar: png([250, 200, 0]) });
    await records.update('slotcars', f.catalogue.slotcars[0].id, { picture: png([0, 200, 250]) });
    await add('teams', form('teams', { name: 'Club team', drivers: [driver, other], picture: png([120, 0, 120]) }));
    await add('carmakers', { name: 'Own maker', logo: png([10, 20, 30]) });
    const imageset = await add('imagesets', { name: 'Own lights', kind: 'lights', steps: 1, images: { off: png([1, 2, 3]), on: png([4, 5, 6]) } }),
      audioset = await add('audiosets', { name: 'Own voice', sounds: { start: 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=' } }); // prettier-ignore
    await add('chartdesigns', from('renderer/chartwidgets.js').clean({ name: 'Lap chart', kind: 'laps' }));
    await add('rowdesigns', { name: 'Own rows', cells: [{ kind: 'pos' }, { kind: 'name' }, { kind: 'laps' }, { kind: 'best' }] });
    await add('customwidgets', { name: 'Own widget', type: 'fuel', settings: { fontSize: 22 } });
    await add('events', { ...f.rally.events[0].event, id: undefined, name: 'Planned rally', date: '2027-01-26', state: 'setup' });
    // a race class of a lap-race club, with a car and a driver in it
    const gt = await add('raceclasses', form('raceclasses', { name: 'Lap GT', color: '#aa3300' }));
    await records.update('slotcars', car, { raceClass: gt });

    // layouts with every kind of widget there was, on lane 1 and for the whole race
    const kinds: string[] = Widgets.REGISTRY.map((d: Any) => d.type);
    const layout = await add('layouts', {
      ...Widgets.defaultLayout(),
      name: 'Every widget',
      imageSet: imageset,
      widgets: kinds.map((kind, i) => ({ ...Widgets.newWidget(kind, i % 2, (i % 8) * 200, Math.floor(i / 8) * 90), id: 'w' + i }))
    });
    await add('layouts', { ...Widgets.defaultLayout(), name: 'Lap race' });

    // the lap race: its systems, setups and results
    const fuelRules = await lapRow('fuelrules', form('fuelrules', { name: 'Club fuel', perLap: 1.5 })),
      penaltySystem = await lapRow('penaltysystems', form('penaltysystems', { name: 'Club penalties' })),
      damageSystem = await lapRow('damagesystems', form('damagesystems', { name: 'Club damage' })),
      tyreWear = await lapRow('tyrewearsystems', form('tyrewearsystems', { name: 'Club tyres', warn: 30 })),
      weather = await lapRow('weathersystems', form('weathersystems', { name: 'Club weather', rainFor: 7 })),
      multiClass = await lapRow('multiclasssystems', { ...from('renderer/multiclass.js').clean({ name: 'Two classes' }), classes: [{ id: gt, name: 'Lap GT' }] }), // prettier-ignore
      rotation = await lapRow('rotationsetups', from('renderer/rotation.js').clean({ name: 'Two lanes' })),
      setup = await lapRow('racesetups', form('racesetups', { name: 'Club race', track, laps: 12, fuelRules, penaltySystem, damageSystem, tyreWear, weather, multiClass, rotation, layout, audioSet: audioset })); // prettier-ignore
    const session = async (saveKey: string, name: string, date: string) => {
      const standings = [driver, other].map((d, i) => ({ pos: i + 1, driverId: d, driverName: i ? 'Second guest' : 'Club guest', carId: car, carName: 'Lap car', laps: 5, total: 33000 + i * 900, best: 6500 + i * 90 })), // prettier-ignore
        laps = Array.from({ length: 10 }, (_, i) => ({ driverId: i % 2 ? other : driver, carId: car, trackId: track, lane: (i % 2) + 1, lapNumber: Math.floor(i / 2) + 1, time: 6500 + i * 37, valid: true })), // prettier-ignore
        id = await records.saveSession({ saveKey, date, setupId: setup, setupName: name, trackId: track, trackName: 'Club circuit', sessionType: 'race', standings }, laps); // prettier-ignore
      (lap.sessions ||= []).push(id);
      return id;
    };
    const race = await session('race-1', 'Club race', '2026-11-15T19:00:00.000Z');
    await session('race-2', 'Club race, second', '2026-11-22T19:00:00.000Z');
    lap.laps = (await records.list('laps')).map((l: Any) => l.id);
    await lapRow('virtualrivalsystems', from('renderer/virtualrival.js').clean({ name: 'Club replay', trackId: track, trackName: 'Club circuit', sourceId: race, sourceDriverId: driver, sourceName: 'Club guest', recording: [{ time: 6500, lap: 1 }, { time: 6574, lap: 2 }], to: 2 })); // prettier-ignore
    // an own field on a driver and on a race setup, with a value
    for (const [entity, id, value] of [
      ['drivers', driver, '1234'],
      ['racesetups', setup, 'yes']
    ]) {
      const field = await records.addCustomField(entity, { label: 'Own ' + entity, type: 'text' }),
        row = await records.get(entity, id);
      await records.update(entity, id, { custom: { ...row.custom, [field.id]: value } });
    }
    // settings: the ones of the lap race, and others
    await lifecycle.updateSettings({
      ...f.settings,
      appName: 'Winter club',
      welcome: 'Welcome',
      distanceUnit: 'm',
      timeDp: 3,
      theme: 'light',
      clubLogo: png([60, 70, 80]),
      hallKeys: { start: 'Space' },
      homeStages: [track],
      timingHw: 'keys',
      raceEstimates: true,
      padLaps: [1, 2],
      padPoints: [1, 5],
      padDamage: [10],
      padChamp: [3],
      padLayout: 'wide',
      padSeconds: [5, 10],
      lastSetupId: setup,
      champId: null,
      champTag: null,
      tyreStints: true,
      tyreWornRed: true,
      heatSeeds: { [setup]: 7 },
      soloLane: { [setup]: 2 },
      driverCars: { [setup]: { [driver]: car } },
      liveGrid: { cards: [{ id: 'lanes', x: 0, y: 0, w: 6, h: 4 }] },
      homeGrid: { cards: [{ id: 'lastrace', x: 0, y: 0, w: 4, h: 3 }] } // prettier-ignore
    });
    // a lap race that was still open
    await lifecycle.saveResume({
      v: 1,
      race: { storageRunId: 'race-3', setup: { id: setup, name: 'Club race' } },
      eng: { v: 1, laps: 4 },
      phase: 'review'
    });
    await lifecycle.idle();

    // what this build reads from it
    const answers: { ask: string[]; answer: Any }[] = [],
      ask = async (kind: string, ...args: Any[]) => answers.push({ ask: [kind, ...args], answer: await rally.read(kind, ...args) });
    for (const context of ['event', 'practice']) {
      await ask('events', { context });
      await ask('bests', { context });
      await ask('runs', { context, limit: 200, points: true });
    }
    await ask('records', { history: true });
    await ask('checkpoint', third.event.id);
    for (const context of ['event', 'practice'])
      for (const e of await rally.read('events', { context })) {
        await ask('event', e.id ?? e.eventId);
        await ask('standingsInput', e.id ?? e.eventId, { raw: true });
      }
    const lists: Any = {},
      cars: Any = {};
    for (const entity of Object.keys(schema)) {
      lists[entity] = [];
      for (const r of await records.list(entity)) lists[entity].push(entity === 'laps' ? r : await records.get(entity, r.id));
      if (!lists[entity].length) throw Error('No row of ' + entity);
    }
    for (const c of lists.slotcars) cars[c.id] = await client.carStatistics(c.id);

    const files = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-rally-olddb-files-'));
    try {
      const { version } = from('package.json');
      await bulk.backup(path.join(files, 'backup.json'), { version });
      const picks = Object.fromEntries(Object.keys(schema).map(e => [e, lists[e].map((r: Any) => r.id)]));
      const bundle = await bulk.collect({ ...picks, rally: ['winter-1', 'winter-2', third.event.id, home.id] }, true, { version });
      const settings = lifecycle.settings();
      await lifecycle.shutdown();
      await client.close();
      const D = from('db.js'),
        data = JSON.parse(fs.readFileSync(path.join(files, 'backup.json'), 'utf8')).data,
        json = path.join(files, 'slotforge-rally.json');
      delete data.raceResume;
      fs.writeFileSync(json, JSON.stringify(data));
      new D(json).saveNow();

      fs.mkdirSync(OUT, { recursive: true });
      const pack = (name: string, value: unknown) => {
        const bytes = zlib.gzipSync(typeof value === 'string' || Buffer.isBuffer(value) ? value : JSON.stringify(value), { level: 9 });
        fs.writeFileSync(path.join(OUT, name + '.json.gz'), bytes);
        console.log(name.padEnd(8), Math.round(bytes.length / 1024) + ' KB');
      };
      const base64 = (file: string) => fs.readFileSync(file).toString('base64'),
        work = path.join(directory, 'working');
      pack('profile', Object.fromEntries([path.join(profile, 'storage-backend.json'), ...fs.readdirSync(work).map((n: string) => path.join(work, n))].map(p => [path.relative(profile, p).replaceAll('\\', '/'), base64(p)]))); // prettier-ignore
      pack('json', Object.fromEntries([json, D.settingsFileOf(json)].map(p => [path.basename(p), base64(p)])));
      pack('backup', fs.readFileSync(path.join(files, 'backup.json')));
      pack('export', bundle);
      pack('answers', { made: 'ae2413e', version, rally: answers, lists, cars, settings, lap });
    } finally {
      fs.rmSync(files, { recursive: true, force: true });
    }
  } catch (error) {
    if (open) await open.client.cancel(); // (the worker holds the file)
    throw error;
  } finally {
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
  }
}
/** the backup folder that the older build makes of the profile in profile.json.gz */
async function makeNative(old: string) {
  const from = (file: string): Any => require(path.join(old, file)),
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-rally-olddb-')),
    profile = path.join(dir, 'profile'),
    target = path.join(dir, 'backup');
  try {
    const files: Record<string, string> = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(OUT, 'profile.json.gz'))).toString('utf8'));
    for (const [file, bytes] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(profile, file)), { recursive: true });
      fs.writeFileSync(path.join(profile, file), Buffer.from(bytes, 'base64'));
    }
    const chosen = await from('storage-rollout.js').startup(profile),
      app = await from('sqlite-runtime.js').open(chosen.directory, { profileRoot: profile });
    try {
      await app.client.backupSnapshot(target, { version: from('package.json').version });
    } finally {
      await app.lifecycle.shutdown();
      await app.client.close();
    }
    const all = Object.fromEntries(
      fs.readdirSync(target).map((n: string) => [n, fs.readFileSync(path.join(target, n)).toString('base64')])
    );
    fs.writeFileSync(path.join(OUT, 'native.json.gz'), zlib.gzipSync(JSON.stringify(all), { level: 9 }));
    console.log('native', Object.keys(all).join(', '));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  }
}
const [folder, only] = process.argv.slice(2);
if (!folder || !fs.existsSync(path.join(folder, 'renderer/race.ts'))) {
  // prettier-ignore
  console.error('Usage: node <folder with the older source>/tools/node-ts.cts tools/old-database.cts <folder with the older source>');
  process.exitCode = 1;
} else
  (only === 'native' ? makeNative : make)(path.resolve(folder)).catch((error: Error) => {
    console.error(error.stack || error.message);
    process.exit(1); // (the database worker of a run that stopped half-way is still there)
  });
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
