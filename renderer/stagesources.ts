// What times each stage: the link between the settings (settings.stageSources, by the id of the stage) and the devices (devices.ts).
//   the stages    come from one provider (setProvider): the stages of the Database now, tonight's event when Hall Control gives them
//   check()       what is wrong with a source: a role or an input used twice, a lap counter on a point-to-point stage, a DS asked for lights …
//   view()        a stage with its device, roles and issues, as the pages and the Status Light show it
//   assign() …    the changes, as a new settings.stageSources (nothing is saved here)
//   apply()       the stage as its source makes it (no lights on a lap counter): the engine must get this one
//   bindAll()     every stage of an evening bound to its device, with the backup keys: what Hall Control uses
// Pure: no page.
const StageSourcesLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const S: typeof RallyStageLib = node ? require!('./rally/stage.js') : root.RallyStage;
  const Facts: typeof DeviceFactsLib = node ? require!('./devicefacts.js') : root.DeviceFacts;
  const Keys: typeof KeyboardDeviceLib = node ? require!('./keyboarddevice.js') : root.KeyboardDevice;
  const Virtual: typeof VirtualHallLib = node ? require!('./virtualhall.js') : root.VirtualHall;
  const Repeat: typeof LightRepeatLib = node ? require!('./lightrepeat.js') : root.LightRepeat;
  const registry = (): Pick<typeof DevicesLib, 'get' | 'bindStage' | 'onEvent' | 'toHall'> =>
    node ? require!('./devices.js') : root.Devices;
  type Settings = SF.Settings;
  type Map = Record<string, SF.StageSource>;
  type Find = (id: string) => SF.DeviceInstance | null;
  const COLOURS = ['#2f9fc5', '#76a747', '#e08a2e', '#9b7be0', '#d65a8a'];

  // ---- the stages ----
  let provider: SF.StageProvider = { list: () => [] },
    known: SF.RallyStage[] = [],
    asked = 0;
  const setProvider = (p: SF.StageProvider) => void (provider = p);
  const stages = () => known;
  async function load(): Promise<SF.RallyStage[]> {
    const mine = ++asked,
      list = (await provider.list()).map((s, i) => S.clean(s, i + 1));
    if (mine === asked) known = list; // (a slower answer from before does not come over a newer one)
    return known;
  }
  // records of the Database as stages, in their order (a record without rally fields is a lap loop); a stage of the engine stays as it is
  const records = (): typeof RallyRecordsLib => (node ? require!('./rallyrecords.js') : root.RallyRecords);
  const fromRecords = (list: readonly unknown[]) =>
    list
      .map((r, i) =>
        r && typeof r === 'object' && 'stage' in r ? S.clean(r as Partial<SF.RallyStage>, i + 1) : records().stageOf(r as SF.Track, i + 1)
      )
      .sort((a, b) => a.stage - b.stage);
  const colourOf = (s: Pick<SF.RallyStage, 'stage' | 'colour'>) =>
    /^#[0-9a-f]{6}$/i.test(s.colour || '') ? s.colour! : COLOURS[(s.stage - 1) % COLOURS.length];
  const beams = (s: SF.RallyStage) => Virtual.beams(s);

  // ---- words ----
  const cap = (t: string) => t[0].toUpperCase() + t.slice(1);
  const roleName = (r: SF.RallyRoleAt) => cap(S.roleText(r)) + (r.lane ? ` · lane ${r.lane}` : '');
  const START = { standing: 'standing start', flying: 'flying start', power: 'start on track power', manual: 'started by hand' };
  const TYPE = { lapLoop: 'Lap loop', pointToPoint: 'Point-to-point', crossover: 'Two lanes, crossover', longLoop: 'Long loop' };
  function describe(s: SF.RallyStage, startType: keyof typeof START): string {
    const laps =
      s.type === 'crossover'
        ? `${s.laps} double ${s.laps === 1 ? 'lap' : 'laps'}`
        : s.startFinish || s.type === 'longLoop'
          ? ''
          : `${s.laps} ${s.laps === 1 ? 'lap' : 'laps'}`;
    const splits = s.splits ? `${s.splits} ${s.splits === 1 ? 'split' : 'splits'}` : '';
    return [TYPE[s.type], laps, splits, START[startType]].filter(Boolean).join(' · ');
  }
  // "1–3", "1, 3 and 4"
  function numbers(list: readonly number[]): string {
    const l = [...list].sort((a, b) => a - b);
    if (l.length > 2 && l[l.length - 1] - l[0] === l.length - 1) return `${l[0]}–${l[l.length - 1]}`;
    return l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}` : String(l[0] ?? '');
  }

  // ---- a stage and its source ----
  const mapOf = (settings: Settings | null | undefined): Map => settings?.stageSources || {};
  const sourceOf = (
    s: Pick<SF.RallyStage, 'id'> & { reversed?: true; splits?: number },
    settings: Settings | null | undefined
  ): SF.StageSource | null => {
    const x = mapOf(settings)[s.id];
    if (!x || !x.device) return provider.fallback?.(s) || null; // (without a device it only keeps a key)
    return s.reversed ? { ...x, roles: x.roles.map(r => ({ ...r, role: turned(r.role, s.splits || 0) })) } : x;
  };
  // the other way round the finish beam starts the clock, and the last split is the first one
  const turned = (role: SF.RallyRole, splits: number): SF.RallyRole => {
    const k = role.startsWith('split') ? Number(role.slice(5)) : 0;
    return role === 'start' ? 'finish' : role === 'finish' ? 'start' : k && k <= splits ? (`split${splits + 1 - k}` as SF.RallyRole) : role;
  };
  // the same way of timing a stage (its key and its last test aside)
  const wayOf = (x: SF.StageSource | null) =>
    x && JSON.stringify([x.device, x.roles.map(r => [r.role, r.lane || 0, r.device, r.input].join()).sort(), !!x.outputs?.lights, !!x.outputs?.power, !!x.outputs?.marshal, !!x.flying]); // prettier-ignore
  const sameSource = (a: SF.StageSource | null, b: SF.StageSource | null) => wayOf(a) === wayOf(b);
  // The stages of a change that may not get another source now, each with why (tonight's event: a car is on the stage). Empty: the change can be made.
  function refused(settings: Settings, next: Map, list: readonly SF.RallyStage[] = known): { stage: SF.RallyStage; why: string }[] {
    return list.flatMap(s => {
      const why = sameSource(sourceOf(s, settings), sourceOf(s, { ...settings, stageSources: next }))
        ? ''
        : provider.mayChange?.(s.stage) || '';
      return why ? [{ stage: s, why }] : [];
    });
  }
  const same = (a: SF.RallyRoleAt, b: SF.RallyRoleAt) => a.role === b.role && (a.lane || 0) === (b.lane || 0);

  const twoCars = (s: SF.RallyStage) => s.type === 'crossover' && s.crossoverMode === 'parallel';
  // two cars at once, and both lanes on one group of pins of the device (or a device without groups): one set of lights, one relay
  function oneForBoth(s: SF.RallyStage, src: SF.StageSource, get: Find): boolean {
    if (!twoCars(s)) return false;
    const at = [1, 2].map(lane => src.roles.find(r => r.role === 'lap' && r.lane === lane && r.device === src.device)),
      inputs = get(src.device)?.inputs(s);
    if (!inputs || !at[0] || !at[1]) return false;
    const group = (r: SF.StageRole) => inputs.find(i => i.id === r.input)?.group || '';
    return group(at[0]) === group(at[1]);
  }

  // The splits a source really has: up to the last one with a sensor. A stage never waits for a split nobody can see (a backup key would be that split
  // instead of the lap line, and every run would miss one). A key and the virtual hall are every split by themselves.
  function splitsOf(s: SF.RallyStage, src: SF.StageSource, facts?: SF.DeviceFacts | null): number {
    if (!s.splits || !facts || facts.virtual || facts.inputs === 'next') return s.splits;
    return Math.min(s.splits, Math.max(0, ...src.roles.map(r => (r.role.startsWith('split') ? Number(r.role.slice(5)) : 0))));
  }
  // The stage as its source makes it. A person can make it a flying start for this source, and what gives the lights, the power and the marshal's button is the source.
  // (two cars at once need start lights per lane: a device with one set for both leaves them to the screen)
  function apply(s: SF.RallyStage, src: SF.StageSource | null, facts?: SF.DeviceFacts | null, get?: Find): SF.RallyStage {
    if (!src) return s;
    const lights = src.outputs?.lights && !(get && oneForBoth(s, src, get));
    const out: SF.RallyStage = {
      ...s,
      lightsBy: lights ? 'board' : s.lightsBy === 'board' ? 'software' : s.lightsBy,
      powerRelay: !!src.outputs?.power,
      marshalButton: !!src.outputs?.marshal,
      keyboard: facts ? facts.inputs === 'next' : s.keyboard,
      splits: splitsOf(s, src, facts)
    };
    if (src.flying) {
      const { 'run.startType': _path, ...o } = s.overrides,
        run = o.run && typeof o.run === 'object' ? o.run : {};
      out.overrides = { ...o, run: { ...run, startType: 'flying' } };
    }
    return out;
  }
  // (the desks ask it with every change: the settings of a stage are worked out once)
  const worked = new Map<string, SF.RallyStageCfg>();
  let rules: unknown = null;
  function cfgFor(s: SF.RallyStage): SF.RallyStageCfg {
    const book = provider.rulebook?.(),
      over = provider.overrides?.();
    if (book !== rules || worked.size > 100) worked.clear();
    rules = book;
    const key = JSON.stringify([s, over]);
    let c = worked.get(key);
    if (!c) worked.set(key, (c = S.cfgFor(s, book, over)));
    return c;
  }
  const startOf = (s: SF.RallyStage) => cfgFor(s).run.startType;

  // the inputs other stages have already: 'ds|lane:1' → that stage
  function taken(list: readonly SF.RallyStage[], settings: Settings | null | undefined, but?: string) {
    const used = new Map<string, SF.RallyStage>();
    for (const s of list)
      if (s.id !== but) for (const r of sourceOf(s, settings)?.roles || []) if (r.role !== 'marshal') used.set(r.device + '|' + r.input, s);
    return used;
  }

  function check(
    s: SF.RallyStage,
    src: SF.StageSource | null,
    o: { stages?: readonly SF.RallyStage[]; settings?: Settings; get?: Find; startType?: SF.RallyCfg['run']['startType'] } = {}
  ): SF.StageIssue[] {
    const get = o.get || registry().get,
      out: SF.StageIssue[] = [];
    const say = (level: 'bad' | 'warn', code: SF.StageIssue['code'], text: string, role?: SF.RallyRoleAt) =>
      out.push({ level, code, text, ...(role ? { role } : {}) });
    if (!src) return [{ level: 'bad', code: 'noSource', text: 'Nothing times this stage yet' }];
    const main = get(src.device);
    if (!main) say('bad', 'unknownDevice', 'The device that timed this stage is not known any more');
    const f = main?.facts || null,
      need = beams(s);

    // (the key and the virtual hall are every role by themselves)
    if (!f || !(f.virtual || f.inputs === 'next')) {
      const roles = src.roles || [];
      for (const r of roles) {
        const d = get(r.device),
          input = d?.inputs(s).find(i => i.id === r.input);
        if (!d) {
          if (r.device !== src.device) say('bad', 'unknownDevice', `The device of the ${S.roleText(r)} is not known any more`, r);
          continue;
        }
        // (a device that is not there and whose inputs nobody remembers: that it is not connected is all there is to say)
        if (!input && !d.connected && !d.inputs(s).length) continue;
        if (!input) say('bad', 'unknownInput', `${d.name} has no ${r.input.replace(':', ' ')} for the ${S.roleText(r)}`, r);
        if (d.facts.inputs === 'lapLine' && r.role !== 'lap' && !(r.role === 'marshal' && d.facts.marshal))
          say('bad', 'lapLineOnly', Facts.cannot(d.facts, s) || `${Facts.the(d.facts)} can only be a lap line, not a ${S.roleText(r)}`, r);
      }
      roles.forEach((r, i) => {
        if (roles.findIndex(x => same(x, r)) < i)
          say('bad', 'roleTwice', `The ${S.roleText(r)}${r.lane ? ` of lane ${r.lane}` : ''} is set twice`, r);
        if (roles.findIndex(x => x.device === r.device && x.input === r.input) < i)
          say('bad', 'inputTwice', `One sensor cannot be two things: ${get(r.device)?.name || r.device} ${r.input.replace(':', ' ')}`, r);
        if (r.role !== 'marshal' && !need.some(n => same(n, r)))
          say('warn', 'roleUnused', `The ${S.roleText(r)} is not used on this stage`, r);
      });
      const used = taken(o.stages || [], o.settings, s.id);
      for (const r of roles) {
        const other = r.role !== 'marshal' && used.get(r.device + '|' + r.input);
        if (other)
          say(
            'bad',
            'inputTwice',
            `${get(r.device)?.name || r.device} ${r.input.replace(':', ' ')} already times stage ${other.stage} ${other.name}`,
            r
          );
      }
      const why = f ? Facts.cannot(f, s) : '';
      if (why && !out.some(x => x.code === 'lapLineOnly')) say('bad', 'lapLineOnly', why);
      const must = S.missingRoles(s, roles);
      for (const n of need)
        if (!roles.some(r => same(r, n))) {
          const needed = must.some(m => same(m, n));
          say(needed ? 'bad' : 'warn', 'roleMissing', `${roleName(n)} has no sensor${needed ? '' : ': it is not timed'}`, n);
        }
    }

    if (f) {
      const cfg = cfgFor(apply(s, src, f, get)),
        start = o.startType || cfg.run.startType;
      if (Facts.needsFlying(f, start) && !why(out))
        say('bad', 'needsFlying', `${Facts.the(f)} cannot run a ${START[start]}: this stage needs a flying start`);
      if (src.outputs?.lights && !f.lights) say('bad', 'noLights', `${Facts.the(f)} has no start lights`);
      if (src.outputs?.power && !f.power) say('bad', 'noPower', `${Facts.the(f)} cannot switch the power of a stage`);
      if (src.outputs?.marshal && !f.marshal) say('bad', 'noMarshal', `${Facts.the(f)} has no marshal button`);
      // (what only the device itself can tell: how its pins and its relays are divided)
      for (const x of main?.issues?.(s, src, { ...cfg, run: { ...cfg.run, startType: start } }) || []) say(x.level, 'board', x.text);
    }
    if (o.settings && o.stages) {
      const key = Keys.keyOf(s, o.settings),
        twin = key && o.stages.find(x => x.stage < s.stage && x.id !== s.id && Keys.keyOf(x, o.settings) === key);
      if (twin) say('warn', 'keyTwice', `${key} is also the key of stage ${twin.stage}`);
    }
    return out;
  }
  // (a stage the device cannot time at all needs no other start)
  const why = (l: readonly SF.StageIssue[]) => l.some(x => x.code === 'lapLineOnly');

  // the devices of a stage, and whether all of them answer
  const devicesOf = (src: SF.StageSource) => [...new Set([src.device, ...(src.roles || []).map(r => r.device)])];
  const answers = (src: SF.StageSource | null, get: Find) =>
    !!src &&
    devicesOf(src).every(id => {
      const d = get(id);
      return !!d && d.connected && !d.status.silent;
    });

  function view(
    s: SF.RallyStage,
    settings: Settings,
    list: readonly SF.RallyStage[] = known,
    get: Find = registry().get
  ): SF.StageHardware {
    const src = sourceOf(s, settings),
      device = src ? get(src.device) : null,
      stage = apply(s, src, device?.facts, get),
      issues = check(s, src, { stages: list, settings, get, startType: startOf(stage) });
    if (src && !issues.some(i => i.level === 'bad'))
      for (const id of devicesOf(src)) {
        const d = get(id)!;
        if (!d.connected) issues.push({ level: 'bad', code: 'notConnected', text: `${d.name} is not connected` });
        else if (d.status.silent)
          issues.push({
            level: 'bad',
            code: 'notConnected',
            text: `${d.name}: ${d.status.text[0].toLowerCase() + d.status.text.slice(1)}`
          });
        else if (d.status.state !== 'ok') issues.push({ level: 'warn', code: 'device', text: `${d.name}: ${d.status.text.toLowerCase()}` });
      }
    // (a key and an imaginary car need no test)
    if (src && !src.tested && !issues.length && device?.facts.inputs !== 'next' && !device?.facts.virtual)
      issues.push({ level: 'warn', code: 'notTested', text: 'Its sensors are not tested yet' });
    // (these only show the lights: never more than amber)
    for (const text of Repeat.check(s, settings, get, list)) issues.push({ level: 'warn', code: 'repeat', text });
    const inputs = device ? device.inputs(stage) : [],
      byKey = device?.facts.inputs === 'next',
      // (every split the organiser asked for, also the ones without a sensor: here they get one)
      roles = beams({ ...stage, splits: s.splits }).map(at => {
        const r = src?.roles.find(x => same(x, at)),
          own = device?.facts.virtual ? inputs.find(i => i.role && same(i as SF.RallyRoleAt, at)) : byKey ? inputs[0] : undefined,
          d = r ? get(r.device) : device,
          input = r ? d?.inputs(stage).find(i => i.id === r.input) : own;
        return {
          at,
          label: roleName(at),
          input: r?.input || own?.id || '',
          device: r?.device || src?.device || '',
          where: input?.label || ''
        };
      }),
      policy = settings.backupKeys || 'fails';
    return {
      stage,
      startType: startOf(stage),
      source: src,
      device,
      roles,
      issues,
      level: issues.some(i => i.level === 'bad') ? 'bad' : issues.length ? 'warn' : 'ok',
      key: Keys.keyOf(s, settings),
      repeats: [...new Set(Repeat.of(settings, s.id).map(x => get(x.device)?.name || ''))].filter(Boolean),
      keyNow: byKey || (policy !== 'never' && !!src && !answers(src, get))
    };
  }
  const views = (settings: Settings, list: readonly SF.RallyStage[] = known, get: Find = registry().get) =>
    list.map(s => view(s, settings, list, get));

  // ---- changes ----
  // The roles a device would have on a stage: a board by what its pins say they are (one group of pins per stage), a lap counter its first free lanes, a Trackmate
  // a free sensor for each timing point, in the order the car passes them.
  function suggest(s: SF.RallyStage, d: SF.DeviceInstance, settings: Settings, list: readonly SF.RallyStage[] = known): SF.StageRole[] {
    if (d.facts.inputs === 'next' || d.facts.virtual || Facts.cannot(d.facts, s)) return [];
    const used = taken(list, settings, s.id),
      free = d.inputs(s).filter(i => i.role === 'marshal' || !used.has(d.id + '|' + i.id)),
      need = beams(s),
      give = (r: SF.RallyRoleAt, i: SF.DeviceInput): SF.StageRole => ({
        role: r.role,
        ...(r.lane ? { lane: r.lane } : {}),
        device: d.id,
        input: i.id
      });
    let best: SF.StageRole[] = [];
    if (d.facts.inputs === 'lapLine') {
      const lanes = free.filter(i => !i.role);
      best = need.filter(r => r.role === 'lap').flatMap((r, i) => (lanes[i] ? [give(r, lanes[i])] : []));
    } else if (d.facts.inputs === 'sensors') {
      const sensors = free.filter(i => !i.role),
        isSplit = (r: SF.RallyRoleAt) => r.role.startsWith('split'),
        spare = Math.max(0, sensors.length - need.filter(r => !isSplit(r)).length);
      let k = 0;
      best = need.filter(r => !isSplit(r) || k++ < spare).flatMap((r, i) => (sensors[i] ? [give(r, sensors[i])] : []));
    } else {
      for (const g of new Set(free.map(i => i.group || ''))) {
        const mine = free.filter(i => (i.group || '') === g),
          got = need.flatMap(r => {
            const hit = mine.find(i => i.role === r.role && (!r.lane || i.lane === r.lane));
            return hit ? [give(r, hit)] : [];
          }),
          button = mine.find(i => i.role === 'marshal');
        if (got.length > best.filter(r => r.role !== 'marshal').length) best = button ? [...got, give({ role: 'marshal' }, button)] : got;
      }
      // (two cars at once, and no group with both lanes: a lap line of one lane from one group for each)
      if (twoCars(s) && !best.length) {
        const lines = free.filter((i, n) => i.group && i.role === 'lap' && !i.lane && free.findIndex(x => x.group === i.group && x.role === 'lap') === n).slice(0, 2), // prettier-ignore
          buttons = lines.map(i => free.find(x => x.group === i.group && x.role === 'marshal'));
        if (lines.length === 2) {
          best = lines.map((i, n) => give({ role: 'lap', lane: (n + 1) as SF.RallyLane }, i));
          buttons.forEach(
            (b, n) => b && best.push(give({ role: 'marshal', ...(buttons[0] && buttons[1] ? { lane: (n + 1) as SF.RallyLane } : {}) }, b))
          );
        }
      }
    }
    const call =
      (d.facts.inputs === 'lapLine' || d.facts.inputs === 'sensors') && best.length ? free.find(i => i.role === 'marshal') : undefined;
    return call ? [...best, give({ role: 'marshal' }, call)] : best;
  }
  // A stage gets a source (null: none any more). An input it takes from another stage is taken away there; a changed source has to be tested again.
  function assign(
    settings: Settings,
    s: SF.RallyStage,
    next: Partial<SF.StageSource> | null,
    list: readonly SF.RallyStage[] = known,
    get: Find = registry().get
  ): Map {
    const map: Map = { ...mapOf(settings) },
      old = map[s.id];
    if (!next) {
      if (old?.key) map[s.id] = { device: '', roles: [], key: old.key };
      else delete map[s.id];
      return map;
    }
    const d = get(next.device || old?.device || ''),
      f = d?.facts,
      src: SF.StageSource = {
        device: next.device || old?.device || '',
        roles: next.roles || (d && next.device !== old?.device ? suggest(s, d, settings, list) : old?.roles) || []
      };
    const outputs = next.outputs || {
      lights: !!f?.lights && !f.virtual,
      power: !!f?.power && !f.virtual,
      marshal: !!f?.marshal && src.roles.some(r => r.role === 'marshal')
    };
    if (Object.values(outputs).some(Boolean)) src.outputs = outputs;
    // (a flying start only while this device times it: asked for, or the device can do no other)
    const asked = next.flying ?? (src.device === old?.device && old.flying);
    if (f ? Facts.needsFlying(f, startOf(s)) || (asked && startOf(s) !== 'flying' && f.starts.includes('flying')) : next.flying) src.flying = true; // prettier-ignore
    const key = next.key ?? old?.key;
    if (key) src.key = key;
    map[s.id] = src;
    const mine = new Set(src.roles.filter(r => r.role !== 'marshal').map(r => r.device + '|' + r.input));
    for (const x of list) {
      const other = map[x.id];
      if (x.id === s.id || !other || !other.roles.some(r => mine.has(r.device + '|' + r.input))) continue;
      const { tested: _old, ...rest } = other;
      map[x.id] = { ...rest, roles: other.roles.filter(r => !mine.has(r.device + '|' + r.input)) };
    }
    return map;
  }
  // a key, the usual one again (''), or a test that passed: the source itself stays as it is
  function patch(settings: Settings, s: SF.RallyStage, p: { key?: string; tested?: number }): Map {
    const old = mapOf(settings)[s.id] || { device: '', roles: [] },
      next = { ...old, ...p };
    if (p.key === '' || p.key === Keys.usual(s.stage)) delete next.key;
    return { ...mapOf(settings), [s.id]: next };
  }

  // ---- an evening ----
  // The stage as an evening runs it: as its source makes it. One that nothing times is timed by hand, with the lights on the screen.
  function forHall(s: SF.RallyStage, settings: Settings, get: Find = registry().get): SF.RallyStage {
    const src = sourceOf(s, settings);
    return apply(s, src || { device: Keys.ID, roles: [] }, src ? get(src.device)?.facts : Facts.of(Keys.ID), get);
  }
  // Every stage bound to its device. The caller gives its clock and takes crossing(), status() and notice(); it hands on the engine's commands, what the
  // desks do (for the virtual hall) and a tick at least every 50 ms. The stages it runs must be the ones of forHall(): stages of this object.
  function bindAll(
    list: readonly SF.RallyStage[],
    settings: () => Settings,
    sink: SF.DeviceSink,
    o: Omit<SF.DeviceBindOptions, 'cfg' | 'device' | 'outputs'> & { cfgOf?: (stage: number) => SF.RallyStageCfg } = {}
  ) {
    const D = registry(),
      get: Find = D.get,
      { cfgOf, ...rest } = o,
      last = new Map<number, number>(),
      // the desks (stage/lane) that wait for a crossing of a box that says nothing in between: since when, and whether the desk was asked about it
      waits = new Map<string, { stage: number; lane: number | undefined; us: number; attempt: number | null; asked: boolean }>();
    const hear: SF.DeviceSink = {
      ...sink,
      nowUs: () => sink.nowUs(),
      notice: n => sink.notice?.(n),
      status: s => sink.status(s),
      crossing(c) {
        if (c.role !== 'marshal') last.set(c.stage, c.tUs);
        if (c.role !== 'marshal' && c.source !== Keys.ID)
          for (const w of waits.values())
            if (w.stage === c.stage && (!c.lane || !w.lane || w.lane === c.lane)) {
              w.us = c.tUs;
              w.asked = false;
            }
        sink.crossing(c);
      }
    };
    const wire = (s: SF.RallyStage) => {
      const src = sourceOf(s, settings()),
        stage = forHall(s, settings(), get);
      return {
        stage,
        src,
        bound: src
          ? D.bindStage(stage, src.roles, hear, {
              ...rest,
              cfg: cfgOf?.(s.stage) || cfgFor(stage),
              device: src.device,
              outputs: src.outputs
            })
          : null
      };
    };
    const made = list.map(wire);
    const at = (n: number) => made.find(m => m.stage.stage === n) || null;
    const byKey = (src: SF.StageSource | null) => !!src && get(src.device)?.facts.inputs === 'next';
    // Nobody can tell a dead DS from one that no car passes. After a while without a crossing in a run the desk asks, and the key of the stage counts too
    // (a crossing that does come within a moment of the press is the same one: keyboardMergeMs).
    const DOUBT_US = 30e6;
    const doubt = (n: number, nowUs = sink.nowUs()) => [...waits.values()].some(w => w.stage === n && nowUs - w.us >= DOUBT_US);
    const hears = (n: number, src: SF.StageSource | null) => answers(src, get) && !doubt(n);
    // the backup keys: a press of a stage's key while its source does not answer (or always)
    const hall = D.toHall(sink),
      off = D.onEvent((id, e) => {
        if (id !== Keys.ID) return;
        const m = at(Number(e.input.slice(4)));
        if (!m || byKey(m.src) || !Keys.counts(settings(), hears(m.stage.stage, m.src))) return;
        hear.crossing({ stage: m.stage.stage, role: 'next', tUs: hall(e.at), source: Keys.ID });
      });
    return {
      stages: made.map(m => m.stage),
      view: (n: number) => {
        const s = list.find(x => x.stage === n);
        return s ? view(s, settings(), list, get) : null;
      },
      /** what a stage is bound to */
      source: (n: number) => at(n)?.src || null,
      facts: (n: number) => get(at(n)?.src?.device || '')?.facts || null,
      /** µs of the last crossing of a stage, on the clock of the hall */
      last: (n: number) => last.get(n) ?? null,
      /** whether the key of a stage counts now: '' or why not */
      whyNoKey(n: number): string {
        const src = at(n)?.src || null;
        if (byKey(src) || Keys.counts(settings(), hears(n, src))) return '';
        return settings().backupKeys === 'never'
          ? 'The backup keys are off (App Settings › Timing hardware › Keyboard).'
          : `${get(src!.device)?.name || 'Its source'} times this stage: the key only counts while it does not answer.`;
      },
      /** the other stages with the same marshal's button (a Trackmate has one for all) */
      sameButton(n: number): number[] {
        const of = (x: number) => (at(x)?.src?.roles || []).filter(r => r.role === 'marshal').map(r => r.device + '|' + r.input),
          mine = of(n);
        return made.map(m => m.stage.stage).filter(x => x !== n && of(x).some(b => mine.includes(b)));
      },
      /** whether the device that has the start lights of a stage does not answer now */
      silent(n: number): boolean {
        const src = at(n)?.src;
        return !!src && !answers({ ...src, roles: [] }, get);
      },
      /** a stage whose source is not the one it was bound to any more */
      moved: (n: number) => {
        const s = list.find(x => x.stage === n);
        return !!s && !sameSource(at(n)?.src || null, sourceOf(s, settings()));
      },
      /** binds a stage again, to the source it has now */
      rewire(n: number) {
        const i = made.findIndex(m => m.stage.stage === n);
        if (i < 0) return;
        made[i].bound?.off();
        made[i] = wire(list.find(s => s.stage === n)!);
        last.delete(n);
        for (const [id, w] of waits) if (w.stage === n) waits.delete(id);
      },
      command(c: SF.RallyDeskCommand, nowUs: number) {
        at(c.stage)?.bound?.command(c, nowUs);
      },
      desk(d: SF.DeviceDeskHint) {
        // (a crossing is due: the car drives, or it comes to the line for a flying start. A new attempt counts from its own beginning.)
        const m = at(d.stage),
          id = d.stage + '/' + (d.lane || ''),
          due = !d.held && (d.state === 'Running' || (d.state === 'Ready' && startOf(m?.stage || list[0]) === 'flying'));
        if (!due || !get(m?.src?.device || '')?.facts.mute) waits.delete(id);
        else if (waits.get(id)?.attempt !== d.attempt)
          waits.set(id, { stage: d.stage, lane: d.lane, us: sink.nowUs(), attempt: d.attempt, asked: false });
        m?.bound?.desk?.(d);
      },
      tick(nowUs: number) {
        for (const w of waits.values())
          if (nowUs - w.us >= DOUBT_US && !w.asked) {
            w.asked = true;
            const src = at(w.stage)!.src!,
              key = Keys.keyOf(at(w.stage)!.stage, settings());
            sink.notice?.({ stage: w.stage, device: src.device, kind: 'box', text: `${get(src.device)?.name || 'The box'} gave no crossing${w.lane ? ` on lane ${w.lane}` : ''} for ${DOUBT_US / 1e6} seconds. Is it still running?${key && settings().backupKeys !== 'never' ? ` ${key} counts too now.` : ''}` }); // prettier-ignore
          }
        for (const m of made) m.bound?.tick?.(nowUs);
      },
      off() {
        off();
        for (const m of made) m.bound?.off();
      }
    };
  }

  const api = {
    COLOURS,
    setProvider,
    provider: () => provider,
    load,
    stages,
    fromRecords,
    colourOf,
    beams,
    roleName,
    describe,
    numbers,
    sourceOf,
    apply,
    forHall,
    refused,
    cfgFor,
    startOf,
    taken,
    check,
    view,
    views,
    suggest,
    assign,
    patch,
    bindAll
  };
  root.StageSources = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var StageSources: typeof StageSourcesLib;
