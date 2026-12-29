// The timing of a running hall (SlotForge Rally): tonight's stages bound to the devices that time them (stagesources.ts, devices.ts), and the words about it for
// the desks, the bar and the pages. Every screen reads the same thing here as the Status Light and the Timing Desk do: StageSources.view().
//   own()    a stage of the event as the organiser made it; the event itself has it as its timing source makes it (a DS: a flying start, no lights)
//   fit()    what a stage of the event must be for the source it has now
//   create() the evening: start(sink), the engine's commands and the desk hints go in, of(stage) and list() come out
const HallTimingLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const S: typeof RallyStageLib = node ? require!('../rally/stage.js') : root.RallyStage;
  // (these load after the hall)
  const Sources = (): typeof StageSourcesLib => (node ? require!('../stagesources.js') : root.StageSources);
  const Limits = (): typeof StageLimitsLib => (node ? require!('../stagelimits.js') : root.StageLimits);
  const Repeat = (): typeof LightRepeatLib => (node ? require!('../lightrepeat.js') : root.LightRepeat);
  const Devs = (): Pick<typeof DevicesLib, 'get'> => (node ? require!('../devices.js') : root.Devices);
  const Keys = (): typeof KeyboardDeviceLib => (node ? require!('../keyboarddevice.js') : root.KeyboardDevice);
  type EventStage = SF.RallyEventStage;
  type Night = ReturnType<typeof StageSourcesLib.bindAll>;
  // what a source decides about a stage
  const PARTS = ['lightsBy', 'powerRelay', 'marshalButton', 'keyboard', 'splits', 'overrides'] as const;
  type Parts = Pick<SF.RallyStage, (typeof PARTS)[number]>;
  const partsOf = (s: SF.RallyStage): Parts => ({ lightsBy: s.lightsBy, powerRelay: s.powerRelay, marshalButton: s.marshalButton, keyboard: s.keyboard, splits: s.splits, overrides: s.overrides }); // prettier-ignore

  const own = (s: EventStage): SF.RallyStage => S.clean({ ...s, ...(s.own as Partial<Parts> | undefined) });
  /** the parts of a stage that change with its source of now; null: it is right already */
  function fit(s: EventStage, settings: SF.Settings): Partial<EventStage> | null {
    const mine = own(s),
      to = partsOf(Sources().forHall(mine, settings));
    return JSON.stringify(partsOf(S.clean(s))) === JSON.stringify(to) ? null : { ...to, own: partsOf(mine) };
  }

  // the words for what a stage needs: 'lap beam', 'lap beams L1 & L2', 'start · split 1 · finish'
  function inputsOf(s: SF.RallyStage): string {
    if (s.startFinish) return ['start', ...Array.from({ length: s.splits }, (_, i) => `split ${i + 1}`), 'finish'].join(' · ');
    const splits = s.splits ? ` · ${s.splits === 1 ? '1 split' : s.splits + ' splits'}` : '';
    return (s.type === 'crossover' ? 'lap beams L1 & L2' : 'lap beam') + splits;
  }
  // a stage with what times it, as the desk says it
  function words(v: SF.StageHardware, lastPass: number | null, keyNow = v.keyNow, keys = true): SF.HallSource {
    const d = v.device,
      first = v.issues.find(i => i.level === v.level),
      byKey = !d || d.facts.inputs === 'next',
      lights = !!v.source?.outputs?.lights || !!d?.facts.virtual,
      power = Limits().relay(v),
      out = [lights ? 'lights' : v.startType === 'standing' ? 'lights on the screen' : '', power ? 'power' : ''].filter(Boolean);
    const short = {
      notConnected: keyNow && v.key ? `lost · ${v.key} times it` : 'not connected',
      device: (d?.status.short || d?.status.text || '').toLowerCase(),
      notTested: 'not tested yet',
      repeat: 'look at the extra lights',
      noSource: 'by hand'
    } as Partial<Record<SF.StageIssue['code'], string>>;
    return {
      id: d?.id || v.source?.device || '',
      kind: d?.kind || '',
      name: d?.name || (v.source ? 'Unknown device' : 'No source'),
      detail: d?.detail || '',
      state: v.level,
      text: first ? (short[first.code] ?? 'check it') : d?.status.short || 'ok',
      why: v.issues.map(i => i.text).join('. '),
      inputs: byKey ? (v.key ? `${v.key} is every beam` : 'typed times') : d.facts.inputs === 'lapLine' ? 'lap line' : inputsOf(v.stage), // (a Trackmate says which sensors)
      outputs: out.join(' · ') || 'no lights/power',
      lights,
      power,
      byHand: byKey,
      lastPass,
      key: keys || byKey ? v.key : '',
      keyNow
    };
  }

  function create(
    o: SF.HallTimingOptions & {
      event: () => SF.RallyEvent;
      cfgOf: (stage: number) => SF.RallyStageCfg;
      wallAt: (us: number) => number;
      lastUs?: (stage: number) => number | null;
    }
  ) {
    // (looked up once: this is asked at every tick)
    const R = Repeat(),
      D = Devs();
    const { settings, noise, references } = o,
      stages = o.event().stages.map(own);
    let night: Night | null = null,
      extra: ReturnType<typeof LightRepeatLib.create> | null = null; // the lamps that show the lights of a stage somewhere else
    const view = (n: number): SF.StageHardware | null => {
      const s = stages.find(x => x.stage === n);
      return s ? (night?.view(n) ?? Sources().view(s, settings(), stages)) : null;
    };
    // `seen`: the ones that were looked up already (a screen asks for the same stage in several places)
    const of = (n: number, seen?: Map<number, SF.HallSource | null>): SF.HallSource | null => {
      if (seen?.has(n)) return seen.get(n)!;
      const v = view(n),
        last = night?.last(n) ?? o.lastUs?.(n) ?? null;
      const x =
        v && words(v, last === null ? null : o.wallAt(last), night ? !night.whyNoKey(n) : v.keyNow, settings().backupKeys !== 'never');
      seen?.set(n, x);
      return x;
    };
    // what a stage shows: a stop comes first (it may be of another board than the one with the lights); else the board that counts down itself knows best
    const shownBy = (n: number, device: string | undefined, v: SF.RallyDeskView & { stopped: boolean }): string => {
      const is = R.stateOf(v);
      return is === 'S' || v.lightsOnScreen || !device ? is : (D.get(device)?.lampsOf?.(n, v.lane) ?? is);
    };
    const WORST = { ok: 0, warn: 1, bad: 2 };
    return {
      stages,
      of,
      /** the sources of tonight with the stages they time, the worst of what is wrong with them first */
      list(seen = new Map<number, SF.HallSource | null>()): SF.HallSourcePill[] {
        const out: SF.HallSourcePill[] = [];
        for (const s of stages) {
          const x = of(s.stage, seen)!,
            had = out.find(p => p.id === x.id);
          if (!had) {
            out.push({ id: x.id, kind: x.kind, name: x.name, detail: x.detail, stages: [s.stage], state: x.state, text: x.why || x.text });
            continue;
          }
          had.stages.push(s.stage);
          if (WORST[x.state] > WORST[had.state]) Object.assign(had, { state: x.state, text: x.why || x.text });
        }
        const keys = out.find(p => p.id === Keys().ID);
        if (keys) keys.detail = keys.stages.map(n => of(n, seen)!.key || 'typed times').join(', ');
        return out;
      },
      start(sink: SF.DeviceSink) {
        extra?.off();
        extra = R.create({ settings, get: D.get });
        night?.off();
        night = Sources().bindAll(stages, settings, sink, { cfgOf: o.cfgOf, entries: o.event().entries, seed: o.event().seed, ...(noise ? { noise } : {}), ...(references ? { references } : {}) }); // prettier-ignore
      },
      stop() {
        extra?.off();
        extra = null;
        night?.off();
        night = null;
      },
      moved: (n: number) => !!night?.moved(n),
      rewire: (n: number) => night?.rewire(n),
      whyNoKey: (n: number) => night?.whyNoKey(n) ?? '',
      sameButton: (n: number) => night?.sameButton(n) ?? [],
      silent: (n: number) => !!night?.silent(n),
      command: (c: SF.RallyDeskCommand, nowUs: number) => night?.command(c, nowUs),
      desk: (d: SF.DeviceDeskHint) => night?.desk(d),
      tick: (nowUs: number) => night?.tick(nowUs),
      /** at every tick: the extra lights show what each stage shows (desksOf: the desks of a stage as they are now) */
      extraLights(desksOf: (stage: number) => readonly { view: SF.RallyDeskView; stopped: boolean }[]) {
        if (!extra) return;
        const all = settings();
        extra.show(
          stages
            .filter(s => R.of(all, s.id).length)
            .flatMap(s => {
              const src = night?.source(s.stage);
              return desksOf(s.stage).map(({ view: v, stopped }) => ({
                id: s.id,
                ...(v.lane ? { lane: v.lane } : {}),
                state: shownBy(s.stage, src?.device, { ...v, stopped })
              }));
            })
        );
      },
      /** the stages whose extra lights are on a board that does not answer, with the words for it */
      extraLost: (): { stage: number; text: string }[] =>
        stages.flatMap(s => {
          const all = settings(),
            gone = R.of(all, s.id)
              .map(x => D.get(x.device))
              .find(d => d && (!d.connected || d.status.silent));
          return gone ? [{ stage: s.stage, text: `The extra lights on ${gone.name} do not answer. The stage goes on without them.` }] : [];
        })
    };
  }

  // The demo rally, and every other event that is only played: a stage nobody gave a source is timed by the virtual hall
  function fallback(event: Pick<SF.RallyEvent, 'simulated' | 'stages'>): NonNullable<SF.StageProvider['fallback']> {
    return stage => {
      const s = event.simulated && event.stages.find(x => x.id === stage.id);
      return s ? { device: 'virtual', roles: [], outputs: { lights: own(s).lightsBy === 'board', power: own(s).powerRelay } } : null;
    };
  }

  const api = { own, fit, inputsOf, words, create, fallback };
  root.HallTiming = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var HallTiming: typeof HallTimingLib;
