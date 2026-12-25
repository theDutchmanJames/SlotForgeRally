// The setup guide of SlotForge Rally, what it knows and what its steps look like; setupwizard.ts puts it on Home and does what its buttons say.
//   progress   settings.setupGuide ({ step, v, audio }), or 'done' / 'skipped'
//   a stage    draftOf(record) → what the form holds → recordOf(draft, record): only what the guide asks, the rest of the record stays
//   the steps  welcomeHtml … runHtml: text only
// The guide has no records of its own: the stages, drivers, cars and classes are the ones of the Database, what times a stage is settings.stageSources.
const SetupGuideLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const Records: typeof RallyRecordsLib = node ? require!('./rallyrecords.js') : root.RallyRecords;
  const Rules: typeof RallyRulebookLib = node ? require!('./rally/rulebook.js') : root.RallyRulebook;
  const Stage: typeof RallyStageLib = node ? require!('./rally/stage.js') : root.RallyStage;
  const Ev: typeof RallyEventLib = node ? require!('./rally/event.js') : root.RallyEvent;
  const Units: typeof RallyUnitsLib = node ? require!('./rally/units.js') : root.RallyUnits;
  const Src: typeof StageSourcesLib = node ? require!('./stagesources.js') : root.StageSources;
  const Facts: typeof DeviceFactsLib = node ? require!('./devicefacts.js') : root.DeviceFacts;
  const Hw: typeof StageHwLib = node ? require!('./stagehw.js') : root.StageHw;
  type Rec = Record<string, any>; // any: a record of the database, read by its fields
  type Draft = SF.GuideStageDraft;
  type View = SF.StageHardware;

  const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }) as Record<string, string>)[c]); // prettier-ignore
  const ico = (id: string, size = 18): string => (typeof Icons !== 'undefined' && Icons.has(id) ? Icons.svg(id, { size, stroke: 2 }) : '');
  const count = (n: number, one: string, more = one + 's') => `${n} ${n === 1 ? one : more}`;
  const num = (v: unknown) => `<span class="num">${esc(v)}</span>`;

  // ---- the steps and how far the guide is ----
  const STEPS: [string, string][] = [
    ['welcome', 'Welcome'],
    ['stages', 'Your stages'],
    ['drivers', 'Drivers'],
    ['cars', 'Cars & classes'],
    ['hardware', 'Timing hardware'],
    ['sensors', 'Sensor check'],
    ['screens', 'Live screens'],
    ['run', 'Test run']
  ];
  const VERSION = 3;
  // the commentary: its name here, the preset of the Audio Sets, and an example of what is said
  const PRESETS: [SF.GuidePreset, string, string][] = [
    ['Off', 'No voice', ''],
    ['Stage-side only', 'Only what the cars at a stage must hear', 'rcall'],
    ['Quiet club night', 'Calls, best times and results, with room to talk', 'rstagebest'],
    ['Full commentary', 'Every split, time and leader', 'rsplit']
  ];
  // counts: what there is already (setups: race setups or rallies). The guide shows on a fresh install, and when it was started and not finished
  function shouldShow(settings: SF.Settings | null | undefined, counts: { setups?: number } = {}) {
    const g = settings?.setupGuide;
    if (g === 'done' || g === 'skipped') return false;
    return (!!g && typeof g === 'object') || !((counts.setups as number) > 0); // (none counted: undefined > 0 is false)
  }
  function progressOf(settings: SF.Settings | null | undefined): SF.GuideProgress {
    const g = settings?.setupGuide;
    if (!g || typeof g !== 'object') return { step: 0, audio: { preset: '', setId: '' } };
    let step = Math.floor(Number(g.step)) || 0;
    if (!((g.v as number) >= 2) && step >= 6) step++; // (a guide from before the commentary step)
    const a = (g.audio && typeof g.audio === 'object' ? g.audio : {}) as { preset?: unknown; setId?: unknown },
      preset = PRESETS.find(p => p[0] === a.preset)?.[0] || '';
    return {
      step: Math.max(0, Math.min(STEPS.length - 1, step)),
      audio: { preset, setId: typeof a.setId === 'string' ? a.setId : '' }
    };
  }
  // names typed in a list of boxes: trimmed, no empty ones, no name twice
  function namesOf(values: readonly unknown[]): string[] {
    const seen = new Set<string>();
    return values.map(v => String(v ?? '').trim()).filter(v => v && !seen.has(v.toLocaleLowerCase()) && !!seen.add(v.toLocaleLowerCase()));
  }

  // ---- a stage ----
  const TYPES: [SF.RallyStageType, string, string, string][] = [
    ['lapLoop', 'Lap loop', 'A number of laps on one lane; the lap line times it', '<rect x="8" y="6" width="104" height="34" rx="17"/><path class="ln" d="M60 2v12"/>'], // prettier-ignore
    ['pointToPoint', 'Point-to-point', 'Start beam to finish beam: a sprint or a hillclimb', '<path d="M8 38C30 38 30 12 52 12S78 34 96 30 112 10 112 10"/><path class="ln" d="M8 30v16M112 2v16"/>'], // prettier-ignore
    ['crossover', 'Two-lane crossover', 'One lap is both lanes, through the crossover', '<path d="M12 10h30l36 26h30M12 36h30l36-26h30"/><path d="M12 10a13 13 0 0 0 0 26M108 10a13 13 0 0 1 0 26"/><path class="ln" d="M26 2v12"/>'], // prettier-ignore
    ['longLoop', 'Long loop', 'One long lap, minutes long, with splits', '<path d="M14 23c0-12 10-17 22-17 14 0 18 10 28 10S80 4 96 6s16 12 14 20-10 14-24 14H34c-12 0-20-6-20-17z"/><path class="ln" d="M60 32v14"/>'] // prettier-ignore
  ];
  const SURFACE: Record<SF.RallySurface, string> = { gravel: 'Gravel', tarmac: 'Tarmac', snow: 'Snow', mixed: 'Mixed' };
  const START: [Draft['start'], string, string][] = [
    ['standing', 'Standing', 'Start lights, and the clock runs from the green'],
    ['flying', 'Flying', 'The clock starts at the first crossing'],
    ['power', 'On power', 'The clock starts when the track gets its power'],
    ['manual', 'Manual', 'A person starts the clock']
  ];
  const START_PATH = 'run.startType',
    MAX_PATH = 'run.maxTimeSec';
  const usual = (path: string) => Rules.get(Rules.DEFAULT, path) as any; // any: the value of one rule, a word or a number
  const round = (n: number) => Math.round(n * 1000) / 1000;

  /** the record of a stage (none: a new one, number n) as the form holds it */
  function draftOf(r: Rec | null, n: number): Draft {
    const s = Records.stageOf(r || {}, n),
      run = Stage.cfgFor(s).run;
    return { id: r?.id || '', name: r ? s.name : '', type: s.type, surface: r ? s.surface : 'gravel', colour: Src.colourOf(s), lengthM: s.lengthM, laps: s.laps, splits: s.splits, start: run.startType, maxSec: run.maxTimeSec, touched: false }; // prettier-ignore
  }
  /** another value of the form; a field that does not go with the kind of stage follows */
  function change(d: Draft, key: keyof Draft, value: unknown): Draft {
    const next: Draft = { ...d, touched: true },
      n = Number(String(value).replace(',', '.')),
      ok = Number.isFinite(n) && String(value).trim() !== '';
    if (key === 'name') next.name = String(value).slice(0, 60);
    else if (key === 'colour') next.colour = /^#[0-9a-f]{6}$/i.test(String(value)) ? String(value) : d.colour;
    else if (key === 'surface') next.surface = (Object.keys(SURFACE) as SF.RallySurface[]).find(x => x === value) || d.surface;
    else if (key === 'start') next.start = START.find(x => x[0] === value)?.[0] || d.start;
    else if (key === 'type') {
      const type = TYPES.find(x => x[0] === value)?.[0] || d.type;
      if (type !== d.type) {
        const was = Stage.clean({ type });
        Object.assign(next, { type, laps: was.laps, splits: type === 'crossover' ? 0 : d.splits });
        // (minutes long: the usual max time would stop it)
        if (type === 'longLoop' && d.maxSec === usual(MAX_PATH)) next.maxSec = 600;
        if (d.type === 'longLoop' && d.maxSec === 600) next.maxSec = usual(MAX_PATH);
      }
    } else if (!ok) return d;
    else if (key === 'lengthM') next.lengthM = round(Math.max(0, Math.min(1000, n)));
    else if (key === 'laps') next.laps = Math.max(1, Math.min(999, Math.round(n)));
    else if (key === 'splits') next.splits = Math.max(0, Math.min(9, Math.round(n)));
    else if (key === 'maxSec') next.maxSec = Math.max(5, Math.min(3600, Math.round(n)));
    return next;
  }
  /** what is saved: the fields of the guide, and of the rules of the stage only its start and its max time */
  function recordOf(d: Draft, old: Rec | null, n: number): Rec {
    const overrides = Records.flat(old?.overrides);
    for (const [path, v] of [
      [START_PATH, d.start],
      [MAX_PATH, d.maxSec]
    ] as const)
      // prettier-ignore
      if (v === usual(path)) delete overrides[path];
      else overrides[path] = v;
    return {
      name: d.name.trim() || `Stage ${n}`,
      type: d.type,
      surface: d.surface,
      colour: d.colour,
      lanes: d.type === 'crossover' ? 2 : 1,
      laps: d.laps,
      splits: d.splits,
      length: d.lengthM || '',
      overrides,
      ...(old ? {} : { scale: '1:32' })
    };
  }
  const stageOfDraft = (d: Draft, old: Rec | null, n: number) => Records.stageOf({ ...old, ...recordOf(d, old, n), id: d.id || 'new' }, n); // prettier-ignore
  // 'Lap loop · 3 laps · standing start · gravel · 13.4 m · max 120 s'
  function stageLine(r: Rec, n: number): string {
    const s = Records.stageOf(r, n),
      run = Stage.cfgFor(s).run;
    return [Src.describe(s, run.startType), SURFACE[s.surface].toLowerCase(), s.lengthM ? `${s.type === 'crossover' ? '2 × ' : ''}${s.lengthM} m` : '', `max ${run.maxTimeSec} s`].filter(Boolean).join(' · '); // prettier-ignore
  }

  // The drawing of a stage with its beams, in the order a car meets them
  function figure(s: SF.RallyStage): string {
    const c = Src.colourOf(s),
      beam = (x: number, y: number, label: string, sub: string, kind = '', end = false) => `<path class="bm ${kind}" d="M${x} ${y - 20}v40"/><text class="n" x="${x + (end ? -6 : 6)}" y="${y - 22 < 12 ? y + 32 : y - 24}"${end ? ' text-anchor="end"' : ''}>${esc(label)}</text>${sub ? `<text class="t" x="${x + (end ? -6 : 6)}" y="${y + (y - 22 < 12 ? 46 : 34)}"${end ? ' text-anchor="end"' : ''}>${esc(sub)}</text>` : ''}`, // prettier-ignore
      metres = (f: number) => (s.lengthM ? `${f && f < 1 ? '≈ ' : ''}${Math.round(s.lengthM * f * 10) / 10} m` : '');
    let road = '',
      beams = '';
    if (s.startFinish) {
      // three curves in a row; a beam sits at its share of the way
      const P = [40, 92, 160, 92, 180, 40, 300, 40, 420, 40, 470, 86, 590, 78, 710, 70, 760, 26, 880, 26],
        at = (f: number) => {
          const k = Math.min(2, Math.floor(f * 3)),
            t = f * 3 - k,
            q = P.slice(k * 6, k * 6 + 8),
            b = [(1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t ** 3];
          return [0, 1].map(i => Math.round(b.reduce((sum, w, j) => sum + w * q[j * 2 + i], 0)));
        };
      road = `M40 92C${P.slice(2, 8).join(' ')}S${P.slice(10, 14).join(' ')} ${P.slice(16, 20).join(' ')}`;
      beams = beam(40, 92, 'Start', metres(0)) + Array.from({ length: s.splits }, (_, i) => { const f = (i + 1) / (s.splits + 1), [x, y] = at(f); return beam(x, y, s.splits > 4 ? String(i + 1) : `Split ${i + 1}`, s.splits > 4 ? '' : metres(f), 'sp'); }).join('') + beam(880, 26, 'Finish', metres(1), 'ln', true); // prettier-ignore
    } else if (s.type === 'crossover') {
      road = 'M120 30H380L540 92H800A31 31 0 0 0 800 30H540L380 92H120A31 31 0 0 1 120 30';
      beams = `<path class="bm ln" d="M240 12v36M240 74v36"/><text class="n" x="250" y="22">Lap line · lane 1</text><text class="n" x="250" y="112">Lap line · lane 2</text>`; // prettier-ignore
    } else {
      // a loop: from the lap line at the top, clockwise
      const L = 90,
        W = 740,
        H = 72,
        y0 = 24,
        arc = (Math.PI * H) / 2,
        all = 2 * W + 2 * arc,
        at = (f: number) => {
          let d = (f * all + W / 2) % all;
          if (d < W) return [L + d, y0];
          if ((d -= W) < arc) return [L + W + (H / 2) * Math.sin(d / (H / 2)), y0 + H / 2 - (H / 2) * Math.cos(d / (H / 2))];
          if ((d -= arc) < W) return [L + W - d, y0 + H];
          d -= W;
          return [L - (H / 2) * Math.sin(d / (H / 2)), y0 + H / 2 + (H / 2) * Math.cos(d / (H / 2))];
        };
      road = `M${L} ${y0}H${L + W}a${H / 2} ${H / 2} 0 0 1 0 ${H}H${L}a${H / 2} ${H / 2} 0 0 1 0 ${-H}z`;
      beams = beam(L + W / 2, y0, 'Lap line', metres(1), 'ln') + Array.from({ length: s.splits }, (_, i) => { const [x, y] = at((i + 1) / (s.splits + 1)).map(Math.round); return `<path class="bm sp" d="M${x} ${y - 14}v28"/><text class="n" x="${x + 6}" y="${y < 60 ? y + 28 : y - 16}">${s.splits > 4 ? i + 1 : `Split ${i + 1}`}</text>`; }).join(''); // prettier-ignore
    }
    return `<svg viewBox="0 0 920 122" role="img" aria-label="${esc(`${s.name}: ${Src.beams(s).map(b => Src.roleName(b).toLowerCase()).join(', ')}`)}"><path class="rd" d="${road}"/><path class="wy" d="${road}" style="stroke:${c}"/>${beams}</svg>`; // prettier-ignore
  }

  // ---- parts of every step ----
  function head(step: number, right = '', green = false): string {
    return `<div class="wz-band"><div class="wz-eye"><span>Setup guide · step ${step + 1} of ${STEPS.length}</span><span>${esc(right || (step < 2 ? 'About 15 minutes' : STEPS[step][1]))}</span></div><nav class="wz-steps${green ? ' wz-go' : ''}" aria-label="Steps of the guide">${STEPS.map(([, t], i) => `<button type="button" class="wz-step${i === step ? ' wz-now' : i < step ? ' wz-done' : ''}" data-wz="step" data-n="${i}"${i === step ? ' aria-current="step"' : ''} title="${esc(t)}"><i aria-hidden="true"></i><span>${esc(t)}</span></button>`).join('')}</nav></div>`; // prettier-ignore
  }
  // (quiet: the page has a red button of its own)
  function foot(step: number, o: { hint?: string; skip?: string; next?: string; more?: string; quiet?: boolean } = {}): string {
    return `<p class="wz-msg" id="wz-msg" role="status"></p><div class="wz-nav">${step ? '<button type="button" class="btn" data-wz="back">Back</button>' : ''}<span class="sp"></span><span class="hint" id="wz-hint">${esc(o.hint || '')}</span>${o.more || ''}${o.skip ? `<button type="button" class="btn wz-skip" data-wz="over">${esc(o.skip)}</button>` : ''}<button type="button" class="btn wz-skip" data-wz="skip">Skip the guide</button><button type="button" class="btn${o.quiet ? '' : ' primary'}" data-wz="next">${esc(o.next || (!step ? 'Start' : step < STEPS.length - 1 ? `Next: ${STEPS[step + 1][1]}` : 'Finish: go to Home'))}</button></div>`; // prettier-ignore
  }
  const tile = (n: number, colour: string, small = false) => `<span class="wz-sg${small ? ' sm' : ''}" style="--c:${esc(colour)}">${n}</span>`; // prettier-ignore
  const seg = (key: string, list: readonly (readonly [string, string, string?])[], on: string, label: string) => `<span class="wz-seg" role="group" aria-label="${esc(label)}">${list.map(([v, t, tip]) => `<button type="button" data-wz="set" data-key="${key}" data-v="${esc(v)}" aria-pressed="${v === on}"${tip ? ` title="${esc(tip)}"` : ''}>${esc(t)}</button>`).join('')}</span>`; // prettier-ignore
  const stepper = (key: string, value: string | number, step: number, label: string, unit = '') => `<span class="wz-stepper"><button type="button" data-wz="by" data-key="${key}" data-v="${-step}" aria-label="${esc(label)}: less">−</button><input type="text" inputmode="decimal" data-wzf="${key}" value="${esc(value)}" aria-label="${esc(label)}">${unit ? `<em>${esc(unit)}</em>` : ''}<button type="button" data-wz="by" data-key="${key}" data-v="${step}" aria-label="${esc(label)}: more">+</button></span>`; // prettier-ignore

  // ---- 1 · Welcome ----
  const welcomeHtml = () => `<div class="wz-wel"><div><h2>Welcome to SlotForge Rally</h2><p class="wz-lead">Time your stages, run a rally night with every stage at once, and keep the results. This guide sets it up in eight steps. Skip any of them and come back later: the lights above open each step again, and App Settings starts the whole guide again.</p><p class="wz-lead"><b>No timing hardware?</b> Every step works without it: a key per stage, or imaginary cars on the virtual hall.</p><button type="button" class="btn ghost" data-wz="demo">Look around in the demo rally first</button></div><ul class="wz-plan">${[
    ['pin', 'Your stages', 'Name, type, length, start and max time'],
    ['users', 'Drivers, cars and classes', 'Who drives what'],
    ['timing', 'Timing and sensors', 'What times each stage, and a check of every beam'],
    ['flag', 'Screens, voice and a test run', 'Your first timed run, on hardware or without']
  ].map(([i, t, s]) => `<li><i>${ico(i)}</i><span><b>${t}</b><small>${s}</small></span></li>`).join('')}</ul></div>`; // prettier-ignore

  // ---- 2 · Your stages ----
  // rows: the records in the order of their numbers; draft: the open one (id '' : a new one, after the others)
  function stagesHtml(rows: readonly Rec[], draft: Draft | null): string {
    const open = (d: Draft, n: number, old: Rec | null) => {
      const s = stageOfDraft(d, old, n),
        loop = d.type === 'lapLoop' || d.type === 'crossover',
        cfg = Stage.cfgFor(s);
      const beams = Src.beams(s).map(b => Src.roleName(b).toLowerCase()); // prettier-ignore
      return `<div class="wz-str open" style="--c:${esc(d.colour)}" data-open="${esc(d.id || 'new')}"><header>${tile(n, d.colour)}<b data-wzname-of>${esc(d.name || `Stage ${n}`)}</b><span class="hint">${old ? 'being changed' : 'being added'}</span><span class="sp"></span><button type="button" class="btn sm ghost" data-wz="undraft">${old ? 'Leave as it was' : 'Do not add it'}</button><button type="button" class="btn sm" data-wz="keep">Done</button></header><div class="in">
<div class="wz-row"><label class="wz-ctl wide"><span>Name</span><input type="text" maxlength="60" data-wzf="name" value="${esc(d.name)}" placeholder="Stage ${n}"></label><div class="wz-ctl"><span>Surface</span>${seg('surface', Object.entries(SURFACE), d.surface, 'Surface')}</div><div class="wz-ctl"><span>Colour</span><span class="wz-cols">${Src.COLOURS.map((c, i) => `<button type="button" style="--c:${c}" data-wz="set" data-key="colour" data-v="${c}" aria-pressed="${c === d.colour.toLowerCase()}" aria-label="Colour ${i + 1}"></button>`).join('')}</span></div></div>
<div class="wz-ctl"><span>Type</span><div class="wz-tiles">${TYPES.map(([v, t, sub, pic]) => `<button type="button" class="wz-tile" data-wz="set" data-key="type" data-v="${v}" aria-pressed="${v === d.type}"><svg viewBox="0 0 120 46" aria-hidden="true">${pic}</svg><b>${t}</b><small>${sub}</small></button>`).join('')}</div></div>
<div class="wz-row"><div class="wz-ctl"><span>${d.type === 'crossover' ? 'Length of one lane' : loop ? 'Length of a lap' : 'Length'}</span>${stepper('lengthM', d.lengthM || '', 0.1, 'Length', 'm')}</div>${loop ? `<div class="wz-ctl"><span>${d.type === 'crossover' ? 'Double laps' : 'Laps'}</span>${stepper('laps', d.laps, 1, 'Laps')}</div>` : ''}${d.type === 'crossover' ? '' : `<div class="wz-ctl"><span>Splits</span><span class="wz-with">${stepper('splits', d.splits, 1, 'Splits')}<small>extra beams on the way</small></span></div>`}<div class="wz-ctl"><span>Start</span>${seg('start', START, d.start, 'Start')}</div><div class="wz-ctl"><span>Max time</span>${stepper('maxSec', d.maxSec, 10, 'Max time', 's')}</div></div>
<div class="wz-fig">${figure(s)}<p class="hint">Beams this stage needs: <b>${esc(beams.join(', '))}</b>${cfg.run.startType === 'standing' ? ' · start lights on the screen, or on your board' : ''}.${s.splits ? ' Splits can be anywhere: you only set their order.' : ''} ${d.lengthM ? '' : 'With a length the app also shows speeds and distances.'}</p></div></div></div>`; // prettier-ignore
    };
    const list = rows.map((r, i) =>
      draft && draft.id === r.id
        ? open(draft, i + 1, r)
        : `<div class="wz-str" style="--c:${esc(Src.colourOf(Records.stageOf(r, i + 1)))}">${tile(i + 1, Src.colourOf(Records.stageOf(r, i + 1)))}<div><b>${esc(r.name || `Stage ${i + 1}`)}</b><small>${esc(stageLine(r, i + 1))}</small></div><span class="wz-pill ok"><i></i>Done</span><button type="button" class="btn sm ghost" data-wz="edit" data-id="${esc(r.id)}">Edit</button></div>`
    );
    if (draft && !draft.id) list.push(open(draft, rows.length + 1, null));
    return `<h2>Your stages</h2><p class="wz-lead">A stage is one track in your hall. <b>Add every stage you run on a rally night</b>; they can all run at the same time. Just one track at home? Add that one. You can change any of it later in Database › Stages.</p><div class="wz-stl">${list.join('')}${draft && !draft.id ? '' : `<button type="button" class="wz-add" data-wz="add">${ico('plus')}<b>Add a stage</b><span class="hint">${count(rows.length, 'stage')} so far · the default rulebook gives it a max time of ${usual(MAX_PATH)} s and a standing start</span></button>`}</div>`; // prettier-ignore
  }

  // ---- 3 · Drivers ----
  /** boxes: how many empty rows */
  const driversHtml = (drivers: readonly Rec[], boxes: number) => `<h2>Drivers</h2><p class="wz-lead">One name per box. Mark the juniors for their own award. A picture is optional; nicknames and more can follow in Database › Drivers.</p>${drivers.length ? `<div class="wz-sub">Already here · ${count(drivers.length, 'driver')}</div><div class="wz-chips">${drivers.map(d => `<span class="wz-chip">${d.avatar ? `<img src="${esc(d.avatar)}" alt="">` : ico('driver', 15)}<b>${esc(Records.driverName(d))}</b><button type="button" class="wz-jun" data-wz="junior" data-id="${esc(d.id)}" aria-pressed="${d.junior === 'yes'}">Junior</button></span>`).join('')}</div>` : ''}<div class="wz-sub">${drivers.length ? 'Add more' : 'Who drives?'}</div><div class="wz-names">${Array.from({ length: boxes }, (_, i) => `<div class="wz-name" data-wzrow="${i}"><label class="wz-pic" title="A picture (optional)">${ico('driver', 18)}<input type="file" accept="image/*" data-wzpic="${i}" aria-label="Picture of driver ${drivers.length + i + 1}"></label><input type="text" maxlength="40" data-wzname aria-label="Name of driver ${drivers.length + i + 1}" placeholder="Driver ${drivers.length + i + 1}"><label class="wz-junbox"><input type="checkbox" data-wzjunior> Junior</label></div>`).join('')}</div><button type="button" class="btn sm ghost" data-wz="morenames">Add another driver</button>`; // prettier-ignore

  // ---- 4 · Cars & classes ----
  /** the cars of the drivers without what was deleted meanwhile */
  function pairsOf(raw: unknown, drivers: readonly Rec[], cars: readonly Rec[], classes: readonly Rec[]): SF.DriverCars {
    const out: SF.DriverCars = {},
      has = (l: readonly Rec[], id: unknown) => l.some(x => x.id === id);
    for (const [d, by] of Object.entries((raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>)) {
      if (!has(drivers, d) || !by || typeof by !== 'object') continue;
      const mine = Object.entries(by).filter(([k, c]) => has(classes, k) && has(cars, c)) as [string, string][];
      if (mine.length) out[d] = Object.fromEntries(mine);
    }
    return out;
  }
  const FIELD: Record<string, (v: unknown) => string> = {
    firstRallied: v => `first rallied in ${v}`,
    rearAxleMm: v => `rear axle ${v} mm`,
    motorInline: () => 'motor not inline',
    motorInlineOrAngled: () => 'motor not inline or angled',
    noMagnet: () => 'has a magnet',
    rtr: () => 'ready to run'
  };
  /** why a car is outside a class: '' when it fits (or is not known) */
  const outside = (car: Rec, cls: Rec) =>
    Ev.eligible(Records.carOf(car), Records.classOf(cls))
      .failed.map(f =>
        f.op === '='
          ? (FIELD[f.field] || (() => f.field))(f.value)
          : `${(FIELD[f.field] || (v => `${f.field} ${v}`))(f.value)}, the class allows ${Array.isArray(f.limit) ? f.limit.join('–') : `${{ '<': 'before', '<=': 'up to', '>': 'after', '>=': 'from' }[f.op as '<'] || ''} ${f.limit}`}`
      ) // prettier-ignore
      .join(' · ');
  function yearsOf(c: Rec): string {
    if (c.yearFrom && c.yearTo) return `First rallied ${c.yearFrom}–${c.yearTo}`;
    return c.yearTo ? `First rallied before ${Number(c.yearTo) + 1}` : c.yearFrom ? `First rallied ${c.yearFrom} or later` : 'Any year';
  }
  function carsHtml(drivers: readonly Rec[], cars: readonly Rec[], classes: readonly Rec[], pairs: SF.DriverCars): string {
    const badge = (c: Rec) => `<span class="wz-kl" style="--k:${esc(c.color || '#63b9db')}">${esc(c.name)}</span>`;
    const cell = (d: Rec, c: Rec) => {
      const car = cars.find(x => x.id === pairs[d.id]?.[c.id]),
        at = `data-wz="car" data-driver="${esc(d.id)}" data-class="${esc(c.id)}"`;
      if (!car) return `<button type="button" class="wz-car add" ${at} aria-label="Add a ${esc(c.name)} car for ${esc(Records.driverName(d))}">+ Add</button>`; // prettier-ignore
      const why = outside(car, c),
        others = drivers.filter(x => x.id !== d.id && Object.values(pairs[x.id] || {}).includes(car.id));
      return `<button type="button" class="wz-car${why ? ' warn' : ''}" ${at} title="${esc([why && `Outside this class: ${why}`, others.length && `Shared with ${others.map(x => Records.driverName(x)).join(', ')}`].filter(Boolean).join(' · '))}">${ico(why ? 'alert' : 'car', 14)}<span>${esc(Records.carName(car))}</span>${car.rtr === 'yes' ? '<em>RTR</em>' : ''}${others.length ? '<small>shared</small>' : ''}</button>`; // prettier-ignore
    };
    const given = drivers.reduce((n, d) => n + Object.keys(pairs[d.id] || {}).length, 0);
    return `<h2>Cars and classes</h2><p class="wz-lead">Rally cars run in <b>classes by era</b>. ${classes.length ? 'These come with the default rulebook; rename, add or remove them later in Database › Classes.' : 'There are no classes yet; add them in Database › Classes.'}</p><div class="wz-kcards">${classes.map(c => `<div class="wz-kcard" style="--k:${esc(c.color || '#63b9db')}"><b>${esc(c.name)}</b>${esc(yearsOf(c))}${c.rearAxleMax ? `<dl><dt>Max rear axle</dt><dd>${esc(c.rearAxleMax)} mm</dd></dl>` : ''}</div>`).join('')}</div>${
      drivers.length && classes.length
        ? `<div class="wz-sub">A car per class, per driver · ${count(drivers.length, 'driver')} · ${count(given, 'car')} so far</div><div class="wz-scroll"><table class="wz-ent"><thead><tr><th>Driver</th>${classes.map(c => `<th>${badge(c)}</th>`).join('')}</tr></thead><tbody>${drivers.map(d => `<tr><td>${esc(Records.driverName(d))}${d.junior === 'yes' ? ' <small>junior</small>' : ''}</td>${classes.map(c => `<td>${cell(d, c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div><p class="hint">Optional, and you can leave it for later. Two drivers may share a car. <button type="button" class="wz-link" data-wz="page" data-tab="database" data-sub="slotcars">Browse the cars</button> in the Database.</p>`
        : `<p class="wz-note">${ico('users')}<span>${drivers.length ? 'A car belongs to a class: add a class first.' : 'There are no drivers yet. Add them in step 3 and give them their cars here, or go on: the test run has a test driver.'}</span></p>` // prettier-ignore
    }`;
  }
  /** the window for one car: one of the cars there are, or a new one */
  function carDialogHtml(driver: Rec, cls: Rec, cars: readonly Rec[], now: Rec | null): string {
    const fit = cars.filter(c => !outside(c, cls)),
      other = cars.filter(c => outside(c, cls)),
      opt = (c: Rec) => `<option value="${esc(c.id)}"${c.id === now?.id ? ' selected' : ''}>${esc(Records.carName(c))}</option>`;
    return `<form method="dialog"><h3>${esc(cls.name)} car of ${esc(Records.driverName(driver))}</h3><div class="wz-dlgin">${cars.length ? `<label class="wz-ctl"><span>One of your cars</span><select id="wz-carpick"><option value="">A new car</option>${fit.map(opt).join('')}${other.length ? `<optgroup label="Outside this class">${other.map(opt).join('')}</optgroup>` : ''}</select></label>` : ''}<div id="wz-newcar"${now ? ' hidden' : ''}><label class="wz-ctl"><span>Make and model</span><input id="wz-cname" type="text" maxlength="60"></label><div class="wz-row"><label class="wz-ctl"><span>First rallied (year)</span><input id="wz-cyear" type="number" min="1900" max="2100" step="1"></label><label class="wz-ctl"><span>Rear axle, over the tyres (mm)</span><input id="wz-caxle" type="number" min="0" max="100" step="0.1"></label></div><label class="wz-check"><input id="wz-crtr" type="checkbox"> Ready to run (RTR), as it came out of the box</label><p class="hint">The year and the axle are optional: with them the app checks the class.</p></div><p class="wz-msg" id="wz-cmsg" role="status"></p></div><div class="row appdlg-buttons">${now ? '<button type="button" class="btn ghost" data-c="none">No car in this class</button>' : ''}<button type="button" class="btn" data-c="cancel">Cancel</button><button type="submit" class="btn primary" data-c="ok">Use this car</button></div></form>`; // prettier-ignore
  }

  // ---- 5 · Timing hardware, per stage ----
  const KEYS = 'keyboard',
    VIRTUAL = 'virtual';
  /** why a device cannot time a stage as it is: '' when it can */
  function cannot(d: SF.DeviceInstance, v: View): string {
    const no = Facts.cannot(d.facts, v.stage);
    if (no) return no;
    const start = v.source?.device === d.id && v.source.flying ? 'flying' : v.startType;
    return Facts.needsFlying(d.facts, start) ? `${d.name} needs a flying start (step 2)` : '';
  }
  function hardwareHtml(
    views: readonly View[],
    devices: readonly SF.DeviceInstance[],
    zips: readonly [string, string][],
    limits: readonly { title: string; text: string }[] = []
  ): string {
    const used = new Set(views.flatMap(v => (v.source ? [v.source.device] : []))),
      timers = devices.filter(d => d.id !== KEYS && d.id !== VIRTUAL && (d.connected || used.has(d.id))),
      cards = timers.map(d => `<div class="wz-dev${d.connected ? ' found' : ''}"><span class="ti">${Hw.ic(Hw.iconOf(d) === 'board' ? 'board' : 'box')}</span><b>${esc(d.name)}</b><small>${esc([d.about, d.detail].filter(Boolean).join(' · '))}</small><span class="wz-pill ${!d.connected ? 'bad' : d.status.state === 'ok' ? 'ok' : 'warn'}"><i></i>${esc(!d.connected ? 'Not connected' : d.status.state === 'ok' ? 'Connected' : d.status.text)}</span></div>`); // prettier-ignore
    const rows = views.map(v => {
      const dev = v.source?.device || KEYS,
        list = [...timers, ...devices.filter(d => d.id === VIRTUAL && dev === VIRTUAL)],
        why = list.map(d => cannot(d, v)),
        key = v.key || 'typed times',
        roles = !v.source || dev === KEYS ? `<span class="wz-role">${v.key ? `<b>${esc(key)}</b> is every beam` : 'typed times, no key'}</span>` : v.roles.map(r => `<span class="wz-role">${esc(r.label.toLowerCase())} <b>${esc(r.where || '–')}</b></span>`).join('') + (['lights', 'power', 'marshal'] as const).filter(k => v.source!.outputs?.[k]).map(k => `<span class="wz-role out">${k}</span>`).join(''), // prettier-ignore
        bad = v.source && v.issues.find(i => i.level === 'bad');
      return `<div class="wz-asr" style="--c:${esc(Src.colourOf(v.stage))}">${tile(v.stage.stage, Src.colourOf(v.stage))}<div class="nm"><b>${esc(v.stage.name)}</b><small>${esc(Src.describe(v.stage, v.startType))}</small></div><div class="roles">${roles}${bad ? `<span class="wz-bad">${esc(bad.text)} <button type="button" class="wz-link" data-wz="pins" data-id="${esc(v.stage.id)}">Choose its sensors</button></span>` : ''}${list.map((d, i) => (why[i] && d.id !== dev ? `<span class="wz-why">${esc(why[i])}</span>` : '')).join('')}</div><span class="wz-seg" role="group" aria-label="What times ${esc(v.stage.name)}">${list.map((d, i) => `<button type="button" data-wz="source" data-id="${esc(v.stage.id)}" data-v="${esc(d.id)}" aria-pressed="${d.id === dev}"${why[i] && d.id !== dev ? ` disabled title="${esc(why[i])}"` : ''}>${esc(d.id === VIRTUAL ? 'Virtual hall' : d.name)}</button>`).join('')}<button type="button" data-wz="source" data-id="${esc(v.stage.id)}" data-v="${KEYS}" aria-pressed="${dev === KEYS}">Keys</button></span></div>`; // prettier-ignore
    });
    const how: [string, string, string][] = [
      ['Put the sketch on each board', 'A zip per board with the steps for the Arduino IDE and your pin map in it.', zips.map(([id, name]) => `<button type="button" class="btn sm ghost" data-wz="zip" data-v="${esc(id)}">${esc(name)}</button>`).join('')], // prettier-ignore
      ['Wire beams, lights and relays', 'Every part with its pin, per stage, with a drawing for each board.', '<button type="button" class="btn sm ghost" data-wz="wiring">Open the wiring guide</button>'], // prettier-ignore
      ['Plug in USB', 'The app reads the ID of each board, so a board keeps its stages when its port changes.', '']
    ];
    return `<h2>What times your stages?</h2><p class="wz-lead">A board, a lap counter, or <b>only the keyboard</b>: a key per stage works for everything and needs no hardware. One board can time several stages, and you can plug in several boards. Change it later in App Settings › Timing Hardware.</p><div class="wz-sub">Found on this computer</div><div class="wz-devs">${cards.join('')}<div class="wz-dev add"><span class="ti">${Hw.ic('usb')}</span><b>${timers.length ? 'Another device' : 'A board or a lap counter'}</b><small>Plug it in, then choose its port.</small><button type="button" class="btn sm ghost" data-wz="port">Choose a port…</button></div></div><div class="wz-sub">Each stage</div>${views.length ? `<div class="wz-asg">${rows.join('')}</div>` : `<p class="wz-note">${ico('pin')}<span>There are no stages yet. <button type="button" class="wz-link" data-wz="step" data-n="1">Add a stage</button> first.</span></p>`}<p class="wz-note">${Hw.ic('keyboard')}<span><b>Keyboard backup</b> for every stage: its key takes over when a sensor or a board fails, and you can always type a time from a stopwatch.</span></p>${limits.length ? `<div class="wz-note">${Hw.ic('info')}<span><b>What your timing does not do</b><ul>${limits.map(l => `<li><b>${esc(l.title)}.</b> ${esc(l.text)}</li>`).join('')}</ul></span></div>` : ''}<div class="wz-how">${how.map(([t, s, b], i) => `<div><i>${i + 1}</i><b>${t}</b><span>${s}</span>${b ? `<span class="bts">${b}</span>` : ''}</div>`).join('')}</div>`; // prettier-ignore
  }

  // ---- 6 · Sensor check: the sensor test of App Settings (stagehwview.ts) comes in #wz-sensors ----
  const byKeys = (views: readonly View[]) => views.every(v => !v.source || v.source.device === KEYS);
  function sensorsHtml(views: readonly View[]): string {
    if (!views.length) return `<h2>Sensor check</h2><p class="wz-note">${ico('pin')}<span>There are no stages to check yet. <button type="button" class="wz-link" data-wz="step" data-n="1">Add a stage</button> first.</span></p>`; // prettier-ignore
    return byKeys(views)
      ? `<h2>Your keys</h2><p class="wz-lead">Every stage is timed by its own key: press it when the car passes. <b>Try them here</b>: one key is every beam of its stage in turn.</p><div id="wz-sensors"></div>`
      : `<h2>Check every stage</h2><p class="wz-lead">Roll a car <b>slowly by hand</b> through the stage, from before the start to past the finish. Every sensor lights up in its turn; two that are swapped are found and put right in one click.</p><div id="wz-sensors"></div>`; // prettier-ignore
  }
  /** what is left to check, for beside Next */
  function leftToCheck(views: readonly View[]): string {
    const left = views.filter(v => v.source && v.source.device !== VIRTUAL && !v.source.tested).map(v => v.stage.stage);
    return !views.length || !left.length ? '' : `${left.length > 1 ? 'Stages' : 'Stage'} ${Src.numbers(left)} to check`;
  }

  // ---- 7 · Live screens and the commentary ----
  /** own: an Audio Set of the person himself that the hall uses already */
  function screensHtml(preset: string, own: string, quote: string, p: SF.GuideScreens): string {
    const pick = (attr: string, value: string, list: [string, string][], name: string) =>
      `<select ${attr} aria-label="${esc(name)}">${list.map(([v, t]) => `<option value="${esc(v)}"${v === value ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>`; // prettier-ignore
    const size = (d: SF.LiveDisplay | null) => (d ? ` · ${num(`${d.w} × ${d.h}`)}` : '');
    const card = (c: SF.GuideScreenCard) => {
      const key = esc(c.key),
        what = c.display ? `${esc(c.display.name)}${size(c.display)}` : 'A window on this computer';
      return `<div class="wz-scr" data-wzcard="${key}"><header>${ico('monitor')}<div><b>${c.display ? `Screen ${c.display.no}` : 'No second monitor yet'}</b><small>${what}</small></div>${c.on ? '<span class="wz-pill ok">Open</span>' : ''}</header><div class="wz-mon" data-wzmon="${key}"></div>${pick(`data-wzlayout="${key}"`, c.layout, p.layouts, 'What this screen shows')}${c.needsStage ? pick(`data-wzstage="${key}"`, String(c.stage ?? ''), [...(c.stage === null ? [['', 'Pick a stage'] as [string, string]] : []), ...p.stages.map((s): [string, string] => [String(s.stage), `Stage ${s.stage} · ${s.name}`])], 'The stage of this screen') : ''}<div class="wz-scrb">${c.on ? `<button type="button" class="btn sm" data-wz="scrclose" data-key="${key}">Close it</button>` : `<button type="button" class="btn sm" data-wz="scropen" data-key="${key}">${c.display ? 'Open it there' : 'Open it in a window'}</button>`}</div>${c.display ? '' : '<small>Plug in a TV or a monitor, and it gets a card here by itself.</small>'}</div>`; // prettier-ignore
    };
    const main = `<div class="wz-scr"><header>${ico('laptop')}<div><b>Main window</b><small>${p.main ? esc(p.main.name) : 'This computer'}${size(p.main)}</small></div></header><div class="wz-mon" data-wzmon="main"></div><b class="wz-scrw">Hall Control</b><small>The Director's window. It is always there.</small>${p.cards.some(c => c.display) ? '<div class="wz-scrb"><button type="button" class="btn sm ghost" data-wz="scrwhich">Identify all</button></div>' : ''}</div>`,
      phones = `<div class="wz-scr"><header>${ico('phone')}<div><b>Phones &amp; tablets</b><small>On your Wi-Fi · view only</small></div>${p.net.on ? '<span class="wz-pill ok">On</span>' : ''}</header>${p.net.on ? `${p.net.svg ? `<div class="wz-qr">${p.net.svg}</div>` : ''}<b class="wz-scrw num">${esc(p.net.address || 'No Wi-Fi or network was found.')}</b><small>Scan it with a phone on the same Wi-Fi. No app to install.</small>` : `${p.net.error ? `<small class="wz-bad">${esc(p.net.error)}</small>` : ''}<small>Everyone follows a car, the hall or the standings in the browser. Sharing is off until you switch it on. Windows may ask to allow it: choose private networks.</small>`}<div class="wz-scrb"><button type="button" class="btn sm${p.net.on ? ' ghost' : ''}" data-wz="share" data-v="${p.net.on ? '' : 'on'}">${p.net.on ? 'Switch it off' : 'Share on my network'}</button></div><small>${p.net.password ? 'The Director page asks for the password.' : 'The Director page stays closed until you set a password.'}</small></div>`; // prettier-ignore
    return `<h2>Your live screens</h2><p class="wz-lead">One computer runs every screen. <b>Choose a layout for each screen</b> the app found and open it. Until a rally is open, it shows the name of the app. Change or add screens later with <b>Live Screens</b> in the main bar.</p><div class="wz-scrs">${main}${p.cards.map(card).join('')}${phones}</div><div class="wz-voice">${ico('say')}<b>Commentary</b><span class="wz-seg" role="group" aria-label="Commentary">${PRESETS.map(([n, t]) => `<button type="button" data-wz="voice" data-v="${n}" aria-pressed="${!own && n === preset}" title="${esc(t)}">${n}</button>`).join('')}${own ? `<button type="button" data-wz="voice" data-v="" aria-pressed="true">${esc(own)}</button>` : ''}</span><button type="button" class="btn sm ghost" data-wz="hear"${preset === 'Off' ? ' disabled' : ''}>Hear it</button><q>${esc(quote)}</q></div><p class="hint">How much the voice says on a rally night. Every call, the voice and the volume can be changed in Customization › Audio Sets; Hall Control has a button that turns it off.</p>`;
  }

  // ---- 8 · Test run ----
  const WORD: Partial<Record<SF.RallyDeskState, string>> = { Idle: 'Free', CarCalled: 'Called', Ready: 'Ready', Countdown: 'Lights', JumpStart: 'Jump start', Running: 'Running' }; // prettier-ignore
  const time = (us: number | null, how: SF.RallyShow) => (us === null ? '–' : Units.fmtStage(us, how));
  // what the person has to do now
  function todo(x: SF.GuideStageNow, virtual: boolean): string {
    if (x.say) return x.say;
    if (virtual) return x.state === 'Idle' ? 'An imaginary car drives it.' : x.laps > 1 && x.state === 'Running' ? `Lap ${Math.max(1, x.lap)} of ${x.laps}` : ''; // prettier-ignore
    const key = x.source?.byHand ? x.source.key : '';
    switch (x.state) {
      case 'Idle':
        return x.startType === 'flying'
          ? 'Put a car on the track, then press Start.'
          : 'Put a car behind the start line, then press Start.';
      case 'Ready':
        return key
          ? `Drive, and press ${key} each time the car passes the line.`
          : 'Drive over the line: the first crossing starts the clock.';
      case 'Countdown':
        return 'Wait for the green.';
      case 'Running':
        return [x.lap && x.laps > 1 ? `Lap ${Math.max(1, x.lap)} of ${x.laps}` : 'Go!', key && `press ${key} at every beam`].filter(Boolean).join(' · '); // prettier-ignore
      default:
        return '';
    }
  }
  function ticketHtml(
    t: SF.GuideTicket,
    s: SF.RallyStage,
    o: { start: Draft['start']; how: SF.RallyShow; cls?: string; rank: { pos: number; of: number; gapUs: number } }
  ): string {
    // prettier-ignore
    const at = new Date(t.wall),
      clock = [at.getHours(), at.getMinutes(), at.getSeconds()].map(n => String(n).padStart(2, '0')).join(':'),
      r = o.rank,
      ends = ['th', 'st', 'nd', 'rd'][r.pos % 100 > 10 && r.pos % 100 < 14 ? 0 : r.pos % 10] || 'th';
    return `<div class="wz-tk"><header>${tile(t.stage, Src.colourOf(s), true)}<b>${esc(s.name)}</b><span>${esc([Src.describe(s, o.start), s.lengthM ? `${s.lengthM} m` : '', t.virtual ? 'virtual hall' : 'test run'].filter(Boolean).join(' · '))}</span>${num(clock)}</header><div class="who"><b>${esc(t.entry.driverName)}</b><small>${esc([t.entry.carName, o.cls].filter(Boolean).join(' · '))}</small><span class="lab">Stage time</span><span class="big">${esc(time(t.us, o.how))}</span></div>${t.points.map(p => `<div><span class="lab">${esc(p.label)}</span><dl><dt>Time</dt><dd>${esc(time(p.us, o.how))}</dd><dt>${s.startFinish ? 'Section' : 'Lap'}</dt><dd>${esc(time(p.partUs, o.how))}</dd></dl></div>`).join('')}<footer>${r.of > 1 ? `<b>Would rank ${r.pos}${ends}</b>${r.gapUs ? num('+' + time(r.gapUs, o.how)) : ''}<span class="hint">of ${r.of} test runs on this stage</span>` : '<b>First time on this stage</b><span class="hint">run another to see how it ranks</span>'}</footer></div>`; // prettier-ignore
  }
  function runHtml(o: SF.GuideRunPage): string {
    const demo = `<div class="wz-demo">${ico('flag')}<div><b>A whole rally night, without hardware</b><small>The demo rally: 22 cars, 5 stages and 4 groups on the virtual hall.</small></div><button type="button" class="btn sm" data-wz="demo">Open the demo rally</button>${o.demos ? `<button type="button" class="btn sm ghost" data-wz="undemo">Delete ${o.demos > 1 ? 'the demo rallies' : 'the demo rally'}</button>` : ''}</div>`; // prettier-ignore
    if (o.open) return `<h2>Your first timed runs</h2><p class="wz-note">${ico('alert')}<span><b>${esc(o.open)} is open in Hall Control.</b> The test run needs the stages for itself: leave the rally first.</span><button type="button" class="btn sm" data-wz="hall">Open Hall Control</button></p>`; // prettier-ignore
    if (!o.stages.length) return `<h2>Your first timed runs</h2><p class="wz-note">${ico('pin')}<span>There are no stages yet. <button type="button" class="wz-link" data-wz="step" data-n="1">Add a stage</button>, or look at the demo rally.</span></p>${demo}`; // prettier-ignore
    const cards = o.stages.map(({ stage: s, now: x }) => {
      const c = Src.colourOf(s),
        free = x.state === 'Idle',
        on = ['Running', 'Countdown', 'Ready'].includes(x.state);
      return `<div class="wz-rs${x.best !== null ? ' timed' : ''}" style="--c:${esc(c)}"><header>${tile(s.stage, c, true)}<b>${esc(s.name)}</b><small>${esc(o.virtual ? 'Virtual hall' : x.source?.byHand ? `Key ${x.source.key || '–'}` : x.source?.name || '')}</small></header><div class="big">${esc(time(x.state === 'Running' ? x.clockUs || 0 : x.best, o.how))}</div><div class="st">${x.state === 'Countdown' ? `<span class="wz-lamps">${Array.from({ length: x.of }, (_, i) => `<i${i < x.reds ? ' class="on"' : ''}></i>`).join('')}</span>` : `<span class="wz-word ${x.state}">${x.best !== null && free ? '✓ timed' : esc(WORD[x.state] || x.state)}</span>`}<span>${esc(x.entry && on ? x.entry.driverName : '')}</span></div><p>${esc(todo(x, o.virtual))}</p><div class="bts">${free ? `<button type="button" class="btn sm" data-wz="go" data-n="${s.stage}">${x.best === null ? 'Start' : 'Run another'}</button>` : `${!o.virtual && x.source?.byHand && on && x.state !== 'Countdown' ? `<button type="button" class="btn sm primary" data-wz="key" data-n="${s.stage}">Car passes${x.source.key ? ` (${esc(x.source.key)})` : ''}</button>` : ''}<button type="button" class="btn sm ghost" data-wz="cancel" data-n="${s.stage}">Stop</button>`}</div></div>`; // prettier-ignore
    });
    return `<h2>Your first timed runs</h2><p class="wz-lead">${o.done ? '<b>Every stage times.</b> Finish the guide, or run some more.' : 'One run on every stage. The lights above turn green when each stage has a time.'} These runs are a test: nothing is kept as a result.</p><div class="wz-runbar"><span class="wz-seg" role="group" aria-label="Which cars"><button type="button" data-wz="cars" data-v="virtual" aria-pressed="${o.virtual}">Virtual hall</button><button type="button" data-wz="cars" data-v="own" aria-pressed="${!o.virtual}">${o.keys ? 'My keys' : 'My hardware'}</button></span><span class="hint">${o.virtual ? 'Imaginary cars on your own stages.' : 'Your own cars, timed as you chose in step 5.'}</span><span class="sp"></span>${o.virtual ? `<label class="wz-check"><input type="checkbox" data-wzfast${o.fast ? ' checked' : ''}> Four times as fast</label><button type="button" class="btn${o.done ? '' : ' primary'}" data-wz="goall">Run every stage</button>` : ''}</div>${o.ticket || ''}<div class="wz-runs">${cards.join('')}</div>${demo}`; // prettier-ignore
  }
  /** the ticket as a picture to keep (1080 × 1350, the size main.ts makes) */
  const ticketPage = (ticket: string) => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Stage ticket</title><style>/*SF-PDF-FONTS*/
*{box-sizing:border-box;margin:0;padding:0}html,body{width:1080px;height:1350px;overflow:hidden;background:#12151a;color:#f2f2f2;font:32px/1.35 'Segoe UI',system-ui,sans-serif}
body{display:flex;flex-direction:column;justify-content:center;padding:60px}.wz-tk{display:grid;grid-template-columns:1fr 1fr;border:2px solid #38414d;border-radius:28px;overflow:hidden;background:#1a1f26}.wz-tk>div{padding:26px 34px;border-top:2px dashed #38414d}.wz-tk>header{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:8px 22px;align-items:center;padding:34px;color:#aeb9c9}.wz-tk>header b{font:italic 700 60px/1 'SF Barlow Condensed','SF Barlow',sans-serif;text-transform:uppercase;color:#f2f2f2}
.wz-sg{display:grid;place-items:center;width:64px;height:64px;border-radius:14px;background:var(--c);color:#0e1216;font:italic 700 44px/1 'SF Barlow Condensed','SF Barlow',sans-serif}.who{grid-column:1/-1;display:grid;gap:4px}.who>b{font:italic 700 56px/1 'SF Barlow Condensed','SF Barlow',sans-serif;text-transform:uppercase}.who small,.hint,dt{color:#aeb9c9;font-size:30px}.lab{font-weight:700;font-size:22px;letter-spacing:.12em;text-transform:uppercase;color:#aeb9c9}
.big{font:600 130px/1.05 'SF Roboto Mono',Consolas,monospace}dl{display:grid;grid-template-columns:auto auto;justify-content:space-between}dd{font-family:'SF Roboto Mono',Consolas,monospace;text-align:right}.wz-tk>footer{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:8px 20px;align-items:center;padding:28px 34px;border-top:2px dashed #38414d}.wz-tk>footer b{font:italic 700 44px/1 'SF Barlow Condensed','SF Barlow',sans-serif;text-transform:uppercase}p{margin-top:30px;text-align:center;letter-spacing:.2em;font-size:24px;color:#aeb9c9}</style></head><body>${ticket}<p>SLOTFORGE RALLY · EVERY STAGE COUNTS</p></body></html>`; // prettier-ignore

  const api = { esc, STEPS, VERSION, PRESETS, KEYS, VIRTUAL, shouldShow, progressOf, namesOf, draftOf, change, recordOf, stageLine, figure, head, foot, welcomeHtml, stagesHtml, driversHtml, pairsOf, outside, carsHtml, carDialogHtml, cannot, hardwareHtml, byKeys, sensorsHtml, leftToCheck, screensHtml, todo, ticketHtml, runHtml, ticketPage }; // prettier-ignore
  root.SetupGuide = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var SetupGuide: typeof SetupGuideLib;
