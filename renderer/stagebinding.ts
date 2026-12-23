// Which stage a stage widget shows (SlotForge Rally): this screen's stage (the standard: the live screen says at which stage it stands), a fixed stage,
// or the active stage: the one where something just happened. The choice is kept in the widget's options (stageFrom, stageNo, stageHold, stageLane), so it is saved
// and copied with the widget. Pure: no page, no clock; what a follower remembers is a small object of the screen.
const StageBindingLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  type Bind = SF.StageBinding;
  type Follow = SF.StageFollow;
  const FROM: [Bind['from'], string][] = [
    ['screen', "This screen's stage"],
    ['fixed', 'A fixed stage'],
    ['follow', 'Follow the active stage']
  ];
  const HOLD = { min: 2, max: 60, standard: 8 };
  const MAX_STAGES = 20;
  const whole = (v: unknown, lo: number, hi: number, dflt: number) => {
    const n = Math.round(Number(v));
    return v !== '' && v !== null && v !== undefined && Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : dflt;
  };

  // the settings of the choice, for the widget's option list
  const OPTIONS: SF.WidgetOptionSpec[] = [
    {
      key: 'stageFrom',
      label: 'Stage',
      type: 'select',
      choices: FROM,
      default: 'screen',
      rerender: true,
      hint: "This screen's stage: set per screen in Live Screens. A fixed stage: always that one. Follow the active stage: jumps to the stage where something just happened."
    },
    { key: 'stageNo', label: 'Fixed stage', type: 'number', min: 1, max: MAX_STAGES, step: 1, default: 1 },
    {
      key: 'stageHold',
      label: 'Follow: hold a stage for (seconds)',
      type: 'number',
      min: HOLD.min,
      max: HOLD.max,
      step: 1,
      default: HOLD.standard
    },
    {
      key: 'stageLane',
      label: 'Two cars at once',
      type: 'select',
      choices: [
        ['', 'Both cars'],
        ['1', 'Lane 1'],
        ['2', 'Lane 2']
      ],
      default: '',
      hint: 'For a stage with a car on each lane. Both cars: a widget that has one value, such as a name, shows the lane where most is going on.'
    }
  ];

  function of(w: { opt?: Record<string, unknown> } | null | undefined): Bind {
    const o = w?.opt || {},
      from = FROM.some(x => x[0] === o.stageFrom) ? (o.stageFrom as Bind['from']) : 'screen';
    return { from, stage: whole(o.stageNo, 1, MAX_STAGES, 1), hold: whole(o.stageHold, HOLD.min, HOLD.max, HOLD.standard), lane: whole(o.stageLane, 0, 2, 0) as Bind['lane'] }; // prettier-ignore
  }
  // the widget's options with another choice (the ones that are the standard are left out)
  function set<T extends { opt?: Record<string, unknown> }>(w: T, b: Partial<Bind>): T {
    const now = { ...of(w), ...b },
      { stageFrom: _f, stageNo: _n, stageHold: _h, stageLane: _l, ...rest } = w.opt || {};
    const opt = {
      ...rest,
      ...(now.from === 'screen' ? {} : { stageFrom: now.from }),
      ...(now.from === 'fixed' ? { stageNo: now.stage } : {}),
      ...(now.from === 'follow' && now.hold !== HOLD.standard ? { stageHold: now.hold } : {}),
      ...(now.lane ? { stageLane: String(now.lane) } : {})
    };
    return { ...w, opt };
  }

  // ---- the active stage ----
  // The car is on the clock, or its result has just come: this is never left for a stage where a car is only called or practises.
  const BUSY = ['countdown', 'jump', 'start', 'split', 'finish', 'maxTime', 'dnf'];
  const QUIET = ['call', 'practice', 'ready', 'void'];
  const RUNNING = ['Countdown', 'JumpStart', 'Running'];
  type At = Pick<SF.RallyFrameStage, 'stage' | 'state' | 'change'>;
  const weight = (s: At) => (BUSY.includes(s.change.kind) ? 2 : QUIET.includes(s.change.kind) ? 1 : 0);

  // One step of a follower: where it was (null: just opened), the stages now, and the moment. Gives the same object when nothing changed.
  function follow(was: Follow | null, stages: readonly At[], nowUs: number, holdSec: number = HOLD.standard): Follow | null {
    const newest = (list: readonly At[]) =>
      list.reduce<At | null>(
        (a, s) => (!a || s.change.us > a.change.us || (s.change.us === a.change.us && s.stage < a.stage) ? s : a),
        null
      );
    const cur = was && stages.find(s => s.stage === was.stage);
    if (!was || !cur) {
      // (a screen that opens: a car on the clock first, then whatever moved last)
      const s = newest(stages.filter(x => RUNNING.includes(x.state))) || newest(stages.filter(weight)) || stages[0];
      return s ? { stage: s.stage, sinceUs: nowUs, seen: seenOf(stages), n: s.change.n } : null;
    }
    // (something new here: it is held again from that moment)
    if (cur.change.n !== was.n) return { ...was, sinceUs: Math.max(was.sinceUs, Math.min(nowUs, cur.change.us)), n: cur.change.n };
    if (nowUs - was.sinceUs < holdSec * 1000000) return was;
    const fresh = stages.filter(s => s.stage !== was.stage && weight(s) && s.change.n !== was.seen[s.stage]),
      busy = fresh.filter(s => weight(s) === 2),
      to = newest(busy.length ? busy : RUNNING.includes(cur.state) ? [] : fresh);
    if (!to) return was;
    return { stage: to.stage, sinceUs: nowUs, seen: seenOf(stages), n: to.change.n };
  }
  const seenOf = (stages: readonly At[]) => Object.fromEntries(stages.map(s => [s.stage, s.change.n]));

  // ---- the stage of a widget on a screen ----
  // screen: { stage, follow }: the stage set for the screen (null: none), and the followers of this screen by how long they hold
  const screen = (stage: number | null = null): SF.StageScreen => ({ stage, follow: {} });
  function resolve(b: Bind, stages: readonly At[], scr: SF.StageScreen, nowUs: number): SF.StageChoice {
    const known = (n: number | null) => n !== null && stages.some(s => s.stage === n);
    if (!stages.length) return { stage: null, why: 'There are no stages in this rally.' };
    if (b.from === 'fixed') return known(b.stage) ? { stage: b.stage } : { stage: null, why: `This rally has no stage ${b.stage}.` };
    if (b.from === 'follow') {
      const f = follow(scr.follow[b.hold] || null, stages, nowUs, b.hold);
      if (f) scr.follow[b.hold] = f;
      return f ? { stage: f.stage } : { stage: null, why: 'There are no stages in this rally.' };
    }
    if (known(scr.stage)) return { stage: scr.stage };
    // (home practice on one stage: there is nothing to choose)
    if (stages.length === 1) return { stage: stages[0].stage };
    return { stage: null, why: scr.stage === null ? 'No stage set for this screen' : `This rally has no stage ${scr.stage}.` };
  }

  // ---- layouts ----
  type Layout = { widgets: { type: string; opt?: Record<string, unknown> }[] };
  // whether a layout needs a stage from the screen it is on (the Live Screens page marks a screen without one)
  const needsStage = (l: Layout, isStageWidget: (w: Layout['widgets'][number]) => boolean) =>
    l.widgets.some(w => isStageWidget(w) && of(w).from === 'screen');
  // 'stage': made for one stage, 'hall': for the whole hall
  const scopeOf = (l: Layout & { scope?: unknown }, isStageWidget: (w: Layout['widgets'][number]) => boolean): 'stage' | 'hall' =>
    l.scope === 'stage' || l.scope === 'hall' ? l.scope : needsStage(l, isStageWidget) ? 'stage' : 'hall';
  // "Duplicate for next stage": the same widget on the stage after its own (null: there is none)
  function next<T extends { opt?: Record<string, unknown> }>(w: T, stages: number): T | null {
    const b = of(w);
    return b.from === 'fixed' && b.stage < stages ? set(w, { stage: b.stage + 1 }) : null;
  }

  const api = { FROM, HOLD, OPTIONS, of, set, follow, screen, resolve, needsStage, scopeOf, next };
  root.StageBinding = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var StageBinding: typeof StageBindingLib;
