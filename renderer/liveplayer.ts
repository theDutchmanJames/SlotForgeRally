// What a live screen shows, moment by moment (SlotForge Rally): its layout or its playlist, a finish that jumps in, and what a stage-side screen shows
// between two cars. step() is asked with the clock and the rally as it is now and gives the view; the same view object comes back while nothing changes.
// Pure: no page and no timers, so the window, the picture of it in the manager and the tests play the same.
const LivePlayerLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const S: typeof ScreenSetLib = typeof module !== 'undefined' ? require!('./screenset.js') : root.ScreenSet;
  type View = SF.LiveScreenView;
  type Frame = Pick<SF.RallyFrame, 'stages' | 'event'>;
  const ENDS: SF.RallyFrameChange[] = ['finish', 'maxTime', 'dnf'],
    ON_CLOCK: SF.RallyDeskState[] = ['Countdown', 'JumpStart', 'Running'],
    /** a car is here, or on its way: a stage-side screen shows the clock */
    WITH_CAR: SF.RallyDeskState[] = ['CarCalled', 'Practice', 'Ready', ...ON_CLOCK],
    QUEUE = 4;

  // needsStage: whether a layout shows the stage of its screen
  function create(screen: SF.LiveScreen, needsStage: (layout: string) => boolean) {
    const items = S.list(screen),
      side = !screen.playlist && screen.stage !== null && needsStage(screen.layout);
    let index = 0,
      until = 0, // when this layout of the playlist is over
      left: number | null = null, // (what it had left when something held it)
      begun = false,
      seen: Map<string, number> | null = null, // the last change of every stage
      eventId = '',
      queue: number[] = [],
      finish: { stage: number; until: number } | null = null,
      resultUntil = 0, // (a finish that is not shown on a page of its own: the clock holds it this long)
      view: View | null = null;
    const show = (v: View): View => {
      if (view && (Object.keys(v) as (keyof View)[]).every(k => v[k] === view![k])) return view;
      return (view = v);
    };
    const sec = (i: number) => items[i].sec * 1000;

    // the stages where a run has ended since the last look
    function ended(f: Frame): number[] {
      const now = new Map(f.stages.map(s => [`${s.stage}`, s.change.n])),
        old = f.event.id === eventId ? seen : null;
      seen = now;
      eventId = f.event.id;
      if (!old) return [];
      return f.stages
        .filter(s => ENDS.includes(s.change.kind) && s.change.n !== old.get(`${s.stage}`) && (!side || s.stage === screen.stage))
        .sort((a, b) => a.change.us - b.change.us)
        .map(s => s.stage);
    }

    function step(nowMs: number, f: Frame | null, paused = false): View {
      if (!f) {
        finish = null;
        queue = [];
        seen = null;
        begun = true;
        if (left === null && items.length > 1) left = Math.max(0, until - nowMs) || sec(index);
        // (a screen that is only for Home shows it without a rally too: then it says when the next one starts)
        return show({
          what: 'idle',
          layout: items.length === 1 && items[0].layout === S.HOME ? S.HOME : screen.idle,
          stage: null,
          index: 0,
          until: null
        });
      }
      for (const stage of ended(f)) {
        resultUntil = nowMs + screen.finishSec * 1000;
        if (screen.finish) queue = [...queue.filter(s => s !== stage), stage].slice(-QUEUE);
      }
      if (finish && nowMs >= finish.until) finish = null;
      // (a new run on the stage that is shown: its result is over)
      if (finish && !f.stages.some(s => s.stage === finish!.stage && !ON_CLOCK.includes(s.state))) finish = null;
      queue = queue.filter(n => f.stages.some(s => s.stage === n && !ON_CLOCK.includes(s.state)));
      if (!finish && queue.length) finish = { stage: queue.shift()!, until: nowMs + screen.finishSec * 1000 };

      const live = screen.hold && f.stages.some(s => ON_CLOCK.includes(s.state)),
        pin = f.stages.some(s => s.stage === screen.pin?.stage) ? screen.pin : null,
        held = !!finish || !!pin || paused || live || items.length < 2;
      if (!begun) until = nowMs + sec(0);
      if (live && index) {
        index = 0;
        left = sec(0);
      }
      if (held) {
        if (left === null) left = Math.max(0, until - nowMs);
      } else {
        if (left !== null) until = nowMs + left;
        left = null;
        // (the computer slept: not every layout it missed)
        if (nowMs >= until) {
          index = (index + 1) % items.length;
          until = nowMs + sec(index);
        }
      }
      begun = true;
      if (finish) return show({ what: 'finish', layout: 'finish', stage: finish.stage, index, until: finish.until });
      if (pin) return show({ what: 'layout', layout: pin.layout, stage: pin.stage, index, until: null });
      if (side && screen.between !== 'clock' && nowMs >= resultUntil) {
        const s = f.stages.find(x => x.stage === screen.stage);
        if (s && s.runs > 0 && !WITH_CAR.includes(s.state)) return show({ what: 'between', layout: screen.between === 'stage' ? 'stage-results' : 'rally-standings', stage: screen.stage, index: 0, until: null }); // prettier-ignore
      }
      return show({ what: 'layout', layout: items[index].layout, stage: screen.stage, index, until: held ? null : until });
    }
    return { step, view: () => view };
  }

  const api = { create, ENDS, ON_CLOCK, WITH_CAR };
  root.LivePlayer = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var LivePlayer: typeof LivePlayerLib;
