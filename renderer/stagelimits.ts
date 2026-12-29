// What the timing of a stage cannot do (SlotForge Rally): the rules of the rulebook that change nothing there, in words with the reason, which stages have a
// relay for the track power, and the table of the Help. All of it follows from the facts of a device (devicefacts.ts) and its outputs, never from its name.
//   can()       what a kind of timing can do, from its facts
//   relay()     whether something switches the track power of a stage: only then the app may say that the power is off
//   of()        the rules that do nothing on a stage, as lines
//   together()  the lines of several stages, each line once with its stages
//   lines()     both of these for a page, with the boxes that have one bridge
//   bridges()   the boxes with one timing bridge that time more than one stage
//   stopText()  what a hall stop does tonight
//   tableHtml() "What works on which timing hardware" (help.ts)
// Pure: no page.
const StageLimitsLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  // (asked when it is used: the Help and the hall load before the devices)
  const F = (): typeof DeviceFactsLib => (node ? require!('./devicefacts.js') : root.DeviceFacts);
  type Facts = SF.DeviceFacts;
  const startOf = (s: SF.RallyStage) => ((node ? require!('./stagesources.js') : root.StageSources) as typeof StageSourcesLib).startOf(s);
  type View = Pick<SF.StageHardware, 'stage' | 'startType' | 'source' | 'device'> & { repeats?: readonly string[] };
  type Rules = Pick<SF.RallyCfg, 'run' | 'timing'>;
  interface Limit {
    id: 'power' | 'start' | 'lights' | 'jump' | 'marshal' | 'splits';
    /** the rule, as the first words of the line */
    title: string;
    text: string;
  }
  const list = (a: readonly (string | number)[]) => (a.length > 1 ? `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}` : `${a[0] ?? ''}`); // prettier-ignore
  const inOrder = (a: readonly number[]) => [...new Set(a)].sort((x, y) => x - y);
  const stagesText = (a: readonly number[]) => `${a.length === 1 ? 'stage' : 'stages'} ${list(inOrder(a))}`;

  function can(f: Facts) {
    const standing = f.starts.includes('standing');
    return {
      loop: !F().cannot(f, { type: 'lapLoop' } as SF.RallyStage),
      beams: !F().cannot(f, { type: 'pointToPoint', startFinish: true } as SF.RallyStage),
      // (a device that says nothing about splits: a lap line sees none)
      splits: (f as Facts & { splits?: boolean }).splits ?? f.inputs !== 'lapLine',
      flying: f.starts.includes('flying'),
      standing,
      lights: f.lights,
      // a jump start is seen by a sensor, not by a key
      jump: standing && f.inputs !== 'next',
      byPower: f.starts.includes('power'),
      power: f.power,
      // a box without outputs per stage has one button, for everything it times
      marshal: !f.marshal ? '' : f.lights || f.power ? 'stage' : 'box'
    };
  }

  // The settings say that a stage uses the relay, but its group of pins can be without one. Only a connected board tells; what it said last is remembered.
  const pins = new Map<string, boolean>();
  function relay(v: Pick<View, 'stage' | 'source' | 'device'>): boolean {
    const d = v.device;
    if (d?.facts.virtual) return true;
    if (!v.source?.outputs?.power || !d?.facts.power) return false;
    if (!d.outputState) return true;
    const key = `${d.id}|${v.stage.id}`;
    if (d.connected) pins.set(key, d.outputState(v.stage.id)?.power !== undefined);
    return pins.get(key) ?? true;
  }

  /** raw: the stage as it was made, when its timing source changed it (its splits) */
  function of(v: View, cfg: Rules, raw: Pick<SF.RallyStage, 'splits'> & Partial<SF.RallyStage> = v.stage): Limit[] {
    if (v.source && !v.device) return []; // (its device is gone: that is said already)
    const f = v.device?.facts || F().of('keyboard'),
      c = can(f),
      { run } = cfg,
      start = v.startType,
      own = v.source?.flying && raw !== v.stage && raw.overrides ? startOf(raw as SF.RallyStage) : null,
      out: Limit[] = [];
    if (f.virtual) return out;
    const say = (id: Limit['id'], title: string, text: string) => void out.push({ id, title, text });
    // (a flying start only while this times it: the device can do no other, or it is a choice, also one that an older version made for every lap counter)
    if (v.source?.flying)
      say('start', 'Start type', own && F().needsFlying(f, own)
          ? `${F().the(f)} cannot do the start of the rulebook. Every car has a flying start: no start lights, and no jump start.`
          : `It is set to a flying start while ${f.unit} times it: no start lights, and no jump start. For a standing start, take the tick off at "What times this stage".`); // prettier-ignore
    if (!relay(v)) {
      say('power', 'Track power', 'No relay switches it: it stays on, also at max time and at a hall stop. Take the car off by hand.');
      if (start === 'power') say('start', 'Start on track power', 'No relay switches the power: the clock starts when you press Start.');
    }
    if (start === 'standing') {
      if (!(v.source?.outputs?.lights && f.lights)) say('lights', 'Start lights', v.repeats?.length ? `They count down on the screen. The lamps on ${v.repeats.join(' and ')} show them too, and can be a moment later.` : 'There are none at the stage: they are on the screen.'); // prettier-ignore
      if (!c.jump && run.jump.mode !== 'ignore') say('jump', 'Jump start', 'No sensor sees it. The Director gives the penalty by hand.'); // prettier-ignore
    }
    if (run.marshalButton !== 'ignore' && !v.source?.outputs?.marshal) say('marshal', 'Marshal button', 'There is none here. Stop the car in Hall Control.'); // prettier-ignore
    if (raw.splits > 0 && cfg.timing.splits === 'beamsAndLaps' && !c.splits)
      say('splits', 'Splits', `${F().the(f)} cannot time them here.`); // prettier-ignore
    // (a split without a sensor is taken off the stage by its timing source)
    else if (raw.splits > v.stage.splits && cfg.timing.splits === 'beamsAndLaps')
      say('splits', 'Splits', 'A split without a sensor is not timed.');
    return out;
  }
  /** each line once, with the stages it is about */
  function together(all: readonly { stage: number; limits: readonly Limit[] }[]): (Limit & { stages: number[] })[] {
    const out = new Map<string, Limit & { stages: number[] }>();
    for (const { stage, limits } of all)
      for (const l of limits) {
        const had = out.get(l.title + l.text);
        if (had) had.stages.push(stage);
        else out.set(l.title + l.text, { ...l, stages: [stage] });
      }
    return [...out.values()];
  }
  /** a box with one timing bridge, and stages that share it: every car has to pass under that bridge */
  function bridges(views: readonly Pick<View, 'stage' | 'source' | 'device'>[]): { id: string; stages: number[]; text: string }[] {
    const by = new Map<string, { name: string; stages: number[] }>();
    for (const v of views) {
      if (!v.source || !v.device?.facts.oneBridge) continue;
      const x = by.get(v.device.id) || { name: v.device.name, stages: [] };
      x.stages.push(v.stage.stage);
      by.set(v.device.id, x);
    }
    return [...by].filter(([, x]) => x.stages.length > 1).map(([id, x]) => ({ id, stages: inOrder(x.stages), text: `One ${x.name} has one timing bridge: ${stagesText(x.stages)} must ${x.stages.length === 2 ? 'both' : 'all'} pass under it.` })); // prettier-ignore
  }

  /** all of it for a page: what does nothing here, and the bridges that stages share. raws: the stages as they were made */
  function lines(
    views: readonly View[],
    cfgOf: (v: View) => Rules,
    raws: readonly (Pick<SF.RallyStage, 'id' | 'stage' | 'splits'> & Partial<SF.RallyStage>)[] = []
  ): { title: string; text: string }[] {
    const all = together(
      views.map(v => ({
        stage: v.stage.stage,
        limits: of(
          v,
          cfgOf(v),
          raws.find(s => s.id === v.stage.id && s.stage === v.stage.stage)
        )
      }))
    );
    return [
      ...all.map(l => ({ title: l.title + (l.stages.length < views.length ? ` on ${stagesText(l.stages)}` : ''), text: l.text })),
      ...bridges(views).map(b => ({ title: 'One timing bridge', text: b.text }))
    ];
  }

  /** what a hall stop does, before it is done; power: a relay switches that stage */
  function stopText(stages: readonly { stage: number; name: string; power: boolean }[]): string {
    const live = stages.filter(s => !s.power),
      off = stages.filter(s => s.power).map(s => s.stage),
      clock = ' A car that is running keeps its clock: continue it, or give it a re-run.';
    if (!live.length) return `Every stage loses its power and every countdown stops.${clock}`;
    return `Every countdown stops. ${off.length ? `The power goes off on ${stagesText(off)}.` : 'No relay switches the track power.'} ${
      off.length ? `${list(live.map(s => `Stage ${s.stage} ${s.name}`))} still ${live.length === 1 ? 'has' : 'have'} power` : 'Every track still has power' // prettier-ignore
    }: take the cars off by hand, or use the switch of the track supply.${clock}`;
  }
  const STILL_ON = 'The track still has power: take the car off by hand.';

  // ---- the table of the Help ----
  const KINDS: readonly [kind: string, name: string][] = [['board', 'Rally board'], ['ds', 'DS'], ['trackmate', 'Trackmate'], ['keyboard', 'Keyboard']]; // prettier-ignore
  type Can = ReturnType<typeof can>;
  const ROWS: readonly [what: string, cell: (c: Can) => boolean | string][] = [
    ['Lap loop', c => c.loop],
    ['Start and finish sensors', c => c.beams],
    ['Splits', c => c.splits],
    ['Flying start', c => c.flying],
    ['Standing start', c => c.standing && (c.lights ? 'with start lights' : 'lights on the screen')],
    ['Start on track power', c => c.byPower && (c.power ? 'with a relay' : 'no power is switched')],
    ['Sees a jump start', c => c.jump],
    ['Switches the track power', c => c.power && 'with a relay'],
    ['Marshal button', c => (c.marshal === 'box' ? 'one for all its stages' : !!c.marshal)]
  ];
  const table = () =>
    ROWS.map(([what, cell]) => ({
      what,
      cells: KINDS.map(([kind]) => cell(can(F().of(kind)))).map(x => (x === true ? 'yes' : x || 'no'))
    }));
  const tableHtml = () =>
    `<div class="help-table"><table><thead><tr><th></th>${KINDS.map(([, name]) => `<th>${name}</th>`).join('')}</tr></thead><tbody>${table()
      .map(r => `<tr><th scope="row">${r.what}</th>${r.cells.map(x => `<td${x === 'no' ? ' class="no"' : ''}>${x}</td>`).join('')}</tr>`)
      .join('')}</tbody></table></div>`;

  const api = { can, relay, of, together, lines, bridges, stagesText, stopText, STILL_ON, KINDS, table, tableHtml };
  root.StageLimits = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var StageLimits: typeof StageLimitsLib;
