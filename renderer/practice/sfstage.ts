// The stage file (.sfstage, SlotForge Rally): one stage as a file for a club member, with its picture, its class records and practice runs for a ghost when
// the owner sends them along. JSON with a format name and a version. A file comes from somebody else, so nothing in it is trusted: read() takes only the
// fields it knows, each checked and within its limits, and refuses anything else with a sentence that says what is wrong. Pure: no page, no storage.
const SfStageLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const S: typeof RallyStageLib = node ? require!('../rally/stage.js') : root.RallyStage;
  const Rules: typeof RallyRulebookLib = node ? require!('../rally/rulebook.js') : root.RallyRulebook;
  const Rec: typeof RallyRecordsLib = node ? require!('../rallyrecords.js') : root.RallyRecords;
  type Obj = Record<string, unknown>;
  const FORMAT = 'slotforge-stage',
    VERSION = 1;
  const MAX = { file: 8 * 1024 * 1024, picture: 5 * 1024 * 1024, records: 20, runs: 200, points: 10000 };
  const HOUR_US = 3600e6;
  const DAMAGED = 'This stage file is damaged: it cannot be read. Ask for it again.';
  const bad = (what: string) => new Error(`This stage file is damaged: ${what}. Nothing was imported.`);
  const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
  // (one line without control characters)
  const text = (v: unknown, max: number) =>
    typeof v === 'string'
      ? v
          .replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ')
          .trim()
          .slice(0, max)
      : ''; // prettier-ignore -- eslint-disable-line no-control-regex
  const time = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v > 0 && v <= 24 * HOUR_US;
  const wall = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 && v < 8.64e15 ? Math.round(v) : 0);

  // ---- the picture: a PNG, JPEG or WebP that is what it says it is ----
  const MAGIC: Record<string, (b: string) => boolean> = {
    png: b => b.startsWith('\x89PNG\r\n\x1a\n'),
    jpeg: b => b.startsWith('\xff\xd8\xff'),
    webp: b => b.startsWith('RIFF') && b.slice(8, 12) === 'WEBP'
  };
  function picture(v: unknown): string {
    if (typeof v !== 'string' || v.length > MAX.picture * 1.4) return '';
    const m = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(v);
    if (!m) return '';
    try {
      return MAGIC[m[1]](atob(m[2].slice(0, 32))) ? v : '';
    } catch {
      return '';
    }
  }

  // ---- the stage ----
  const FLAGS = ['startFinish', 'lights', 'powerRelay', 'marshalButton'] as const;
  // the fields of a stage that go along, from a record of the database or from a file; what does not fit is a problem (why)
  function fields(raw: Obj, why: (what: string) => void): Obj {
    const out: Obj = {},
      name = text(raw.name, 80),
      int = (key: string, min: number, max: number, label: string) => {
        const n = Rec.scaleOf(raw[key]);
        if (raw[key] === undefined || raw[key] === '' || raw[key] === null) return;
        if (n === undefined || !Number.isInteger(n) || n < min || n > max) why(`${label} is not possible`);
        else out[key] = n;
      };
    if (!name) why('the stage has no name');
    out.name = name;
    out.type = raw.type === undefined || raw.type === '' ? 'lapLoop' : raw.type;
    if (!S.TYPES.includes(out.type as SF.RallyStageType)) why('it has a kind of stage this version does not know');
    const length = typeof raw.length === 'string' && raw.length.trim() ? Number(raw.length.replace(',', '.')) : raw.length;
    if (typeof length !== 'number' || !Number.isFinite(length) || length < 0 || length > 10000) {
      if (length !== undefined && length !== '' && length !== null) why('the length of the stage is not possible');
    } else out.length = length;
    int('laps', 1, 999, 'the number of laps');
    int('splits', 0, 9, 'the number of splits');
    const surface = text(raw.surface, 30);
    if (surface) out.surface = surface;
    if (/^(1\s*[:/]\s*\d{1,3}(\.\d+)?|h0|ho)$/i.test(text(raw.scale, 12))) out.scale = text(raw.scale, 12);
    if (/^#[0-9a-f]{6}$/i.test(text(raw.colour, 7))) out.colour = raw.colour;
    for (const k of FLAGS) if (raw[k] === 'yes' || raw[k] === true) out[k] = 'yes';
    if (raw.finishBy === 'hand') out.finishBy = 'hand';
    if (raw.crossoverMode === 'parallel') out.crossoverMode = 'parallel';
    if (String(raw.crossoverStartLane) === '2') out.crossoverStartLane = '2';
    if (Array.isArray(raw.splitNames)) {
      const names = raw.splitNames.slice(0, 9).map(x => text(x, 40));
      if (names.some(Boolean)) out.splitNames = names;
    }
    // (only the rules a stage may set itself, each with a value it can have)
    const own: Obj = {};
    if (isObj(raw.overrides))
      for (const f of Rules.SCHEMA) {
        const v = Object.hasOwn(raw.overrides, f.path) ? raw.overrides[f.path] : Rules.get(raw.overrides, f.path);
        if (v === undefined) continue;
        const r = Rules.checkStageOverride(f.path, v);
        if ('value' in r) own[f.path] = r.value;
      }
    if (Object.keys(own).length) out.overrides = own;
    return out;
  }

  // ---- records and runs ----
  const record = (v: unknown): SF.StageFileRecord | null =>
    isObj(v) && time(v.us) ? { us: v.us, className: text(v.className, 60), driver: text(v.driver, 80), car: text(v.car, 120), wall: wall(v.wall) } : null; // prettier-ignore
  function run(v: unknown): SF.StageFileRun | null {
    if (!isObj(v) || !time(v.us) || !Array.isArray(v.points) || v.points.length > MAX.points) return null;
    const points: SF.PracticePoint[] = [];
    let was = 0;
    for (const p of v.points) {
      if (!isObj(p) || typeof p.key !== 'string' || !/^(F|L\d{1,3}(S\d)?)$/.test(p.key) || !time(p.cumUs) || p.cumUs < was || p.cumUs > v.us) return null; // prettier-ignore
      was = p.cumUs;
      points.push({ key: p.key, cumUs: p.cumUs });
    }
    if (points.length && (points[points.length - 1].key !== 'F' || was !== v.us)) return null;
    if (new Set(points.map(p => p.key)).size !== points.length) return null;
    return { us: v.us, driver: text(v.driver, 80), car: text(v.car, 120), setup: text(v.setup, 200), wall: wall(v.wall), points };
  }
  function listOf<T>(v: unknown, max: number, what: string, one: (x: unknown) => T | null): T[] {
    if (v === undefined) return [];
    if (!Array.isArray(v) || v.length > max) throw bad(`its ${what} cannot be read`);
    return v.map(x => {
      const r = one(x);
      if (!r) throw bad(`one of its ${what} cannot be read`);
      return r;
    });
  }

  // ---- writing and reading ----
  /** the text of a stage file; what is left out of `o` is not in it */
  function make(o: {
    record: Obj;
    picture?: string;
    records?: readonly SF.StageFileRecord[];
    runs?: readonly SF.StageFileRun[];
    app: string;
    now: number;
  }): string {
    // prettier-ignore
    const problems: string[] = [],
      stage = fields(o.record, x => problems.push(x)),
      pic = picture(o.picture);
    if (problems.length) throw new Error(`This stage cannot be shared yet: ${problems[0]}.`);
    const file = {
      format: FORMAT,
      version: VERSION,
      app: o.app,
      made: o.now,
      stage,
      ...(pic ? { picture: pic } : {}),
      ...(o.records?.length ? { records: o.records.slice(0, MAX.records) } : {}),
      // (the best runs, when there are too many)
      ...(o.runs?.length ? { runs: [...o.runs].sort((a, b) => a.us - b.us).slice(0, MAX.runs) } : {})
    };
    return JSON.stringify(file, null, 1);
  }
  /** a stage file as text → what is in it, checked. Throws an Error with a sentence for the user when it cannot be used. */
  function read(content: string): SF.StageFile & { picture: string } {
    if (typeof content !== 'string' || !content.trim()) throw new Error('This file is empty.');
    if (content.length > MAX.file) throw new Error('This file is too large for a stage file.');
    const t = content.replace(/^\ufeff/, '').trimStart();
    let raw: unknown;
    try {
      raw = JSON.parse(t);
    } catch {
      throw new Error(t.includes(`"${FORMAT}"`) ? DAMAGED : 'This is not a stage file. A stage file is made with Export in the stage library, and ends in .sfstage.'); // prettier-ignore
    }
    if (!isObj(raw) || raw.format !== FORMAT)
      throw new Error('This is not a stage file. A stage file is made with Export in the stage library, and ends in .sfstage.');
    if (typeof raw.version !== 'number' || !Number.isInteger(raw.version) || raw.version < 1) throw new Error(DAMAGED);
    if (raw.version > VERSION)
      throw new Error('This stage file was made with a newer version of SlotForge Rally. Update the app to import it.');
    if (!isObj(raw.stage)) throw bad('there is no stage in it');
    const stage = fields(raw.stage, what => {
      throw bad(what);
    });
    if (raw.picture !== undefined && !picture(raw.picture)) throw bad('its picture cannot be read');
    return {
      name: stage.name as string,
      stage,
      picture: picture(raw.picture),
      app: text(raw.app, 30),
      made: wall(raw.made),
      records: listOf(raw.records, MAX.records, 'records', record),
      runs: listOf(raw.runs, MAX.runs, 'practice runs', run)
    };
  }
  /** what an imported stage keeps on its record of the file: read back as carefully as the file (the record can come from a backup) */
  function shared(v: unknown): SF.StageShared | null {
    if (!isObj(v)) return null;
    const some = <T>(x: unknown, max: number, one: (y: unknown) => T | null) =>
      (Array.isArray(x) ? x.slice(0, max) : []).map(one).filter((y): y is NonNullable<typeof y> => y !== null) as T[];
    const out = { from: text(v.from, 120), at: wall(v.at), records: some(v.records, MAX.records, record), runs: some(v.runs, MAX.runs, run) }; // prettier-ignore
    return out.records.length || out.runs.length ? out : null;
  }
  /** the name of its file, safe on every system */
  const fileName = (name: string) => (text(name, 80).replace(/[\\/:*?"<>|]/g, '-').replace(/[. ]+$/, '') || 'Stage') + '.sfstage'; // prettier-ignore
  /** what is different between a stage here and the one of a file (null: the same run) */
  function differs(mine: Obj, file: Obj): string[] {
    const a = S.cfgFor(Rec.stageOf({ id: 'a', ...mine })),
      b = S.cfgFor(Rec.stageOf({ id: 'a', ...file })),
      out: string[] = [];
    if (a.stage.type !== b.stage.type || a.stage.startFinish !== b.stage.startFinish) out.push('another kind of stage');
    if (a.stage.laps !== b.stage.laps) out.push(`${b.stage.laps} laps, not ${a.stage.laps}`);
    if (Math.abs(a.stage.lengthM - b.stage.lengthM) > 0.0005) out.push(`${b.stage.lengthM} m, not ${a.stage.lengthM} m`);
    if (a.stage.splits !== b.stage.splits) out.push(`${b.stage.splits} splits, not ${a.stage.splits}`);
    if (a.run.startType !== b.run.startType) out.push('another start');
    return out;
  }

  const api = { FORMAT, VERSION, MAX, make, read, picture, shared, fileName, differs };
  root.SfStage = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var SfStage: typeof SfStageLib;
