// The commentary of a rally (SlotForge Rally): which calls there are, and when each is said. The words, the voice, the recordings and the queue are those of
// an Audio Set (sound.ts, announcer.ts): the rally calls are put first in its list. A commentator hears the notices of the hall (hear) and looks at the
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
  type Call = { id: string; group: string; label: string; vars: string[]; lines: string[]; defaultOn: boolean };

  const CAR = ['stage', 'stagename', 'no', 'driver', 'name', 'nickname', 'team', 'car', 'class'],
    STAGE = ['stage', 'stagename', 'group'],
    TIME = [...CAR, 'time', 'position', 'classposition', 'gap'];
  const c = (id: string, group: string, label: string, vars: string[], lines: string[], defaultOn = true): Call => ({ id, group, label, vars, lines, defaultOn }); // prettier-ignore
  const START = 'Rally: car and start',
    RUN = 'Rally: on the stage',
    RESULT = 'Rally: stage result',
    HALL = 'Rally: standings and groups',
    END = 'Rally: results',
    GAME = 'Rally: game systems';
  const CALLS: Call[] = [
    c('rcall', START, 'A car is called to the line', CAR, ['Car {no}, {driver}, to the line of stage {stage}, {stagename}.', 'Stage {stage}, {stagename}: car {no}, {driver}, please.']), // prettier-ignore
    c('rcallagain', START, 'The car is called again', CAR, ['Last call for car {no}, {driver}: stage {stage}, {stagename}.']),
    c('rnext', START, 'The car after it may get ready', CAR, ['Car {no}, {driver}, get ready for stage {stage}.'], false),
    c('rpractice', START, 'The practice laps begin', CAR, ['Car {no}, practice.'], false),
    c('rready', START, 'The practice laps are done, the car stands ready', CAR, ['Car {no} is ready.'], false),
    c('rgo', START, 'Green: the car may go', CAR, ['Go!'], false),
    c('rjump', START, 'A jump start', CAR, ['Jump start, car {no}.']),
    c('rsplit', RUN, 'A split or a lap, with the gap to the best', [...CAR, 'split', 'gap'], ['{split}: {gap}.'], false),
    c('rlastlap', RUN, 'The last lap of the run', CAR, ['Last lap for {driver}.'], false),
    c('rmaxwarn', RUN, 'The max time is near', [...CAR, 'seconds'], ['{driver}, {seconds} seconds left.']),
    c('rmaxtime', RUN, 'The max time is reached', CAR, ['Max time for car {no}, {driver}.']),
    c('rdnf', RUN, 'The car does not finish', CAR, ['Car {no}, {driver}, does not finish this stage.']),
    c('rrerun', RUN, 'The run is void: the car runs again', CAR, ['Car {no} runs the stage again.']),
    c('rmarshal', RUN, 'The marshal stopped the car', CAR, ['The marshal has stopped the car.'], false),
    c('rtime', RESULT, 'A stage time with its place', TIME, ['{driver}, {time}, place {position}.', 'Car {no} {time}, place {position} on the stage.']), // prettier-ignore
    c('rclassbest', RESULT, 'Fastest in class', TIME, ['{driver}, {time}, fastest in {class}.']),
    c('rpb', RESULT, 'A personal best', TIME, ['{driver}, {time}, a personal best.']),
    c('rstagebest', RESULT, 'The best time of the event on the stage', TIME, ['Stage best for {driver}: {time}.', '{driver} is fastest on this stage: {time}.']), // prettier-ignore
    c('rrecord', RESULT, 'A stage record', TIME, ['A new stage record! {driver}, {time}.']),
    c('rcorrected', RESULT, 'A time was corrected', TIME, ['Correction: car {no}, {driver}, {time}.'], false),
    c('rleader', HALL, 'A new leader of the rally', ['no', 'driver', 'name', 'nickname', 'car', 'class', 'total', 'gap'], ['{driver} leads the rally, {gap} ahead.', 'New leader: {driver}.']), // prettier-ignore
    c('rclassleader', HALL, 'A new leader of a class', ['no', 'driver', 'name', 'nickname', 'car', 'class', 'total', 'gap'], ['{driver} leads {class}.'], false), // prettier-ignore
    c('rstandings', HALL, 'The standings (the Announce button)', ['standings'], ['{standings}']),
    c('rslot', HALL, 'The groups go to their next stage', ['slot', 'groups'], ['Slot {slot}. {groups}.']),
    c('rlate', HALL, 'A group is late', [...STAGE, 'minutes'], ['Group {group} is {minutes} minutes late on stage {stage}.'], false),
    c('rclosed', HALL, 'A stage is closed', STAGE, ['Stage {stage}, {stagename}, is closed.']),
    c('rdone', END, 'All runs are done, the results are provisional', ['event'], ['All stages are run. The results are provisional.']),
    c('rfinal', END, 'The results are final, with the winner', ['event', 'driver', 'name', 'nickname', 'car', 'class', 'total'], ['The results are final. {driver} wins {event}.']), // prettier-ignore
    c('rpodium', END, 'The first three', ['first', 'second', 'third'], ['Third, {third}. Second, {second}. And the winner, {first}!']),
    c('rclasswinner', END, 'The winner of each class', ['driver', 'name', 'nickname', 'car', 'class', 'total'], ['{class}: {driver}.']),
    c('rpuncture', GAME, 'A car had a puncture', CAR, ['Puncture for car {no}!', '{driver} had a puncture.']),
    c('rbroken', GAME, 'A part broke: the car is out', [...CAR, 'part'], ['Car {no}, {driver}, is out with a broken {part}.']),
    c('rdamage', GAME, 'A car has new damage', [...CAR, 'part'], ['Damage to the {part} of car {no}.'], false),
    c('rdry', GAME, 'A car ran out of fuel', CAR, ['Car {no}, {driver}, has run out of fuel.']),
    c('rservice', GAME, 'A car goes into service', CAR, ['Car {no} into service.'], false),
    c('rservicelate', GAME, 'A car comes out of service late', [...CAR, 'minutes'], ['Car {no} out of service, {minutes} minutes late.']),
    c(
      'rweather',
      GAME,
      'The weather on a stage changed',
      ['stage', 'stagename', 'weather'],
      ['{weather} on stage {stage}, {stagename}.'],
      false
    ),
    c('rforecast', GAME, 'Other weather is coming', ['stage', 'stagename', 'weather'], ['{weather} is coming on stage {stage}.']),
    c('rboardlost', 'Timing hardware', 'A timing board is lost', ['stages'], ['The timing of stage {stages} is lost.']),
    c('rboardback', 'Timing hardware', 'A timing board is back', ['stages'], ['The timing of stage {stages} is back.'])
  ];
  const IDS = new Set(CALLS.map(x => x.id));
  // said even when the queue is full, and not dropped when it had to wait
  const IMPORTANT = new Set(['rmaxtime', 'rrerun', 'rfinal', 'rpodium', 'rclasswinner', 'rdone', 'rslot', 'rboardlost']);
  // of one finish only the best news is said; when that call is off, the next one down
  const NEWS = ['rrecord', 'rstagebest', 'rclassbest', 'rpb', 'rtime'];

  const VARS: Record<string, [string, string | number]> = {
    stage: ['The number of the stage', 3],
    stagename: ['The name of the stage', 'Twin Ridge'],
    no: ['The car number', 12],
    split: ['The split or lap that was passed', 'Split 2'],
    seconds: ['Seconds left until the max time', 20],
    standings: ['The first three with their gaps, as a sentence', 'Leader, car 3, Pieter Jansen. Car 7, Lotte Visser, 0.71 behind'],
    slot: ['The rotation slot', 4],
    groups: ['Which group goes to which stage', 'Group A to stage 4, Snow Pass. Group B to stage 5, Harbour Sprint'],
    minutes: ['Minutes late', 4],
    event: ['The name of the event', 'Winter Stages'],
    total: ['The total time of the rally', '1 minute 59.79'],
    first: ['The winner', 'Pieter Jansen'],
    second: ['The second', 'Lotte Visser'],
    third: ['The third', 'Jeroen Bakker'],
    group: ['The group', 'B'],
    class: ['The class', 'Modern'],
    part: ['The part of the car', 'gearbox'],
    weather: ['The weather, as a word', 'Rain'],
    stages: ['The stages of the timing board', '1 and 2']
  };

  // ---- the presets ----
  const PRESETS: [string, string][] = [
    ['Quiet club night', 'Who is called, stage bests, max times, the rotation and the results. Room to talk.'],
    ['Full commentary', 'Every split, time, leader and class. Calls wait their turn, so stages never talk over each other.'],
    ['Stage-side only', 'Only what the cars at a stage must hear: calls, jump starts, max time, re-runs.']
  ];
  const QUIET = ['rcall', 'rcallagain', 'rjump', 'rmaxtime', 'rrerun', 'rclassbest', 'rstagebest', 'rrecord', 'rleader', 'rstandings', 'rslot', 'rclosed', 'rdone', 'rfinal', 'rpodium', 'rclasswinner', 'rpuncture', 'rbroken', 'rdry', 'rservicelate', 'rforecast', 'rboardlost', 'rboardback']; // prettier-ignore
  const SIDE = ['rcall', 'rcallagain', 'rready', 'rjump', 'rmaxwarn', 'rmaxtime', 'rdnf', 'rrerun', 'rmarshal'];
  // (the setup guide's names of before stand for the nearest one)
  const OLD: Record<string, string> = { Essential: 'Stage-side only', Club: 'Quiet club night', Broadcast: 'Full commentary' };
  const presetOf = (name: string) => OLD[name] || name;
  const isOn = (name: string, id: string) => {
    const p = presetOf(name);
    return p === 'Full commentary' ? id !== 'rgo' : (p === 'Stage-side only' ? SIDE : QUIET).includes(id);
  };
  /** the rally calls of a set as a preset has them; its own sentences and recordings stay (sound.ts profile asks this) */
  function applyPreset(calls: Record<string, { on?: boolean }>, name: string) {
    for (const x of CALLS) if (calls[x.id]) calls[x.id].on = isOn(name, x.id);
  }

  // ---- the settings of a set for a rally ----
  const clean = (raw: any): SF.RallyCallSettings => {
    // any: the set as saved or imported
    const r = raw && typeof raw === 'object' ? raw : {},
      speakers = r.speakers && typeof r.speakers === 'object' && !Array.isArray(r.speakers) ? r.speakers : {};
    return {
      prefix: ['auto', 'always', 'never'].includes(r.prefix) ? r.prefix : 'auto',
      quiet: r.quiet !== false,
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
  const stageVars = (s: SF.RallyFrameStage | null | undefined): Vars =>
    s ? { stage: s.stage, stagename: s.name, group: s.group || '' } : {};

  const RAIN = new Set(['wet', 'heavyRain']);
  const spokenName = (names: Record<string, SF.AudioName>, id: string | null | undefined, name: string): string => (node ? require!('./audiobooth.js') : root.AudioBooth).spoken(names, id, name); // prettier-ignore

  // ---- the commentator ----
  type Item = { id: string; vars: Vars; stage: number; atUs: number; facts: SF.SoundFacts };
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
  const HOLD_US = 20 * 1000000; // (what waited longer than this for the lights is old news)
  function create(o: Options) {
    let set = o.set || defaultSet(),
      cfg = clean((set as { rally?: unknown }).rally),
      was: Frame | null = null,
      held: Item[] = [],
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
    function sound(moment: string, f: Frame, id?: string | null) {
      if (o.on && !o.on()) return;
      // (a car that is out can be told twice: by its desk or a notice, and by its damage)
      if (moment === 'out') {
        const was = outs[id || ''];
        if (was !== undefined && Math.abs(f.at.us - was) < 10000000) return;
        outs[id || ''] = f.at.us;
      }
      const v = id ? { ...carVars(f, id, by()) } : {};
      try {
        if (o.sound) o.sound(set, moment, v, factsOf(f, id));
        else if (!o.say) Say().ambientFor(set, moment, v, factsOf(f, id));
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
    const counting = (f: Frame) => desksOf(f).some(s => s.state === 'Countdown');
    // a call of a stage says which one, unless its sentence does already
    function withStage(id: string, f: Frame, stage: number): SF.AudioSet {
      const say = stage > 0 && (cfg.prefix === 'always' || (cfg.prefix === 'auto' && busy(f) > 1)),
        speaker = stage > 0 ? cfg.speakers[stage] : '',
        call = set.calls?.[id] || CALLS.filter(x => x.id === id).map(x => ({ on: x.defaultOn, lines: x.lines.map(text => ({ text, file: '' })) }))[0]; // prettier-ignore
      const lines = say ? (call?.lines || []).map((l: SF.AudioLine) => (l.text && !/\{stage(name)?\}/.test(l.text) ? { ...l, text: `Stage {stage}. ${l.text}` } : l)) : call?.lines; // prettier-ignore
      return { ...set, ...(speaker ? { sink: speaker } : {}), calls: { ...set.calls, [id]: { ...call, lines } } } as SF.AudioSet;
    }
    function tell(id: string, vars: Vars, stage: number, f: Frame, facts: SF.SoundFacts = {}): boolean {
      if (o.on && !o.on()) return false;
      if (cfg.quiet && counting(f)) {
        // (one call of a kind waits per stage: the newest)
        held = held.filter(x => x.id !== id || x.stage !== stage);
        held.push({ id, vars, stage, atUs: f.at.us, facts });
        return true;
      }
      const s = withStage(id, f, stage);
      return !!(o.say ? o.say(s, id, vars, facts) : Say().say(s, id, vars, null, undefined, facts));
    }
    const enabled = (id: string) => (set.calls?.[id] ? set.calls[id].on !== false : !!CALLS.find(x => x.id === id)?.defaultOn);

    /** the notices of the hall, as they came together */
    function hear(notices: readonly SF.RallyNotice[]) {
      const f = o.frame();
      if (!f) return;
      const at = (n: SF.RallyNotice) => desksOf(f).find(s => s.stage === n.stage && !!n.entryId && s.run?.entryId === n.entryId) || f.stages.find(s => s.stage === n.stage), // prettier-ignore
        vars = (n: SF.RallyNotice): Vars => ({ ...stageVars(at(n)), ...car(f, n.entryId) });
      const ONE: Partial<Record<SF.RallyNotice['kind'], string>> = { called: 'rcall', calledAgain: 'rcallagain', practiceDone: 'rready', green: 'rgo', jumpStart: 'rjump', maxTime: 'rmaxtime', rerunGiven: 'rrerun', marshalStop: 'rmarshal' }; // prettier-ignore
      const MOMENT: Partial<Record<SF.RallyNotice['kind'], string>> = { called: 'called', green: 'green', jumpStart: 'jump', maxTime: 'out', marshalStop: 'marshal', finished: 'finish', fastestOnStage: 'best' }; // prettier-ignore
      for (const n of notices) {
        const id = ONE[n.kind];
        if (id) tell(id, vars(n), n.stage, f, factsOf(f, n.entryId));
        const heard = MOMENT[n.kind];
        if (heard) sound(heard, f, n.entryId);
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
        const true_: Record<string, boolean> = { rrecord: !!r?.record, rstagebest: same('fastestOnStage'), rclassbest: same('fastestInClass'), rpb: !!r?.pb, rtime: true }; // prettier-ignore
        if (r?.record && !same('fastestOnStage')) sound('best', f, n.entryId);
        const id = NEWS.find(x => true_[x] && enabled(x));
        if (!id) continue;
        tell(id, { ...vars(n), time: spokenTime(n.us, dp()), ...(n.pos ? { position: n.pos } : {}), ...(n.classPos ? { classposition: n.classPos } : {}), ...(n.gapUs !== undefined ? { gap: spokenGap(n.gapUs) } : {}) }, n.stage, f, factsOf(f, n.entryId, n.us)); // prettier-ignore
      }
      const moves = notices.filter(n => n.kind === 'slotStarted' && n.group);
      if (moves.length) sound('slot', f);
      if (moves.length) tell('rslot', { slot: moves[0].slot ?? f.slot?.n ?? '', groups: moves.map(n => `Group ${n.group} to stage ${n.stage}, ${at(n)?.name || ''}`).join('. ') }, 0, f); // prettier-ignore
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
        if (s && !s.open && s.lateMin && was?.open && was.loop === s.loop) say('rservicelate', 0, { minutes: s.lateMin });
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

    /** the frame after a change, or once a second: what no notice tells, and what waited for the lights */
    function look() {
      const f = o.frame();
      if (!f) return;
      const old = was;
      was = f;
      if (held.length && !counting(f)) {
        const now = held.filter(x => f.at.us - x.atUs < HOLD_US);
        held = [];
        now.forEach(x => tell(x.id, x.vars, x.stage, f, x.facts));
      }
      background(f);
      // (the first look, or another event: nothing is news)
      if (!old || old === f || old.event.id !== f.event.id) return;
      for (const s of desksOf(f)) {
        const b = desksOf(old).find(x => x.stage === s.stage && x.lane === s.lane);
        if (!b || b.change.n === s.change.n) continue;
        const v = { ...stageVars(s), ...car(f, s.run?.entryId) },
          who = s.run?.entryId,
          facts = factsOf(f, who);
        if (s.state === 'Countdown' && b.state !== 'Countdown') sound('lights', f, who);
        if (s.change.kind === 'closed') tell('rclosed', stageVars(s), s.stage, f);
        if (s.change.kind === 'dnf') {
          tell('rdnf', v, s.stage, f, facts);
          sound('out', f, who);
        }
        if (s.change.kind === 'practice') tell('rpractice', v, s.stage, f, facts);
        if (s.change.kind === 'split' && s.run) {
          const p = s.run.points.filter(x => x.state === 'done').pop();
          const last = s.type !== 'pointToPoint' && s.run.laps > 1 && p?.kind === 'lap' && s.run.lap === s.run.laps;
          sound(last ? 'lastlap' : 'split', f, who);
          if (last && enabled('rlastlap')) tell('rlastlap', v, s.stage, f, facts);
          else if (p?.gapUs != null) tell('rsplit', { ...v, split: p.label, gap: spokenGap(p.gapUs) }, s.stage, f, facts);
        }
      }
      played(old, f);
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
        for (const k of f.classes) {
          const w = lead(f, k.id);
          if (w) tell('rclasswinner', leaderVars(w, k.id), 0, f, factsOf(f, w));
        }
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
      free: (text: string) => {
        if (!text || (o.on && !o.on())) return false;
        const s = { ...set, calls: { ...set.calls, rstandings: { on: true, lines: [{ text: '{standings}', file: '' }] } } } as SF.AudioSet;
        return !!(o.say || Say().say)(s, 'rstandings', { standings: text });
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

  // ---- the lists of the Audio Set ----
  let done = false;
  /** puts the rally calls first in the list of every Audio Set; the calls of a lap race stay at the end for old sets */
  function register(A: any, booth?: any) {
    // any: Announcer and AudioBooth (their lists are changed in place)
    if (done || !A?.CALLS) return;
    done = true;
    A.CALLS.forEach((x: Call & { lap?: boolean }) => Object.assign(x, { group: 'Lap race: ' + x.group, lap: true }));
    A.CALLS.unshift(...CALLS);
    for (const [k, [words, sampleText]] of Object.entries(VARS)) {
      A.VARS[k] = words;
      A.SAMPLE[k] = sampleText;
    }
    booth?.PRESETS.splice(0, booth.PRESETS.length, ...PRESETS);
  }

  // ---- the settings in the Commentary Booth ----
  const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, x => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<string, string>)[x]); // prettier-ignore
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
      <details${Object.keys(r.speakers).length ? ' open' : ''}><summary>A speaker for each stage</summary><p class="muted">Everything that is said about a stage plays on its own speaker: sounds, recorded sentences and the computer voice. When Windows cannot make a sound of a voice, that voice plays on the speaker Windows uses.</p><div class="rl-spks">${Array.from({ length: stages }, (_, i) => speaker(i + 1)).join('')}</div></details></div>`;
  }
  /** a change in those settings; true when it was one */
  function change(set: any, t: any): boolean {
    // any: the draft of the set; any: the field that changed
    const d = t?.dataset || {},
      r = clean(set.rally);
    if ('rallyPrefix' in d) r.prefix = t.value;
    else if ('rallyQuiet' in d) r.quiet = !!t.checked;
    else if (d.rallySpeaker) {
      if (t.value) r.speakers[d.rallySpeaker] = t.value;
      else delete r.speakers[d.rallySpeaker];
    } else return false;
    set.rally = clean(r);
    return true;
  }

  const api = { CALLS, IDS, IMPORTANT, VARS, PRESETS, presetOf, isOn, applyPreset, clean, defaultSet, create, sample, register, registered: () => done, settingsHtml, change }; // prettier-ignore
  root.RallyCalls = api;
  if (node) module!.exports = api;
  else register(root.Announcer, root.AudioBooth);
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RallyCalls: typeof RallyCallsLib;
