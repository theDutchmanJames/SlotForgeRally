// The start lights of a stage shown once more, on lamps of a Rally board somewhere else in the hall: for the audience, or on the far side of a large track.
// These lamps only show. The start, the jump start and the times stay with what times the stage, so a board that is lost here never stops or delays a run.
//   settings.lightRepeats   by the id of the stage: which groups of lamps show its lights (and of which lane, with two cars at once)
//   stateOf()               what a stage shows now, from its desk; the board that has the start lights itself is asked instead (lampsOf)
//   check()                 what is worth a look: a board that is away, lamps that belong to another stage
//   create()                follows the stages: show() at every tick of the hall, off() at its end
// Pure: no page.
const LightRepeatLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  type Settings = SF.Settings;
  type Find = (id: string) => SF.DeviceInstance | null;
  const AGAIN_MS = 250; // how often lamps that should be right already are looked at (a board that was away, or was in its safe state)

  const of = (settings: Settings | null | undefined, stage: string): SF.LightRepeat[] => {
    const l = settings?.lightRepeats?.[stage];
    return Array.isArray(l) ? l.filter(x => x && typeof x.device === 'string' && !!x.device && typeof x.group === 'string') : [];
  };
  const keyOf = (x: Pick<SF.LightRepeat, 'device' | 'group'>) => x.device + '|' + x.group;
  /** the setting with another choice for one stage */
  function set(settings: Settings, stage: string, list: readonly SF.LightRepeat[]): Record<string, SF.LightRepeat[]> {
    const { [stage]: _old, ...rest } = settings.lightRepeats || {};
    return list.length ? { ...rest, [stage]: [...list] } : rest;
  }
  /** a board got another letter */
  const rename = (settings: Settings, from: string, to: string): Record<string, SF.LightRepeat[]> =>
    Object.fromEntries(
      Object.keys(settings.lightRepeats || {}).map(s => [s, of(settings, s).map(x => (x.device === from ? { ...x, device: to } : x))])
    );
  const uses = (settings: Settings, device: string) =>
    Object.keys(settings.lightRepeats || {}).some(s => of(settings, s).some(x => x.device === device));
  /** every group of lamps of the devices */
  const places = (devices: readonly SF.DeviceInstance[]) => devices.flatMap(d => (d.lamps?.() || []).map(lamps => ({ device: d, lamps })));
  /** '5 reds + green' */
  const lampsText = (l: Pick<SF.DeviceLamps, 'reds' | 'green'>) =>
    [l.reds ? `${l.reds} ${l.reds === 1 ? 'red' : 'reds'}` : '', l.green ? 'green' : ''].filter(Boolean).join(' + ') || 'no lamps';

  // ---- what is lit ----
  type Desk = Pick<SF.RallyDeskView, 'state' | 'held' | 'lights'> & { stopped?: boolean };
  // '0' dark, '1'–'5' reds, 'G' green, 'S' all reds (a jump start, or the marshal stopped the car)
  function stateOf(d: Desk): string {
    if (d.state === 'JumpStart' || d.held || d.stopped) return 'S';
    if (d.lights.green) return 'G';
    return d.state === 'Countdown' ? String(Math.min(5, d.lights.reds)) : '0';
  }
  // of two desks that share the lamps (both lanes, one track as two stages): a stop before a countdown, a countdown before a green
  const rank = (s: string) => (s === 'S' ? 9 : s === '0' ? 0 : /^[1-5]$/.test(s) ? 1 + Number(s) : 1);
  const most = (a: string, b: string) => (rank(b) > rank(a) ? b : a);

  // ---- what is worth a look ----
  function check(
    stage: Pick<SF.RallyStage, 'id'>,
    settings: Settings,
    get: Find,
    stages: readonly Pick<SF.RallyStage, 'id' | 'stage' | 'name'>[] = []
  ): string[] {
    return of(settings, stage.id).flatMap(x => {
      const d = get(x.device),
        l = d?.lamps?.().find(g => g.group === x.group),
        owner = l?.stage && stages.find(s => s.id === l.stage),
        other = stages.find(s => s.id !== stage.id && of(settings, s.id).some(y => keyOf(y) === keyOf(x)));
      if (!d) return ['The extra lights are on a device that is not known any more'];
      const name = `The extra lights on ${d.name}`;
      if (!l || !(l.reds || l.green)) return [`${name}: slot ${x.group} has no lamps`];
      if (l.stage === stage.id) return [`${name}: slot ${x.group} has the start lights of this stage itself now`];
      if (l.stage) return [`${name}: slot ${x.group} is of ${owner ? `stage ${owner.stage} ${owner.name}` : 'another stage'}, so it does not show this one`]; // prettier-ignore
      if (!d.connected) return [`${name} stay dark: it is not connected`];
      if (d.status.silent) return [`${name} stay as they are: it does not answer`];
      return other ? [`${name}: slot ${x.group} also shows stage ${other.stage} ${other.name}`] : [];
    });
  }

  // ---- the lamps follow ----
  type Told = { device: string; group: string; state: string; at: number; ok: boolean };
  // the lamps of a hall that is closed, until their boards say that they are out; a new hall goes on with them
  let fading: { left: Map<string, Told>; timer: any } | null = null; // any: an interval's id (Node can let go of it)
  const FADE_MS = 100,
    FADE_TRIES = 50;
  function create(o: { settings: () => Settings; get: Find; now?: () => number }) {
    const now = o.now || (() => performance.now()),
      // (what each group of lamps was told last; '0' for one that no stage shows any more, until its board has it)
      told = fading?.left || new Map<string, Told>();
    clearInterval(fading?.timer);
    fading = null;
    const send = (t: Told) => {
      t.at = now();
      try {
        t.ok = !!o.get(t.device)?.showLamps?.(t.group, t.state);
      } catch (x) {
        t.ok = false;
        console.error('The extra lights could not be set:', x);
      }
    };
    return {
      /** the desks of the stages that have extra lights, as they are now (a stage or lane without a car too) */
      show(desks: readonly { id: string; lane?: number; state: string }[]) {
        const want = new Map<string, { device: string; group: string; state: string }>(),
          settings = o.settings();
        for (const d of desks)
          for (const x of of(settings, d.id)) {
            const k = keyOf(x),
              had = want.get(k)?.state ?? '0';
            want.set(k, { device: x.device, group: x.group, state: !x.lane || !d.lane || x.lane === d.lane ? most(had, d.state) : had });
          }
        for (const [k, t] of told)
          if (!want.has(k)) {
            if (t.state === '0' && t.ok) told.delete(k);
            else want.set(k, { device: t.device, group: t.group, state: '0' });
          }
        for (const [k, w] of want) {
          const t = told.get(k);
          if (t && t.state === w.state && now() - t.at < AGAIN_MS) continue;
          const next = { ...w, at: 0, ok: false };
          told.set(k, next);
          send(next);
        }
      },
      /** the hall is closed: the lamps go out */
      off() {
        const left = new Map(told);
        told.clear();
        const go = () => {
          for (const [k, t] of left) {
            send(Object.assign(t, { state: '0' }));
            if (t.ok) left.delete(k);
          }
        };
        go();
        if (!left.size) return;
        let n = 0;
        const mine: NonNullable<typeof fading> = { left, timer: setInterval(() => {
          go();
          if (left.size && ++n < FADE_TRIES) return;
          clearInterval(mine.timer);
          if (fading === mine) fading = null;
        }, FADE_MS) }; // prettier-ignore
        if (mine.timer.unref) mine.timer.unref();
        clearInterval(fading?.timer);
        fading = mine;
      }
    };
  }

  const api = { of, set, rename, uses, keyOf, places, lampsText, stateOf, most, check, create };
  root.LightRepeat = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var LightRepeat: typeof LightRepeatLib;
