// The live screens of a rally as data (SlotForge Rally): what a screen is, its standard settings, the set that is kept with an event, and what is wrong
// with one (its monitor is gone, or it needs a stage). Everything that comes from the settings or from another window goes through clean(). Pure: no page;
// the main process (livewindows.ts) and the network pages read it too.
const ScreenSetLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  type Screen = SF.LiveScreen;
  type Set_ = SF.LiveScreenSet;
  const HALL = 'rally-hall-overview',
    SIDE = 'rally-stage-side',
    HOME = 'home';
  const MAX = { screens: 24, items: 20, sets: 30, stage: 20 };
  const SEC = { min: 3, max: 900, standard: 20 },
    FINISH = { min: 2, max: 60, hall: 8, stage: 10 },
    ZOOM = { min: 50, max: 200 };

  const own = (v: unknown): Record<string, unknown> =>
    v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  const whole = (v: unknown, lo: number, hi: number, dflt: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : dflt;
  const text = (v: unknown, max: number) =>
    typeof v === 'string'
      ? v
          .replace(/[\u0000-\u001f\u007f]/g, ' ')
          .trim()
          .slice(0, max)
      : ''; // eslint-disable-line no-control-regex
  const one = <T extends string>(v: unknown, list: readonly T[], dflt: T): T => (list.includes(v as T) ? (v as T) : dflt);
  const id = (v: unknown) => (typeof v === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(v) ? v : '');

  function cleanMonitor(v: unknown): SF.LiveMonitor | null {
    const m = own(v);
    if (typeof m.id !== 'number' || !Number.isFinite(m.id)) return null;
    return { id: m.id, no: whole(m.no, 1, 99, 1), name: text(m.name, 80), w: whole(m.w, 0, 100000, 0), h: whole(m.h, 0, 100000, 0) };
  }
  // a page that was put on a screen for now: only the results of a stage can be
  const PINS = ['stage-board'] as const;
  function cleanPin(v: unknown): Pick<Screen, 'pin'> {
    const { layout, stage } = own(v);
    return PINS.includes(layout as (typeof PINS)[number]) && typeof stage === 'number' && Number.isInteger(stage) && stage >= 1 && stage <= MAX.stage ? { pin: { layout: String(layout), stage } } : {}; // prettier-ignore
  }
  // one screen, or null when it is not one
  function clean(v: unknown): Screen | null {
    const s = own(v),
      sid = id(s.id);
    if (!sid) return null;
    const stage = typeof s.stage === 'number' && Number.isInteger(s.stage) && s.stage >= 1 && s.stage <= MAX.stage ? s.stage : null,
      items = (Array.isArray(s.items) ? s.items : [])
        .slice(0, MAX.items)
        .map(x => ({ layout: id(own(x).layout), sec: whole(own(x).sec, SEC.min, SEC.max, SEC.standard) }))
        .filter(x => x.layout);
    return {
      id: sid,
      no: whole(s.no, 2, 999, 2),
      kind: one(s.kind, ['window', 'browser'] as const, 'window'),
      name: text(s.name, 60),
      on: s.on !== false,
      monitor: cleanMonitor(s.monitor),
      full: s.full !== false,
      auto: s.auto !== false,
      layout: id(s.layout) || HALL,
      stage,
      playlist: s.playlist === true,
      items,
      finish: s.finish !== false,
      finishSec: whole(s.finishSec, FINISH.min, FINISH.max, FINISH.hall),
      hold: s.hold === true,
      between: one(s.between, ['clock', 'stage', 'standings'] as const, 'stage'),
      zoom: whole(s.zoom, ZOOM.min, ZOOM.max, 100),
      idle: one(s.idle, ['name', 'home', 'black'] as const, 'name'),
      home: one(s.home, ['hall', 'name'] as const, 'hall'),
      pointer: s.pointer === true,
      awake: s.awake !== false,
      ...cleanPin(s.pin)
    };
  }
  const cleanList = (v: unknown): Screen[] => {
    const seen = new Set<string>();
    return (Array.isArray(v) ? v : []).slice(0, MAX.screens).flatMap(x => {
      const s = clean(x);
      if (!s || seen.has(s.id)) return [];
      seen.add(s.id);
      return [s];
    });
  };
  const cleanSet = (v: unknown): Set_ => ({ eventId: text(own(v).eventId, 120), screens: cleanList(own(v).screens), paused: own(v).paused === true }); // prettier-ignore
  const cleanStore = (v: unknown): SF.LiveScreenStore => ({ sets: (Array.isArray(own(v).sets) ? (own(v).sets as unknown[]) : []).slice(0, MAX.sets).map(cleanSet) }); // prettier-ignore

  // ---- the sets, one per event ----
  const setOf = (store: unknown, eventId: string): Set_ => cleanStore(store).sets.find(s => s.eventId === eventId) || { eventId, screens: [], paused: false }; // prettier-ignore
  const put = (store: unknown, set: Set_): SF.LiveScreenStore => ({ sets: [cleanSet(set), ...cleanStore(store).sets.filter(s => s.eventId !== set.eventId)].slice(0, MAX.sets) }); // prettier-ignore
  /** the screens of the last other event that had any (null: there is none) */
  const last = (store: unknown, eventId: string): Set_ | null => cleanStore(store).sets.find(s => s.eventId !== eventId && s.screens.length > 0) || null; // prettier-ignore

  // ---- with the event ----
  // The record of an event carries its screens, so an export, a backup and another computer have them. Which monitor each is on belongs to a computer:
  // that stays in the settings.
  const forEvent = (set: Set_): Screen[] => cleanSet(set).screens.map(({ pin: _pin, ...s }) => ({ ...s, monitor: null }));
  /** the screens of an event record, on the monitors they have on this computer */
  const fromEvent = (eventId: string, screens: unknown, here: Set_): Set_ =>
    cleanSet({ eventId, paused: here.paused, screens: (Array.isArray(screens) ? screens : []).map(s => ({ ...own(s), monitor: here.screens.find(x => x.id === own(s).id)?.monitor ?? null, pin: here.screens.find(x => x.id === own(s).id)?.pin ?? null })) }); // prettier-ignore

  // ---- new screens ----
  // (not to be guessed: a browser screen is opened by its id)
  const newId = () => 's' + [...crypto.getRandomValues(new Uint8Array(12))].map(b => b.toString(16).padStart(2, '0')).join('');
  function make(o: Partial<Screen> & { others: readonly Screen[]; stageLayout?: boolean }): Screen {
    const { others, stageLayout, ...more } = o;
    let no = 2;
    while (others.some(s => s.no === no)) no++;
    return clean({ id: newId(), no, finishSec: stageLayout ? FINISH.stage : FINISH.hall, ...more })!;
  }
  // the standard set: a TV for the hall on the first free monitor, and a clock beside every stage on the others
  function standard(stages: readonly { stage: number }[], displays: readonly SF.LiveDisplay[], side = SIDE): Screen[] {
    const free = displays.filter(d => !d.main),
      out: Screen[] = [],
      on = (i: number) => (free[i] ? monitorOf(free[i]) : null);
    out.push(make({ others: out, layout: HALL, monitor: on(0), on: !!on(0), playlist: true, items: [[HALL, 40], ['rally-standings', 20], ['rally-matrix', 20], ['rally-rotation', 15]].map(([layout, sec]) => ({ layout: String(layout), sec: Number(sec) })) })); // prettier-ignore
    stages.forEach((s, i) => out.push(make({ others: out, layout: side, stage: s.stage, stageLayout: true, monitor: on(i + 1), on: !!on(i + 1) }))); // prettier-ignore
    return out;
  }
  const monitorOf = (d: SF.LiveDisplay): SF.LiveMonitor => ({ id: d.id, no: d.no, name: d.name, w: d.w, h: d.h });
  // the display a screen belongs on: the same one, else the one that looks the same (Windows can give a TV another id after a restart)
  function displayOf(m: SF.LiveMonitor | null, displays: readonly SF.LiveDisplay[], taken: readonly number[] = []): SF.LiveDisplay | null {
    if (!m) return null;
    const same = displays.find(d => d.id === m.id);
    if (same) return same;
    const like = displays.filter(d => !d.primary && !taken.includes(d.id) && d.name === m.name && d.w === m.w && d.h === m.h && !!m.name);
    return like.length === 1 ? like[0] : null;
  }

  // ---- in words ----
  const label = (s: Screen, layoutName: (id: string) => string) => s.name || layoutName(s.layout);
  const round = (s: Screen) => s.items.reduce((n, x) => n + x.sec, 0);
  const list = (s: Screen) => (s.playlist && s.items.length ? s.items : [{ layout: s.layout, sec: 0 }]);
  /** what is wrong with the screens that are switched on, for the Sharing light and the notices */
  function troubles(
    set: Set_,
    state: SF.LiveScreensState | null,
    needsStage: (layout: string) => boolean
  ): { id: string; what: 'monitor' | 'page' | 'stage' }[] {
    return set.screens
      .filter(s => s.on)
      .flatMap(s => {
        const st = state?.screens.find(x => x.id === s.id);
        return [
          ...(s.kind === 'window' && st?.state === 'waiting' ? [{ id: s.id, what: 'monitor' as const }] : []),
          ...(st?.state === 'stuck' ? [{ id: s.id, what: 'page' as const }] : []),
          ...(s.stage === null && list(s).some(x => needsStage(x.layout)) ? [{ id: s.id, what: 'stage' as const }] : [])
        ];
      });
  }

  // ---- the network pages ----
  const PAGES: [SF.LivePageId, string, string, string][] = [
    ['mycar', 'My car', "A racer's own times, position and next stage", 'pin'],
    ['hall', 'Hall overview', 'Every stage live, standings', 'monitor'],
    ['standings', 'Standings', 'Overall, per class, per group', 'list'],
    ['matrix', 'Stage matrix', 'Cars × stages, totals', 'table'],
    ['next', "Who's next", 'On stage now and the next cars, the rotation', 'users'],
    ['stage', 'A stage', 'The stage-side clock of one stage', 'flag'],
    ['results', 'Results', 'Stage results, podiums when final', 'trophy'],
    ['rules', 'Racing rules', 'The club handbook', 'book'],
    ['director', 'Director', 'A pad per stage: call, start, stop, max time, DNF, re-run, penalty, edit', 'lock']
  ];
  const pages = (v: unknown): SF.LivePages => Object.fromEntries(PAGES.map(([p]) => [p, typeof own(v)[p] === 'boolean' ? own(v)[p] : p !== 'rules'])) as SF.LivePages; // prettier-ignore

  const api = { HALL, SIDE, HOME, SEC, FINISH, ZOOM, MAX, PAGES, clean, cleanSet, cleanStore, setOf, put, last, forEvent, fromEvent, make, standard, monitorOf, displayOf, label, round, list, troubles, pages }; // prettier-ignore
  root.ScreenSet = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var ScreenSet: typeof ScreenSetLib;
