// The commentary of a rally (SlotForge Rally): which calls there are, and when each is said. The words, the voice, the recordings and the queue are those of
// an Audio Set (sound.ts, announcer.ts). A commentator hears the notices of the hall (hear) and looks at the
// rally frame (look) for what no notice says: a split, a new leader, a closed stage, the final results. With several stages at work a call says its stage,
// waits its turn, and is held while the lights of any stage count down. Each stage can have a speaker of its own, for sounds, recordings and the
// computer voice (voicefile.ts).
const RallyCallsLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const Say = () => (node ? require!('./sound.js') : root.Sound);
  const Ann = () => (node ? require!('./announcer.js') : root.Announcer);
  type Frame = SF.RallyFrame;
  type Vars = Record<string, string | number>;
  type Step = Omit<SF.AudioSampleStep, 'vars'> & { vars: Vars };
  const CALLS: readonly { id: string; lines: string[]; rank: number; defaultOn: boolean }[] = Ann().CALLS;

  const IDS = new Set(CALLS.map(x => x.id));
  // who goes first (announcer.ts): 1 right away, 2 must be heard, 3 news, 4 an extra
  const RANKS = new Map(CALLS.map(x => [x.id, x.rank]));
  const rank = (id: string): number => RANKS.get(id) ?? 3;
  // news that is still true when the cars of a new slot have been called: what it is about ('' for news that gets old)
  const LASTING: Record<string, string> = { rleader: '', rhalf: '', rlastslot: '', rfirstcar: '', rclassleader: 'class', rtopthree: 'position', rstagedone: 'stage' }; // prettier-ignore
  const lasting = (id: string, vars: Record<string, unknown> | null | undefined): string =>
    id in LASTING ? `${id} ${LASTING[id] ? (vars?.[LASTING[id]] ?? '') : ''}` : '';
  // of one finish only the best news is said; when that call is off, the next one down
  const NEWS = ['rrecord', 'rfirsttime', 'rstagebest', 'rclassrecord', 'rclassbest', 'rpb', 'rclose', 'rtime'];

  // ---- the presets ----
  // (their names and words are in audiobooth.ts)
  const SIDE = ['rcall', 'rcallagain', 'rready', 'rjump', 'rmaxwarn', 'rmaxtime', 'rdnf', 'rrerun', 'rmarshal', 'rjumppen', 'rnodepart', 'rbeamheld', 'rnogreen', 'rmarshalgo', 'rprtime', 'rprghost', 'rprsplit', 'rprpb', 'rprjump', 'rprmax', 'rprstop']; // prettier-ignore
  const isOn = (name: string, id: string) => {
    if (name === 'Full commentary') return id !== 'rgo';
    return name === 'Stage-side only' ? SIDE.includes(id) : !!CALLS.find(x => x.id === id)?.defaultOn;
  };
  /** the rally calls of a set as a preset has them; its own sentences and recordings stay (sound.ts profile asks this) */
  function applyPreset(calls: Record<string, { on?: boolean }>, name: string) {
    for (const x of CALLS) if (calls[x.id]) calls[x.id].on = isOn(name, x.id);
  }

  // ---- the settings of a set for a rally ----
  const NUMBERS = { soonMin: [3, 0, 30], startMin: [10, 0, 120], closeSec: [0.2, 0, 5], stillSec: [4, 1, 60] } as const,
    num = (v: unknown, d: number, lo: number, hi: number) =>
      v === '' || v == null || !Number.isFinite(Number(v)) ? d : Math.max(lo, Math.min(hi, Number(v)));
  const clean = (raw: any): SF.RallyCallSettings => {
    // any: the set as saved or imported
    const r = raw && typeof raw === 'object' ? raw : {},
      speakers = r.speakers && typeof r.speakers === 'object' && !Array.isArray(r.speakers) ? r.speakers : {};
    return {
      prefix: ['auto', 'always', 'never'].includes(r.prefix) ? r.prefix : 'auto',
      quiet: r.quiet !== false,
      interrupt: r.interrupt !== false,
      ...(Object.fromEntries(Object.entries(NUMBERS).map(([k, [d, lo, hi]]) => [k, num(r[k], d, lo, hi)])) as Record<
        keyof typeof NUMBERS,
        number
      >),
      speakers: Object.fromEntries(Object.entries(speakers).filter(([k, v]) => /^\d{1,2}$/.test(k) && typeof v === 'string' && v).map(([k, v]) => [k, String(v).slice(0, 200)])) // prettier-ignore
    };
  };
  const defaultSet = (): SF.AudioSet => {
    const d = Say().profile(Say().defaultSet('Rally calls'), 'Quiet club night');
    return { ...d, id: 'rally-calls' };
  };

  // ---- the words ----
  const spokenTime = (us: number | null | undefined, dp = 2) => (us == null ? '' : Ann().speakTime(us / 1000, dp));
  const spokenGap = (us: number) => (us === 0 ? 'level' : `${Ann().speakGap(Math.abs(us) / 1000)} ${us < 0 ? 'faster' : 'slower'}`);
  const list = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
  function carVars(f: Frame, id: string | null | undefined, by: string): Vars {
    const x = id ? f.cars[id] : null;
    if (!x) return {};
    const said = (by === 'nickname' && x.nickname) || (by === 'callsign' && x.callsign) || x.name;
    return { no: x.no, driver: said, name: x.name, nickname: x.nickname || x.name, callsign: x.callsign || x.name, team: x.team || '', car: x.car, class: f.classes.find(k => k.id === x.classId)?.name || '' }; // prettier-ignore
  }
  // 'L2' is lap 2, 'L1 S2' is lap 1, split 2
  const spokenPoint = (label: string) =>
    label.replace(/\bL(\d+)/g, 'lap $1').replace(/ ?\bS(\d+)/g, (m, n) => `${m[0] === ' ' ? ', ' : ''}split ${n}`);
  const NTH: Record<number, string> = { 2: 'second', 3: 'third' };
  const stageVars = (s: SF.RallyFrameStage | null | undefined): Vars =>
    s ? { stage: s.stage, stagename: s.name, group: s.group || '' } : {};

  const RAIN = new Set(['wet', 'heavyRain']);
  const spokenName = (names: Record<string, SF.AudioName>, id: string | null | undefined, name: string): string => (node ? require!('./audiobooth.js') : root.AudioBooth).spoken(names, id, name); // prettier-ignore

  // ---- the commentator ----
  type Item = { id: string; vars: Vars; stage: number; atUs: number; facts: SF.SoundFacts; about: string; hand?: string };
  // The calls of the whole hall of which only the newest is true; every other one is about a car, a class or some stages.
  const ONE_OF_HALL = new Set(['rleader', 'rstandings', 'rdone', 'rfinal', 'rpodium', 'rslot', 'rfirstcar', 'rslotsoon', 'rlastslot', 'rbreak', 'rbreakover', 'rhalf', 'rlastrun', 'rsoon', 'rpowerstage']); // prettier-ignore
  type Options = {
    /** the rally now */
    frame: () => Frame | null;
    /** the Audio Set that speaks; without one the quiet standard set */
    set?: SF.AudioSet | null;
    on?: () => boolean;
    /** says a call: Sound.say (replaced in tests); gives null when the set does not say it */
    say?: (set: SF.AudioSet, id: string, vars: Vars, facts?: SF.SoundFacts) => unknown;
    /** the driver of an entry in the Database: for a name as the set says it, and for the lines that are for one driver */
    driverOf?: (entryId: string) => string | null | undefined;
    /** a moment for the ambient sounds: Sound.ambientFor (replaced in tests) */
    sound?: (set: SF.AudioSet, moment: string, vars: Vars, facts: SF.SoundFacts) => unknown;
  };
  // the states in which a car is under way on its stage
  const DRIVES = ['Practice', 'Countdown', 'JumpStart', 'Running'];
  const HOLD_US = 20 * 1000000; // (news that waited longer than this for the lights is old)
  const MOMENT_ONLY = new Set(['rgo', 'rmaxwarn', 'rbeamheld', 'rnogreen', 'rnodepart']); // (they must be heard, but are only true at that moment)
  const OF_A_CAR = new Set(['rnotrun', 'rpenalty', 'rpenaltyoff', 'rcorrected']); // (about a car that need not be on the desk)
  const ABOUT_NOW = new Set(['rcall', 'rcallagain', 'rnodepart', 'rmaxwarn']); // (looked at again when they had to wait)
  const BEAM_US = 10 * 1000000; // (a start beam that keeps being crossed is one call)
  function create(o: Options) {
    let set = o.set || defaultSet(),
      cfg = clean((set as { rally?: unknown }).rally),
      was: Frame | null = null,
      held: Item[] = [],
      begun = '', // the rally whose first car has gone
      pausing = 0, // the slot after which the break was told
      restAt = 0, // when it goes on after that break
      wallAt: number | null = null, // the time of day of the last look (a frame without news is the same object with a new clock)
      still: Record<string, string> = {}, // by desk: the car and attempt that was told that it is green
      beams: Record<string, number> = {}, // by desk: the last crossing before the start
      dark = new Set<string>(), // the countdowns that gave no green
      loops: Record<string, string> = {}; // what the background sounds were told last
    const outs: Record<string, number> = {}; // when a car was last told to be out
    const by = () => String(set.driverBy || 'name');
    // a car in words: its driver as this set says the name (written as it sounds, or the mark of a recording)
    const car = (f: Frame, id: string | null | undefined): Vars => {
      const v = carVars(f, id, by()),
        names = (set as { names?: Record<string, SF.AudioName> }).names;
      return id && v.driver && names && o.driverOf ? { ...v, driver: spokenName(names, o.driverOf(id), String(v.driver)) } : v;
    };
    // what the conditions of a line ask: who it is, the place in the rally, the time, the gap to the car in front
    function factsOf(f: Frame, id: string | null | undefined, us?: number): SF.SoundFacts {
      if (!id) return {};
      const rows = f.standings.overall.filter(r => r.pos !== null && !r.block),
        i = rows.findIndex(r => r.entryId === id),
        r = rows[i],
        up = rows[i - 1],
        place = r?.pos ?? undefined;
      return { driverId: o.driverOf?.(id) || '', ...(place ? { place } : {}), ...(us !== undefined ? { time: us / 1000 } : {}), ...(up && r.totalUs != null && up.totalUs != null ? { gap: (r.totalUs - up.totalUs) / 1000 } : {}) }; // prettier-ignore
    }
    // a moment for the ambient sounds: they do not wait for the lights, and play whether or not a call is said
    // (a stage with a speaker of its own has its sounds there too)
    function sound(moment: string, f: Frame, id?: string | null, stage = 0) {
      if (o.on && !o.on()) return;
      // (a car that is out can be told twice: by its desk or a notice, and by its damage)
      if (moment === 'out') {
        const was = outs[id || ''];
        if (was !== undefined && Math.abs(f.at.us - was) < 10000000) return;
        outs[id || ''] = f.at.us;
      }
      const v = id ? { ...carVars(f, id, by()) } : {},
        on = cfg.speakers[stage] ? ({ ...set, sink: cfg.speakers[stage] } as SF.AudioSet) : set;
      try {
        if (o.sound) o.sound(on, moment, v, factsOf(f, id));
        else if (!o.say) Say().ambientFor(on, moment, v, factsOf(f, id));
      } catch (e) {
        console.error('An ambient sound:', e); // (a sound problem never stops the rally)
      }
    }
    // the background sounds follow how it is now: the first look starts them, and so does another set, or the voice that comes on again
    function background(f: Frame) {
      if (o.on && !o.on()) return hush();
      const over = f.event.stamp === 'final',
        tell = (kind: string, now: string) => {
          if (loops[kind] !== now) sound((loops[kind] = now), f);
        };
      tell('road', over ? 'final' : desksOf(f).some(s => DRIVES.includes(s.state)) ? 'underway' : 'quiet');
      const slot = f.slot?.n || 1,
        sky = over ? [] : (f.game?.weather || []).map(w => w.slots[slot - 1]?.state).filter(Boolean);
      if (over || (!sky.length && !loops.wet)) return;
      tell('wet', sky.some(w => RAIN.has(w)) ? 'wet' : 'notwet');
      tell('dry', sky.length && sky.every(w => w === 'dry') ? 'dryall' : 'notdry');
    }
    function hush() {
      if (!Object.keys(loops).length) return;
      loops = {};
      if (!o.say) Say().ambientStop();
    }
    const dp = () => Number((set as { spokenDecimals?: number }).spokenDecimals) || 2;
    // (two cars on one stage: each lane by itself)
    const desksOf = (f: Frame) => f.stages.flatMap(s => s.lanes || [s]);
    const busy = (f: Frame) => desksOf(f).filter(s => !['Idle', 'Closed'].includes(s.state)).length;
    const deskKey = (s: { stage: number; lane?: number }) => `${s.stage}/${s.lane || ''}`,
      tryOf = (s: ReturnType<typeof desksOf>[number]) => `${deskKey(s)}/${s.run?.entryId}/${s.run?.attempt}`;
    // (a countdown whose green never came keeps nobody silent)
    const counting = (f: Frame) => desksOf(f).some(s => s.state === 'Countdown' && !dark.has(tryOf(s)));
    // a call of a stage says which one, unless its sentence does already
    function withStage(id: string, f: Frame, stage: number, vars: Vars): SF.AudioSet {
      const say = stage > 0 && (cfg.prefix === 'always' || (cfg.prefix === 'auto' && busy(f) > 1)),
        speaker = stage > 0 ? cfg.speakers[stage] : '',
        call = set.calls?.[id] || CALLS.filter(x => x.id === id).map(x => ({ on: x.defaultOn, lines: x.lines.map(text => ({ text, file: '' })) }))[0]; // prettier-ignore
      // (a championship per class has a leader in each)
      if (/^rchamp/.test(id) && vars.perClass) return { ...set, calls: { ...set.calls, [id]: { ...call, lines: (call?.lines || []).map((l: SF.AudioLine) => (l.text && !/\{class\}/.test(l.text) ? { ...l, text: `{class}: ${l.text}` } : l)) } } } as SF.AudioSet; // prettier-ignore
      const lines = say ? (call?.lines || []).map((l: SF.AudioLine) => (l.text && !/\{stage(name)?\}/.test(l.text) ? { ...l, text: `Stage {stage}. ${l.text}` } : l)) : call?.lines; // prettier-ignore
      return { ...set, ...(speaker ? { sink: speaker } : {}), calls: { ...set.calls, [id]: { ...call, lines } } } as SF.AudioSet;
    }
    // What a call is about, when several of its kind can be true at once: for the whole hall the car, the class or the stages; on a stage with two cars
    // the lane; and the part that broke.
    function aboutOf(id: string, vars: Vars, stage: number, f: Frame): string {
      if (stage > 0) {
        const lane = desksOf(f).find(s => s.stage === stage && s.lane && s.run && f.cars[s.run.entryId]?.no === vars.no)?.lane;
        return [lane || '', id === 'rdamage' ? vars.part : '', OF_A_CAR.has(id) ? vars.no : ''].join('|');
      }
      if (ONE_OF_HALL.has(id)) return '';
      if (id === 'raward') return String(vars.award ?? '');
      return /^rc(lass|hamp)/.test(id)
        ? String(vars.class ?? '')
        : [vars.no ?? vars.stages ?? '', id === 'rdamage' ? vars.part : ''].join('|');
    }
    /** hand: somebody asked for this call: it is said though it is switched off or was said just now, and with these words when the set has none for it */
    function tell(id: string, vars: Vars, stage: number, f: Frame, facts: SF.SoundFacts = {}, hand?: string): boolean {
      if (o.on && !o.on()) return false;
      if (cfg.quiet && counting(f)) {
        // (one call of a kind waits per stage, or per car or class of the hall: the newest)
        const about = aboutOf(id, vars, stage, f),
          old = held.find(x => x.id === id && x.stage === stage && x.about === about),
          asked = hand || (old?.vars.no === vars.no ? old?.hand : ''); // (what somebody asked for stays asked for)
        held = held.filter(x => x !== old);
        held.push({ id, vars, stage, atUs: f.at.us, facts, about, ...(asked ? { hand: asked } : {}) });
        return true;
      }
      const s = withStage(id, f, stage, vars),
        say = (what: SF.AudioSet) => !!(o.say ? o.say(what, id, vars, facts) : Say().say(what, id, vars, null, undefined, facts));
      if (!hand) return say(s);
      return say({ ...s, calls: { ...s.calls, [id]: { ...s.calls?.[id], on: true, cooldown: 0 } } } as SF.AudioSet) || words(hand, stage);
    }
    // a sentence of its own, on the speaker of its stage
    function words(text: string, stage = 0): boolean {
      if (!text || (o.on && !o.on())) return false;
      const speaker = cfg.speakers[stage],
        s = { ...set, ...(speaker ? { sink: speaker } : {}), calls: { ...set.calls, rstandings: { on: true, lines: [{ text: '{standings}', file: '' }] } } } as SF.AudioSet; // prettier-ignore
      return !!(o.say || Say().say)(s, 'rstandings', { standings: text });
    }
    const enabled = (id: string) => (set.calls?.[id] ? set.calls[id].on !== false : !!CALLS.find(x => x.id === id)?.defaultOn);

    // has another car a time on this stage? (one that did not come in has none)
    const timed = (f: Frame, stage: number, but?: string) => {
      const i = f.stages.findIndex(s => s.stage === stage);
      return Object.entries(f.cells).some(([id, row]) => id !== but && row[i]?.status === 'ok' && row[i]!.us !== null);
    };

    /** the notices of the hall, as they came together */
    function hear(notices: readonly SF.RallyNotice[]) {
      const f = o.frame();
      if (!f) return;
      const at = (n: SF.RallyNotice) => desksOf(f).find(s => s.stage === n.stage && !!n.entryId && s.run?.entryId === n.entryId) || f.stages.find(s => s.stage === n.stage), // prettier-ignore
        vars = (n: SF.RallyNotice): Vars => ({ ...stageVars(at(n)), ...car(f, n.entryId) });
      const ONE: Partial<Record<SF.RallyNotice['kind'], string>> = { called: 'rcall', calledAgain: 'rcallagain', practiceDone: 'rready', green: 'rgo', jumpStart: 'rjump', noGreen: 'rnogreen', beamHeld: 'rbeamheld', noisySensor: 'rsensor', maxTime: 'rmaxtime', rerunGiven: 'rrerun', marshalStop: 'rmarshal' }; // prettier-ignore
      const MOMENT: Partial<Record<SF.RallyNotice['kind'], string>> = { called: 'called', green: 'green', jumpStart: 'jump', maxTime: 'out', marshalStop: 'marshal', finished: 'finish', fastestOnStage: 'best' }; // prettier-ignore
      for (const n of notices) {
        const desk = at(n),
          // (a flying start has no lights: its clock starts at the line, long after a "Green!")
          dull = n.kind === 'green' && desk?.startType === 'flying';
        let id = dull ? undefined : ONE[n.kind];
        if (n.kind === 'noGreen' && desk && 'run' in desk) dark.add(tryOf(desk as ReturnType<typeof desksOf>[number]));
        if (n.kind === 'beamHeld') {
          const k = deskKey({ stage: n.stage, lane: n.lane }),
            before = beams[k];
          beams[k] = f.at.us;
          if (before !== undefined && f.at.us >= before && f.at.us - before < BEAM_US) id = undefined;
        }
        if (n.kind === 'jumpStart' && n.ledTo === 'penalty' && n.sec && enabled('rjumppen')) {
          tell('rjumppen', { ...vars(n), seconds: n.sec }, n.stage, f, factsOf(f, n.entryId));
          id = undefined;
        }
        if (n.kind === 'green') {
          // (a call for a car that drives already is no news)
          const gone = ['rcall', 'rcallagain', 'rnext'],
            no = n.entryId ? f.cars[n.entryId]?.no : undefined;
          held = held.filter(x => !(gone.includes(x.id) && x.vars.no === no && x.stage === n.stage));
          if (!o.say) Say().drop(gone, no, n.stage);
          if (begun !== f.event.id && !f.event.runs && !desksOf(f).some(s => s.run && s.run.entryId !== n.entryId && ['Running', 'Finished', 'MaxTime', 'DNF'].includes(s.state))) tell('rfirstcar', { event: f.event.name }, 0, f); // prettier-ignore
          begun = f.event.id;
        }
        if (n.kind === 'notCalled')
          for (const e of n.entryIds || []) tell('rnotrun', { ...stageVars(at(n)), ...car(f, e) }, n.stage, f, factsOf(f, e));
        if (id) tell(id, vars(n), n.stage, f, factsOf(f, n.entryId));
        const heard = dull ? undefined : MOMENT[n.kind];
        if (heard) sound(heard, f, n.entryId, n.stage);
        if (n.kind === 'called' && f.event.runsOf > 1 && f.event.runs === f.event.runsOf - 1)
          tell('rlastrun', vars(n), 0, f, factsOf(f, n.entryId));
        if (n.kind === 'called') {
          const next = at(n)?.next.find(x => x !== n.entryId);
          if (next && enabled('rnext')) tell('rnext', { ...stageVars(at(n)), ...car(f, next) }, n.stage, f, factsOf(f, next));
        }
        if (n.kind === 'maxTimeWarning') {
          const s = at(n),
            left = s?.run?.clock.startUs != null ? Math.round((s.run.clock.startUs + s.maxUs - f.at.us) / 1000000) : 0;
          if (left > 0) tell('rmaxwarn', { ...vars(n), seconds: left }, n.stage, f, factsOf(f, n.entryId));
        }
        if (n.kind === 'slotLate') {
          const min = at(n)?.lateMin;
          if (min) tell('rlate', { ...stageVars(at(n)), minutes: min }, n.stage, f);
        }
      }
      // a finish: one call, the best news of it
      for (const n of notices.filter(x => x.kind === 'finished' && x.us !== undefined)) {
        const same = (k: string) => notices.some(x => x.kind === k && x.stage === n.stage && x.entryId === n.entryId),
          s = at(n),
          r = s?.run?.entryId === n.entryId ? s?.run?.result : s?.last?.entryId === n.entryId ? s?.last : null;
        const true_: Record<string, boolean> = { rrecord: !!r?.record, rstagebest: same('fastestOnStage'), rclassbest: same('fastestInClass'), rpb: !!r?.pb, rtime: true, rfirsttime: same('fastestOnStage') && !timed(f, n.stage, n.entryId), rclassrecord: !!r?.classRecord, rclose: (n.gapUs ?? 0) > 0 && n.gapUs! <= cfg.closeSec * 1e6 }; // prettier-ignore
        if (r?.record && !same('fastestOnStage')) sound('best', f, n.entryId, n.stage);
        const id = NEWS.find(x => true_[x] && enabled(x));
        if (!id) continue;
        tell(id, { ...vars(n), time: spokenTime(n.us, dp()), ...(n.pos ? { position: n.pos } : {}), ...(n.classPos ? { classposition: n.classPos } : {}), ...(n.gapUs !== undefined ? { gap: id === 'rclose' ? Ann().speakGap(n.gapUs / 1000) : spokenGap(n.gapUs) } : {}) }, n.stage, f, factsOf(f, n.entryId, n.us)); // prettier-ignore
      }
      const moves = notices.filter(n => n.kind === 'slotStarted' && n.group);
      if (moves.length) sound('slot', f);
      if (moves.length) tell('rslot', { slot: moves[0].slot ?? f.slot?.n ?? '', groups: moves.map(n => `Group ${n.group} to stage ${n.stage}, ${at(n)?.name || ''}`).join('. ') }, 0, f); // prettier-ignore
      if (moves.length && f.slot && f.slot.of > 1 && (moves[0].slot ?? f.slot.n) === f.slot.of)
        tell('rlastslot', { slot: f.slot.of }, 0, f);
    }

    // the game systems (they are said when they are shown only, too: nothing here is about the time)
    const WEATHER: Record<string, string> = { dry: 'A dry road', damp: 'A damp road', wet: 'Rain', heavyRain: 'Heavy rain', lightSnow: 'Light snow', snow: 'Snow', fog: 'Fog' }; // prettier-ignore
    const weatherWord = (w: SF.RallyFrameWeather) => (w.fog && w.state === 'dry' ? 'Fog' : WEATHER[w.state] || w.text);
    function played(old: Frame, f: Frame) {
      const a = old.game,
        b = f.game;
      // (just switched on, or off: nothing is news)
      if (!a || !b) return;
      for (const [id, c] of Object.entries(b.cars)) {
        const p = a.cars[id];
        if (!p) continue;
        const now = desksOf(f).find(s => s.run?.entryId === id && s.state !== 'Idle')?.stage ?? 0,
          say = (call: string, stage: number, more: Vars = {}) => tell(call, { ...stageVars(f.stages.find(s => s.stage === stage)), ...car(f, id), ...more }, stage, f, factsOf(f, id)); // prettier-ignore
        if (c.puncture && c.puncture.stage !== p.puncture?.stage) {
          say('rpuncture', c.puncture.stage);
          sound('puncture', f, id);
        }
        if (c.fuel?.dry && p.fuel && !p.fuel.dry && c.fuel.l > 0) say('rfuellow', 0);
        if (c.tyres?.worn && p.tyres && !p.tyres.worn) say('rtyresworn', 0);
        if (p.damage?.out && !c.damage?.out) say('rback', 0);
        if (c.fuel && p.fuel?.dry && p.fuel.l > 0 && c.fuel.l === 0) {
          say('rdry', c.fuel.used?.stage ?? now);
          sound('dry', f, id);
        }
        const level = (part: string) => p.damage?.parts.find(x => x.part === part)?.level || 0,
          worse = (c.damage?.parts || []).filter(x => x.level > level(x.part));
        if (c.damage?.out && !p.damage?.out) {
          const broken = c.damage.parts.find(x => x.level >= 3);
          sound('out', f, id);
          if (broken) say('rbroken', now, { part: broken.name.toLowerCase() });
        } else if (worse.length) {
          sound('damage', f, id);
          for (const x of worse) say('rdamage', now, { part: x.name.toLowerCase() });
        }
        const s = c.service,
          was = p.service;
        if (s?.open && !(was?.open && was.loop === s.loop)) {
          say('rservice', 0);
          sound('service', f, id);
        }
        if (was?.open && !(s?.open && s.loop === was.loop)) {
          // (what was done, as the card said it)
          const done = s?.loop === was.loop ? s : was;
          if (done.min.fuel > 0) sound('refuelled', f, id);
          if (done.min.tyres > 0) sound('tyres', f, id);
          if (done.repairs.length) sound('repaired', f, id);
          sound('serviceend', f, id);
        }
        if (s && !s.open && was?.open && was.loop === s.loop)
          s.lateMin ? say('rservicelate', 0, { minutes: s.lateMin }) : say('rserviceout', 0);
      }
      const slotOf = (x: Frame) => x.slot?.n || 1,
        at = (x: Frame, stage: number, slot: number) => x.game!.weather.find(w => w.stage === stage)?.slots[slot - 1];
      for (const s of f.stages) {
        const v = stageVars(s),
          before = at(old, s.stage, slotOf(old)),
          now = at(f, s.stage, slotOf(f)),
          next = at(f, s.stage, slotOf(f) + 1),
          then = at(old, s.stage, slotOf(old) + 1);
        if (before && now && !RAIN.has(before.state) && RAIN.has(now.state)) sound('rain', f);
        if (before && now && before.text !== now.text) tell('rweather', { ...v, weather: weatherWord(now) }, s.stage, f);
        // (what comes next is said once: at the start of a slot, or when the Director changes it)
        if (now && next && next.text !== now.text && (slotOf(old) !== slotOf(f) || then?.text !== next.text))
          tell('rforecast', { ...v, weather: weatherWord(next) }, s.stage, f);
      }
    }

    // what only the clock brings, so also when nothing else changed since the look at `from`
    function clock(from: number, f: Frame) {
      const wall = f.at.wall,
        // (the computer may have slept: the minutes that are really left)
        minutesTo = (at: number) => Math.max(1, Math.round((at - wall) / 60000)),
        // (the moment came by between the two looks)
        passed = (at: number | null | undefined, min: number) => min > 0 && at != null && from < at - min * 60000 && wall >= at - min * 60000 && wall < at, // prettier-ignore
        slot = f.slot,
        idle = desksOf(f).every(s => ['Idle', 'Closed'].includes(s.state) && !s.next.length);
      if (slot && f.event.startWall === null && slot.n === 1 && passed(slot.startWall, cfg.startMin))
        tell('rsoon', { minutes: minutesTo(slot.startWall!) }, 0, f);
      if (slot && f.event.startWall !== null) {
        if (!idle && passed(slot.endWall, cfg.soonMin)) tell('rslotsoon', { minutes: minutesTo(slot.endWall!) }, 0, f);
        if (resting(f)) {
          restAt = slot.nextWall!;
          if (pausing !== slot.n) {
            pausing = slot.n;
            tell('rbreak', { clock: clockOf(restAt) }, 0, f);
          }
        }
        if (desksOf(f).every(s => ['Idle', 'Closed'].includes(s.state)) && passed(restAt, cfg.soonMin))
          tell('rbreakover', { minutes: minutesTo(restAt) }, 0, f);
      }
      for (const s of desksOf(f)) {
        const since = s.run?.clock.startUs;
        if (!s.run?.waits || s.held || since == null || f.at.us - since < cfg.stillSec * 1e6 || still[deskKey(s)] === tryOf(s)) continue;
        still[deskKey(s)] = tryOf(s);
        tell('rnodepart', { ...stageVars(s), ...car(f, s.run.entryId) }, s.stage, f, factsOf(f, s.run.entryId));
      }
    }
    // the hall is empty, and a break comes before the next slot
    const resting = (f: Frame) => !!f.slot?.pause && !!f.slot.nextWall && f.at.wall < f.slot.nextWall && f.event.runs > 0 && desksOf(f).every(s => ['Idle', 'Closed'].includes(s.state) && !s.next.length); // prettier-ignore
    // stages that are done or open again, and what the Director changed
    function planned(old: Frame, f: Frame, from: number) {
      // ("The next slot starts by itself": the hall is in the next slot at once, and that one starts after the break)
      if (f.slot && old.slot?.pause && f.slot.n > old.slot.n && pausing !== old.slot.n && f.slot.startWall! > f.at.wall + 60000) {
        [pausing, restAt] = [old.slot.n, f.slot.startWall!];
        tell('rbreak', { clock: clockOf(restAt) }, 0, f);
      }
      for (const s of f.stages) {
        const b = old.stages.find(x => x.stage === s.stage);
        if (!b) continue;
        if (b.state === 'Closed' && s.state !== 'Closed') tell('rreopened', stageVars(s), s.stage, f);
        if (s.best && s.of > 0 && s.runs >= s.of && b.runs < b.of && f.event.runs < f.event.runsOf)
          tell(
            'rstagedone',
            { ...stageVars(s), ...car(f, s.best.entryId), time: spokenTime(s.best.us, dp()) },
            s.stage,
            f,
            factsOf(f, s.best.entryId)
          );
      }
      for (const s of desksOf(f)) {
        const b = desksOf(old).find(x => x.stage === s.stage && x.lane === s.lane),
          who = s.run?.entryId;
        if (!who || b?.run?.entryId !== who) continue;
        if (b.held && !s.held && s.state === 'Running')
          tell('rmarshalgo', { ...stageVars(s), ...car(f, who) }, s.stage, f, factsOf(f, who));
      }
      // (what the Director did: the newest lines of the feed. One that came back in it because others went is not new)
      const known = new Set(old.feed.map(x => x.id)),
        now = new Set(f.feed.map(x => x.id)),
        // (one that is gone while older ones are still there was undone)
        oldest = f.feed.length ? f.feed[f.feed.length - 1].wall : Infinity,
        undone = old.feed.filter(x => !now.has(x.id) && (x.wall > oldest || f.feed.length < old.feed.length)).map(x => ({ ...x, kind: x.kind === 'penalty' && x.cost ? ('penaltyOff' as const) : x.kind === 'edit' ? x.kind : null })); // prettier-ignore
      for (const x of [...undone, ...f.feed.filter(x => !known.has(x.id) && x.wall >= from - 5000).reverse()]) {
        const s = f.stages.find(y => y.stage === x.stage),
          v = { ...stageVars(s), ...car(f, x.entryId) },
          say = (id: string, more: Vars = {}) => tell(id, { ...v, ...more }, x.stage || 0, f, factsOf(f, x.entryId));
        if (x.kind === 'penalty' && x.cost) say('rpenalty', { seconds: Math.round(x.cost.us / 1e4) / 100, reason: x.cost.why });
        if (x.kind === 'penaltyOff') say('rpenaltyoff');
        const cell = x.entryId && s ? f.cells[x.entryId]?.[f.stages.indexOf(s)] : null;
        if (x.kind === 'edit' && cell?.us != null)
          say('rcorrected', { time: spokenTime(cell.us, dp()), ...(cell.pos ? { position: cell.pos } : {}) });
      }
    }
    const clockOf = (wall: number) => {
      const d = new Date(wall);
      return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
    };
    // the results are final: the Power Stage, the awards and the championship
    function honours(f: Frame) {
      const names = (ids: string[]) => list(ids.map(id => String(car(f, id).driver ?? '')).filter(Boolean)),
        power = f.stages.find(s => s.stage === f.event.powerStage)?.best,
        ch = f.champ;
      if (power) tell('rpowerstage', car(f, power.entryId), 0, f, factsOf(f, power.entryId));
      for (const a of f.awards) {
        const ids = a.winners.map(w => w.entryId);
        if (ids.length) tell('raward', { ...(ids.length === 1 ? car(f, ids[0]) : {}), driver: names(ids), award: a.label }, 0, f, ids.length === 1 ? factsOf(f, ids[0]) : {}); // prettier-ignore
      }
      for (const [cls, rows] of ch ? [['', ch.drivers] as const, ...Object.entries(ch.classes)] : []) {
        const top = rows.filter(r => r.pos === 1);
        if (!ch || top.length !== 1 || top[0].total <= 0) continue;
        const own = top[0].cars?.[0],
          inClass: Vars = cls ? { perClass: 1, class: f.classes.find(k => k.id === cls)?.name || cls } : {};
        tell(ch.round >= ch.rounds ? 'rchampwinner' : 'rchamp', { ...(own ? car(f, own) : { driver: top[0].name, name: top[0].name }), ...inClass, round: ch.round, points: top[0].total }, 0, f, own ? factsOf(f, own) : {}); // prettier-ignore
      }
    }

    // is a call that waited still about something? (a car that was called and is on its way or gone, one that stood still and has left)
    function stillTrue(x: Item, f: Frame): boolean {
      if (x.hand || !ABOUT_NOW.has(x.id)) return true;
      const s = desksOf(f).find(s => s.stage === x.stage && !!s.run && f.cars[s.run.entryId]?.no === x.vars.no);
      if (!s?.run) return false;
      if (x.id === 'rnodepart') return !!s.run.waits && !s.held;
      if (x.id !== 'rmaxwarn') return s.state === 'CarCalled';
      const left = s.state === 'Running' && s.run.clock.startUs !== null ? Math.round((s.run.clock.startUs + s.maxUs - f.at.us) / 1000000) : 0; // prettier-ignore
      x.vars = { ...x.vars, seconds: left };
      return left > 0;
    }
    /** the frame after a change, or once a second: what no notice tells, and what waited for the lights */
    function look() {
      const f = o.frame();
      if (!f) return;
      const old = was,
        from = wallAt;
      was = f;
      wallAt = f.at.wall;
      const trying = new Set(desksOf(f).filter(s => s.state === 'Countdown').map(tryOf)); // prettier-ignore
      for (const k of dark) if (!trying.has(k)) dark.delete(k);
      if (held.length && !counting(f)) {
        const now = held.filter(x => stillTrue(x, f) && ((rank(x.id) <= 2 && !MOMENT_ONLY.has(x.id)) || f.at.us - x.atUs < HOLD_US));
        held = [];
        now.forEach(x => tell(x.id, x.vars, x.stage, f, x.facts, x.hand));
      }
      background(f);
      // (the first look, or another event: nothing is news)
      if (!old || from === null || old.event.id !== f.event.id) {
        // (a break that was already going on was told before)
        const slot = f.slot,
          begins = !!slot?.rested && slot.startWall! > f.at.wall && desksOf(f).every(s => ['Idle', 'Closed'].includes(s.state));
        [pausing, restAt] = resting(f) ? [slot!.n, slot!.nextWall!] : begins ? [slot.n - 1, slot.startWall!] : [0, 0];
        return;
      }
      if (f.event.stamp !== 'final') clock(from, f);
      if (old === f) return;
      // (a car that is no longer called, because it is there or was taken off: its call need not be said any more)
      if (!o.say)
        for (const b of desksOf(old).filter(s => s.state === 'CarCalled' && s.run)) {
          const s = desksOf(f).find(x => x.stage === b.stage && x.lane === b.lane);
          if (s?.state !== 'CarCalled' || s.run?.entryId !== b.run!.entryId)
            Say().drop(['rcall', 'rcallagain'], f.cars[b.run!.entryId]?.no, b.stage);
        }
      for (const s of desksOf(f)) {
        const b = desksOf(old).find(x => x.stage === s.stage && x.lane === s.lane);
        if (!b || b.change.n === s.change.n) continue;
        const v = { ...stageVars(s), ...car(f, s.run?.entryId) },
          who = s.run?.entryId,
          facts = factsOf(f, who);
        if (s.state === 'Countdown' && b.state !== 'Countdown') sound('lights', f, who, s.stage);
        if (s.change.kind === 'closed') tell('rclosed', stageVars(s), s.stage, f);
        if (s.change.kind === 'dnf') {
          tell('rdnf', v, s.stage, f, facts);
          sound('out', f, who, s.stage);
        }
        if (s.change.kind === 'practice') tell('rpractice', v, s.stage, f, facts);
        if (s.change.kind === 'split' && s.run) {
          const p = s.run.points.filter(x => x.state === 'done').pop();
          const last = s.type !== 'pointToPoint' && s.run.laps > 1 && p?.kind === 'lap' && s.run.lap === s.run.laps;
          sound(last ? 'lastlap' : 'split', f, who, s.stage);
          // (faster than the best run, with only the finish to come)
          const pace = !!p && s.run.projected?.pos === 1 && !!s.best && s.best.entryId !== who && s.run.points.filter(x => x.state !== 'done').length === 1; // prettier-ignore
          if (pace && enabled('ronpace')) tell('ronpace', { ...v, split: spokenPoint(p!.label) }, s.stage, f, facts);
          else if (last && enabled('rlastlap')) tell('rlastlap', v, s.stage, f, facts);
          else if (p?.gapUs != null) tell('rsplit', { ...v, split: spokenPoint(p.label), gap: spokenGap(p.gapUs) }, s.stage, f, facts);
        }
      }
      played(old, f);
      if (f.event.stamp !== 'final') planned(old, f, from);
      const lead = (x: Frame, cls?: string) => {
        const rows = (cls ? x.standings.classes[cls] : x.standings.overall) || [];
        return rows.find(r => r.pos === 1 && !r.block)?.entryId || null;
      };
      const second = (cls?: string) => ((cls ? f.standings.classes[cls] : f.standings.overall) || []).find(r => r.pos === 2 && !r.block);
      const leaderVars = (id: string, cls?: string): Vars => {
        const r = f.standings.overall.find(x => x.entryId === id),
          b = second(cls);
        return {
          ...car(f, id),
          total: spokenTime(r?.totalUs, dp()),
          ...(b?.gapUs ? { gap: Ann().speakGap(b.gapUs / 1000) } : {})
        };
      };
      const final = f.event.stamp === 'final' && old.event.stamp !== 'final',
        a = lead(old),
        b = lead(f);
      if (a && b && a !== b && !final) {
        tell('rleader', leaderVars(b), 0, f, factsOf(f, b));
        sound('leader', f, b);
      }
      // (up into the first three: not the one who now leads)
      if (!final)
        for (const r of f.standings.overall) {
          const from = old.standings.overall.find(x => x.entryId === r.entryId);
          if (!r.block && !from?.block && r.pos && r.pos > 1 && r.pos <= 3 && from?.pos && from.pos > 3) tell('rtopthree', { ...car(f, r.entryId), position: NTH[r.pos] }, 0, f, factsOf(f, r.entryId)); // prettier-ignore
        }
      if (!final && b && f.event.runsOf >= 8 && f.event.runs < f.event.runsOf && old.event.runs * 2 < old.event.runsOf && f.event.runs * 2 >= f.event.runsOf) tell('rhalf', leaderVars(b), 0, f, factsOf(f, b)); // prettier-ignore
      if (!final)
        for (const k of f.classes) {
          const x = lead(old, k.id),
            y = lead(f, k.id);
          if (x && y && x !== y && y !== b) tell('rclassleader', leaderVars(y, k.id), 0, f, factsOf(f, y));
        }
      if (f.event.runs === f.event.runsOf && f.event.runs > 0 && old.event.runs < old.event.runsOf) {
        tell('rdone', { event: f.event.name }, 0, f);
        sound('over', f);
      }
      if (final) {
        const top = f.standings.overall.filter(r => r.pos !== null && !r.block).slice(0, 3).map(r => car(f, r.entryId).driver); // prettier-ignore
        if (b) tell('rfinal', { event: f.event.name, ...leaderVars(b) }, 0, f, factsOf(f, b));
        if (b) sound('winner', f, b);
        if (top.length === 3) sound('podium', f);
        if (top.length === 3) tell('rpodium', { first: top[0], second: top[1], third: top[2] }, 0, f);
        // (with one class its winner has just been named)
        if (f.classes.length > 1)
          for (const k of f.classes) {
            const w = lead(f, k.id);
            if (w) tell('rclasswinner', leaderVars(w, k.id), 0, f, factsOf(f, w));
          }
        honours(f);
      }
    }
    return {
      hear,
      look,
      /** a call by hand: the standings, or the car on a stage once more */
      say: (id: string, vars: Vars = {}, stage = 0) => {
        const f = o.frame();
        if (!f) return false;
        const s = f.stages.find(x => x.stage === stage);
        return tell(id, { ...stageVars(s), ...(s ? car(f, s.run?.entryId) : {}), ...vars }, stage, f, factsOf(f, s?.run?.entryId));
      },
      /** a sentence of its own, whatever calls are on */
      free: (text: string) => words(text),
      /** Call again, by hand: as the set says it, on the speaker of the stage, also when that call is off. text: for a car that is not on the desk */
      again: (stage: number, entryId: string | null | undefined, text: string) => {
        const f = o.frame(),
          s = f && entryId ? desksOf(f).find(x => x.stage === stage && x.run?.entryId === entryId) : null;
        return f && s
          ? tell('rcallagain', { ...stageVars(s), ...car(f, entryId) }, stage, f, factsOf(f, entryId), text)
          : words(text, stage);
      },
      /** a timing board came or went: its stages */
      board: (stages: number[], ok: boolean) => {
        const f = o.frame();
        return !!f && tell(ok ? 'rboardback' : 'rboardlost', { stages: list(stages.map(String)) }, 0, f);
      },
      /** the hall closes: nothing plays on */
      stop: hush,
      use(next: SF.AudioSet | null) {
        hush();
        set = next || defaultSet();
        cfg = clean((set as { rally?: unknown }).rally);
      },
      set: () => set,
      waiting: () => held.map(x => ({ id: x.id, stage: x.stage }))
    };
  }

  // ---- the sample rally of the Commentary Booth ----
  function sample(name: (i: number) => string): Step[] {
    const car = (i: number, no: number) => ({ no, driver: name(i), name: name(i), nickname: name(i), callsign: name(i), team: '', car: 'Peugeot 205 T16', class: '80s & 90s' }), // prettier-ignore
      s = { stage: 3, stagename: 'Twin Ridge', group: 'D' },
      t = { stage: 4, stagename: 'Snow Pass', group: 'A' };
    return [
      {
        at: 0,
        id: 'rslot',
        title: 'The groups change stage',
        vars: { slot: 4, groups: 'Group D to stage 3, Twin Ridge. Group A to stage 4, Snow Pass' }
      },
      { at: 9, id: 'rcall', title: 'Car to the line', vars: { ...s, ...car(0, 15) } },
      { at: 16, id: 'rjump', title: 'Jump start', vars: { ...t, ...car(1, 12) } },
      { at: 24, id: 'rtime', title: 'Stage time', vars: { ...s, ...car(0, 15), time: '53.88', position: 9 } },
      { at: 32, id: 'rclassbest', title: 'Fastest in class', vars: { ...t, ...car(1, 12), time: '48.21', position: 2, classposition: 1 } },
      { at: 36, id: 'rpuncture', title: 'Puncture (a rally game system)', vars: { ...t, ...car(1, 12) } },
      { at: 40, id: 'rmaxtime', title: 'Max time', vars: { ...s, ...car(2, 9) } },
      { at: 48, id: 'rleader', title: 'New leader', vars: { ...car(3, 3), total: '1 minute 59.79', gap: '0.7 seconds' } },
      { at: 56, id: 'rfinal', title: 'Results final', vars: { ...car(3, 3), event: 'Winter Stages', total: '3 minutes 8.12' } }
    ];
  }

  // ---- the settings in the Commentary Booth ----
  const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, x => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<string, string>)[x]); // prettier-ignore
  const NUMS = [
    ['soonMin', 'Say it before a slot or a break ends (0: never)', 'minutes', 1],
    ['startMin', 'Say it before the rally starts (0: never)', 'minutes', 1],
    ['closeSec', '"So close": within', 'seconds of the best time', 0.05],
    ['stillSec', '"The light is green": when the car still stands after', 'seconds', 1]
  ] as const;
  function settingsHtml(set: unknown, outs: { id: string; label: string }[], stages = 8): string {
    const r = clean((set as { rally?: unknown })?.rally),
      opt = (v: string, t: string, on: boolean) => `<option value="${esc(v)}"${on ? ' selected' : ''}>${esc(t)}</option>`;
    const speaker = (n: number) => {
      const own = r.speakers[n] || '',
        gone = own && !outs.some(x => x.id === own);
      return `<label class="rl-spk">Stage ${n}<select data-rally-speaker="${n}">${opt('', "The set's speaker", !own)}${outs.map(x => opt(x.id, x.label, x.id === own)).join('')}${gone ? opt(own, 'A speaker that is not connected now', true) : ''}</select></label>`;
    };
    return `<div class="ab-h"><h3>Several stages</h3><span>So five stages never talk over each other</span></div>
      <div class="rl-calls"><label>Say the stage<select data-rally-prefix>${opt('auto', 'When more than one stage is at work', r.prefix === 'auto')}${opt('always', 'Always', r.prefix === 'always')}${opt('never', 'Never', r.prefix === 'never')}</select></label>
      <label class="inline"><input type="checkbox" data-rally-quiet${r.quiet ? ' checked' : ''}> Silent while the start lights of any stage count down (calls wait)</label>
      <label class="inline"><input type="checkbox" data-rally-interrupt${r.interrupt ? ' checked' : ''}> An urgent call interrupts news and extras (never a call that must be heard)</label>
      ${NUMS.map(([k, t, u, step]) => `<label>${t}<span class="rl-num"><input type="number" data-rally-num="${k}" min="${NUMBERS[k][1]}" max="${NUMBERS[k][2]}" step="${step}" value="${r[k]}">${u}</span></label>`).join('')}
      <details${Object.keys(r.speakers).length ? ' open' : ''}><summary>A speaker for each stage</summary><p class="muted">Everything that is said about a stage plays on its own speaker: sounds, recorded sentences and the computer voice. When Windows cannot make a sound of a voice, that voice plays on the speaker Windows uses.</p><div class="rl-spks">${Array.from({ length: stages }, (_, i) => speaker(i + 1)).join('')}</div></details></div>`;
  }
  /** a change in those settings; true when it was one */
  function change(set: any, t: any): boolean {
    // any: the draft of the set; any: the field that changed
    const d = t?.dataset || {},
      r = clean(set.rally);
    if ('rallyPrefix' in d) r.prefix = t.value;
    else if ('rallyQuiet' in d) r.quiet = !!t.checked;
    else if ('rallyInterrupt' in d) r.interrupt = !!t.checked;
    else if (d.rallyNum)
      (r as unknown as Record<string, unknown>)[d.rallyNum] = t.value; // (clean below keeps it within its limits)
    else if (d.rallySpeaker) {
      if (t.value) r.speakers[d.rallySpeaker] = t.value;
      else delete r.speakers[d.rallySpeaker];
    } else return false;
    set.rally = clean(r);
    return true;
  }

  const api = { CALLS, IDS, rank, lasting, isOn, applyPreset, clean, defaultSet, create, sample, settingsHtml, change };
  root.RallyCalls = api;
  if (node) module!.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RallyCalls: typeof RallyCallsLib;
