'use strict';
// The live windows (SlotForge Rally): any number of windows, each a live screen on a monitor of its own, keyed by the id of the screen. The Live Screens
// page gives the list (apply); this file opens, moves and closes the windows, keeps the monitors and their numbers, puts a number on every monitor
// (identify), and lets a screen wait for a monitor that is gone and opens it again when it is back. Electron comes in from main.ts, so the tests give
// their own windows and monitors.
const S = require('../renderer/screenset');

type Win = import('electron').BrowserWindow;
type Display = Pick<import('electron').Display, 'id' | 'label' | 'bounds' | 'scaleFactor' | 'internal'>;
interface Env {
  screen: {
    getAllDisplays(): Display[];
    getPrimaryDisplay(): Display;
    getDisplayMatching(r: Electron.Rectangle): Display;
    on(event: any, f: () => void): unknown; // any: the names of Electron's display events, which its types list one by one
  };
  /** a hidden window with the app's own settings (preload, no throttling); it is shown here */
  makeWindow(o: { x: number; y: number; width: number; height: number; title: string }): Win;
  /** opens the page of a window: index.html with this hash */
  load(win: Win, hash: string): void;
  /** a bare window for a number on a monitor */
  makeLabel(o: Electron.Rectangle, html: string): Win;
  mainWindow(): Win | null;
  /** something changed that the Live Screens page shows */
  changed(state: SF.LiveScreensState): void;
  /** a window was closed by hand */
  closedByHand(id: string): void;
  /** keeps the monitors awake while a screen is open */
  awake(on: boolean): void;
  mark?(text: string): void;
  now?(): number;
  later?(f: () => void, ms: number): unknown;
}
interface Open {
  win: Win;
  displayId: number;
  /** this file closes it: not by hand */
  going: boolean;
}
// a screen whose page is not there after this time gets a new window; the second one gets longer, and the third is left alone (a very slow computer)
const LOAD_MS = [20000, 40000],
  IDENTIFY_MS = 3000,
  SETTLE_MS = 400;
const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<string, string>)[c]); // prettier-ignore

function createLiveWindows(env: Env) {
  const now = env.now || Date.now,
    later = env.later || setTimeout,
    open = new Map<string, Open>(),
    shown = new Map<string, { shown: SF.LiveShown; at: number }>(),
    numbers: { id: number; name: string; w: number; h: number; no: number }[] = [];
  let screens: SF.LiveScreen[] = [],
    displays: SF.LiveDisplay[] = [],
    checked = 0,
    change = '',
    settling = false,
    isAwake = false,
    labels: Win[] = [];
  const figures = new Map<string, { v: unknown; at: number }>(); // (what each window told of how it keeps up)
  const again = new Map<string, number>(); // (how often a screen got a new window because its page did not come)
  const stuck = new Set<string>(); // (its page did not come in the last window either)

  // ---- the monitors ----
  const alive = (w: Win | null | undefined): w is Win => !!w && !w.isDestroyed();
  const sizeOf = (d: Display) => ({ w: Math.round(d.bounds.width * (d.scaleFactor || 1)), h: Math.round(d.bounds.height * (d.scaleFactor || 1)) }); // prettier-ignore
  const nameOf = (d: Display) => String(d.label || '').trim() || (d.internal ? 'Built-in screen' : 'Monitor');
  // a monitor keeps its number while the app runs, also when it goes and comes back
  function numberOf(d: Display, present: readonly Display[]): number {
    const name = nameOf(d),
      size = sizeOf(d),
      had =
        numbers.find(n => n.id === d.id) ||
        numbers.find(n => n.name === name && n.w === size.w && n.h === size.h && !present.some(p => p.id === n.id));
    if (had) {
      had.id = d.id;
      return had.no;
    }
    let no = 1;
    while (numbers.some(n => n.no === no)) no++;
    numbers.push({ id: d.id, name, ...size, no });
    return no;
  }
  function look(): SF.LiveDisplay[] {
    const all = env.screen.getAllDisplays(),
      primary = env.screen.getPrimaryDisplay().id,
      main = env.mainWindow(),
      mainOn = alive(main) ? env.screen.getDisplayMatching(main.getBounds()).id : primary;
    return [...all]
      .sort((a, b) => Number(b.id === primary) - Number(a.id === primary) || a.bounds.x - b.bounds.x || a.bounds.y - b.bounds.y)
      .map(d => ({
        id: d.id,
        no: numberOf(d, all),
        name: nameOf(d),
        ...sizeOf(d),
        x: d.bounds.x,
        y: d.bounds.y,
        primary: d.id === primary,
        main: d.id === mainOn
      })) // prettier-ignore
      .sort((a, b) => a.no - b.no);
  }
  // looks at the monitors again and puts every screen where it belongs
  function refresh(): SF.LiveScreensState {
    const old = displays;
    displays = look();
    const words = (d: SF.LiveDisplay, what: string) => `Display ${d.no} ${what}`,
      news = old.length
        ? [
            ...displays.filter(d => !old.some(o => o.id === d.id)).map(d => words(d, 'plugged in')),
            ...old.filter(o => !displays.some(d => d.id === o.id)).map(d => words(d, 'gone'))
          ]
        : [];
    if (news.length) change = news.join(' · ');
    checked = now();
    place();
    return tell();
  }
  function displayFor(s: SF.LiveScreen, taken: readonly number[]): SF.LiveDisplay | null {
    if (s.monitor) return S.displayOf(s.monitor, displays, taken);
    // (none chosen yet: a free one that is not the Director's, else the one of the main window)
    return displays.find(d => !d.main && !taken.includes(d.id)) || displays.find(d => d.main) || displays[0] || null;
  }

  // ---- the windows ----
  function shut(id: string) {
    const o = open.get(id);
    if (!o) return;
    o.going = true;
    open.delete(id);
    shown.delete(id);
    figures.delete(id);
    stuck.delete(id);
    if (alive(o.win)) o.win.destroy();
    env.mark?.('Live screen closed');
  }
  const boundsOn = (d: Display, full: boolean, main: boolean) => {
    const b = d.bounds;
    if (full && !main) return { x: b.x, y: b.y, width: b.width, height: b.height };
    // (a window: large, in the middle)
    const width = Math.min(1280, Math.round(b.width * 0.85)),
      height = Math.min(760, Math.round(b.height * 0.85));
    return { x: b.x + Math.round((b.width - width) / 2), y: b.y + Math.round((b.height - height) / 2), width, height };
  };
  function put(s: SF.LiveScreen, d: SF.LiveDisplay) {
    const raw = env.screen.getAllDisplays().find(x => x.id === d.id);
    if (!raw) return;
    // (never full screen over the Director's own window)
    const full = s.full && !d.main,
      had = open.get(s.id);
    if (had && alive(had.win)) {
      if (had.displayId === d.id) return;
      shut(s.id); // (another monitor: a new window there; a full-screen window does not move well)
    }
    const at = now(),
      win = env.makeWindow({ ...boundsOn(raw, s.full, d.main), title: `Live screen ${s.no}` }),
      o: Open = { win, displayId: d.id, going: false };
    open.set(s.id, o);
    win.once('ready-to-show', () => {
      if (!alive(win)) return;
      win.showInactive(); // (the Director keeps the keyboard)
      if (full) win.setFullScreen(true);
      tell();
    });
    for (const ev of ['enter-full-screen', 'leave-full-screen'] as const) win.on(ev as any, () => void tell()); // any: two events that share one handler
    win.on('closed', () => {
      if (o.going || open.get(s.id) !== o) return;
      open.delete(s.id);
      shown.delete(s.id);
      stuck.delete(s.id);
      const own = screens.find(x => x.id === s.id);
      if (own) own.on = false;
      env.mark?.('Live screen closed');
      env.closedByHand(s.id);
      tell();
    });
    // a page that never arrives, or that stops, would leave a black TV while the Live Screens page says that it is showing: a new window instead
    const renew = (why: string) => {
      const n = again.get(s.id) || 0,
        own = screens.find(x => x.id === s.id);
      if (open.get(s.id) !== o || !alive(win)) return;
      // (for "Save diagnostics": a page that does not come leaves nothing else behind)
      const far = steps.map(([step, ms]) => `${step} after ${(ms / 1000).toFixed(1)} s`).join(', ') || 'nothing of the page came';
      console.error(`Live screen ${s.no}: ${why}. ${n < LOAD_MS.length ? `It gets a new window (${n + 1} of ${LOAD_MS.length})` : 'It is left as it is'}. Waited ${((now() - at) / 1000).toFixed(1)} s on monitor ${d.no}, ${raw.bounds.width}×${raw.bounds.height}${full ? ', full screen' : ''}. Loading: ${far}. Live windows open: ${open.size}.`); // prettier-ignore
      if (n >= LOAD_MS.length) {
        stuck.add(s.id);
        return void tell();
      }
      again.set(s.id, n + 1);
      shut(s.id);
      if (own?.on) place();
      tell();
    };
    // how far the page came, and when
    const steps: [string, number][] = [],
      step = (name: string) => steps.length < 12 && void steps.push([name, now() - at]);
    win.once('ready-to-show', () => step('first picture'));
    win.on('unresponsive', () => step('not responding'));
    win.webContents.on('did-start-loading', () => step('started'));
    win.webContents.on('did-navigate', () => step('page found'));
    win.webContents.on('dom-ready', () => step('page read'));
    win.webContents.on('did-finish-load', () => step('all files in'));
    win.webContents.on('did-fail-load', (_ev, code, text, _url, main) => main && step(`failed (${code} ${text})`));
    let there = false;
    win.webContents.once('did-finish-load', () => {
      there = true;
      later(() => open.get(s.id) === o && again.delete(s.id), LOAD_MS[0]); // (it stays: the count starts again)
    });
    win.webContents.on('render-process-gone', (_ev, gone) => {
      step('process gone');
      // (nothing of it is on the monitor any more)
      if (open.get(s.id) === o && shown.delete(s.id)) tell();
      later(() => renew(`its page stopped (${gone?.reason || 'reason not known'}, code ${gone?.exitCode ?? '?'})`), SETTLE_MS);
    });
    later(() => !there && renew('its page did not open'), LOAD_MS[again.get(s.id) || 0] ?? LOAD_MS[1]);
    env.load(win, 'live=' + s.id);
    env.mark?.(`Live screen opened (${now() - at} ms in the core)`);
  }
  function place() {
    const taken: number[] = [];
    for (const id of [...open.keys()]) if (!screens.some(s => s.id === id && s.on)) shut(id);
    // (the ones with a monitor of their own first)
    const list = screens.filter(s => s.kind === 'window' && s.on);
    for (const s of [...list.filter(x => x.monitor), ...list.filter(x => !x.monitor)]) {
      const had = open.get(s.id),
        stay = !s.monitor && had && displays.find(d => d.id === had.displayId),
        d = stay || displayFor(s, taken);
      if (!d) {
        shut(s.id);
        continue;
      }
      taken.push(d.id);
      put(s, d);
    }
    const wake = [...open.keys()].some(id => screens.find(s => s.id === id)?.awake);
    if (wake !== isAwake) env.awake((isAwake = wake));
  }
  // the screens as the page has them now
  function apply(value: unknown): SF.LiveScreensState {
    const before = screens;
    screens = S.cleanSet({ screens: value }).screens as SF.LiveScreen[];
    if (!displays.length) displays = look();
    place();
    for (const s of screens) {
      const o = open.get(s.id),
        was = before.find(x => x.id === s.id);
      // (only when the switch itself changed: Esc on that screen is not undone by another setting)
      if (o && was && was.full !== s.full && alive(o.win)) o.win.setFullScreen(s.full);
    }
    return tell();
  }
  function closeAll() {
    screens = [];
    for (const id of [...open.keys()]) shut(id);
    labels.forEach(w => alive(w) && w.destroy());
    if (isAwake) env.awake((isAwake = false));
  }

  // ---- what the page sees ----
  function state(): SF.LiveScreensState {
    return {
      displays,
      checked,
      change,
      screens: screens.map(s => {
        const o = open.get(s.id),
          told = shown.get(s.id);
        return {
          id: s.id,
          // (a window is there long before its page on a busy computer: it shows something when the page says what)
          state: told
            ? 'showing'
            : s.kind === 'browser'
              ? 'closed'
              : o
                ? stuck.has(s.id)
                  ? 'stuck'
                  : 'opening'
                : s.on
                  ? 'waiting'
                  : 'closed',
          displayId: o?.displayId ?? null,
          full: !!o && alive(o.win) && o.win.isFullScreen(),
          shown: told?.shown ?? null,
          at: told?.at ?? 0
        };
      })
    };
  }
  function tell() {
    const s = state();
    env.changed(s);
    return s;
  }
  const idOf = (sender: unknown) => [...open].find(([, o]) => alive(o.win) && o.win.webContents === sender)?.[0] ?? null;
  // a screen says what it shows; null: a browser screen that went away
  function setShown(id: string, v: unknown): boolean {
    const s = screens.find(x => x.id === id);
    if (!s) return false;
    if (v === null) shown.delete(id);
    else {
      const x = cleanShown(v);
      if (!x) return false;
      shown.set(id, { shown: x, at: now() });
      stuck.delete(id);
    }
    tell();
    return true;
  }
  // how a screen keeps up (renderer/screenmeter.ts), as its window tells it every two seconds; the page that shows it makes it safe
  function setFigures(id: string, v: unknown): boolean {
    if (!open.has(id) || !v || typeof v !== 'object' || JSON.stringify(v).length > 4000) return false;
    figures.set(id, { v, at: now() });
    return true;
  }
  /** what the Performance report wants to know of a window; null: it is no live screen */
  function figuresOf(w: unknown) {
    const x = [...open].find(o => o[1].win === w);
    if (!x) return null;
    const f = figures.get(x[0]);
    return { no: screens.find(s => s.id === x[0])?.no || 0, figures: f?.v ?? null, age: f ? Math.max(0, now() - f.at) : 0 };
  }

  // ---- identify ----
  function label(d: SF.LiveDisplay, big: string | number, small: string) {
    const raw = env.screen.getAllDisplays().find(x => x.id === d.id);
    if (!raw) return;
    const b = raw.bounds,
      width = Math.min(560, b.width),
      height = Math.min(420, b.height);
    const html = `<!DOCTYPE html><meta charset="utf-8"><style>html,body{height:100%;margin:0}body{display:grid;place-content:center;justify-items:center;background:#14181e;color:#fff;border:6px solid #e5484d;border-radius:28px;box-sizing:border-box;font-family:'Segoe UI',system-ui,sans-serif;overflow:hidden}b{font:italic 800 230px/0.95 Bahnschrift,'Segoe UI',sans-serif}span{font-size:24px;color:#aeb9c9;max-width:480px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}</style><b>${esc(big)}</b><span>${esc(small)}</span>`;
    labels.push(env.makeLabel({ x: b.x + Math.round((b.width - width) / 2), y: b.y + Math.round((b.height - height) / 2), width, height }, html)); // prettier-ignore
  }
  // a big number on every monitor, or the number of one screen on its own monitor, for three seconds
  function identify(id?: string | null): number {
    labels.forEach(w => alive(w) && w.destroy());
    labels = [];
    displays = look();
    if (id === 'main') for (const d of displays.filter(x => x.main)) label(d, 1, 'Main window');
    else if (id) {
      const s = screens.find(x => x.id === id),
        d = s && displays.find(x => x.id === (open.get(id)?.displayId ?? displayFor(s, [])?.id));
      if (s && d) label(d, s.no, s.name ? `Screen ${s.no} · ${s.name}` : `Screen ${s.no}`);
    } else for (const d of displays) label(d, d.no, `${d.name} · ${d.w} × ${d.h}`);
    // (three seconds from the moment it is there: a busy computer takes a while to draw it)
    for (const w of labels) w.once('ready-to-show', () => later(() => alive(w) && w.destroy(), IDENTIFY_MS));
    return labels.length;
  }

  // (Windows tells several things at once when a cable goes in: one look when it is quiet)
  const soon = () => {
    if (settling) return;
    settling = true;
    later(() => {
      settling = false;
      refresh();
    }, SETTLE_MS);
  };
  for (const ev of ['display-added', 'display-removed', 'display-metrics-changed']) env.screen.on(ev, soon);

  const windows = () => [...open.values()].map(o => o.win).filter(alive);
  return {
    apply,
    refresh,
    state,
    identify,
    setShown,
    setFigures,
    figuresOf,
    idOf,
    closeAll,
    /** the screen of a window or a browser, as the page has it */
    screen: (id: string): SF.LiveScreen | null => screens.find(s => s.id === id) || null,
    screens: () => screens,
    focus(id: string) {
      const o = open.get(id);
      if (o && alive(o.win)) o.win.focus();
      return !!o;
    },
    // the window that asks goes full screen or back
    fullscreen(sender: unknown, on?: unknown): boolean {
      const w = windows().find(x => x.webContents === sender);
      if (!w) return false;
      w.setFullScreen(on === undefined ? !w.isFullScreen() : !!on);
      return w.isFullScreen();
    },
    isLive: (w: unknown) => windows().includes(w as Win),
    send(channel: string, payload?: unknown, except?: unknown) {
      for (const w of windows()) if (w.webContents !== except) w.webContents.send(channel, payload);
    }
  };
}
// what a screen says it shows, checked: it goes to the main window
function cleanShown(v: unknown): SF.LiveShown | null {
  const s = v as Partial<Record<keyof SF.LiveShown, unknown>> | null;
  if (!s || typeof s !== 'object' || !['layout', 'finish', 'between', 'idle'].includes(String(s.what))) return null;
  if (typeof s.layout !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(s.layout)) return null;
  const n = (x: unknown, max: number) => (typeof x === 'number' && Number.isFinite(x) && x >= 0 && x <= max ? Math.round(x) : null);
  return { what: s.what as SF.LiveShown['what'], layout: s.layout, stage: n(s.stage, 20), index: n(s.index, 99) ?? 0, leftMs: n(s.leftMs, 1e7) }; // prettier-ignore
}

// The rally as the main window sends it: kept whole for a screen that opens later, and passed on to the windows and the network.
function createRallyHub(o: { pass(m: SF.RallyMessage): void; askAgain(): void; clockMs?(): number }) {
  const R = require('../renderer/rallyshare'),
    keep = R.receiver(),
    ms = o.clockMs || (() => performance.now());
  return {
    push(m: SF.RallyMessage) {
      if (keep.feed(m, ms()) === 'miss') return o.askAgain();
      o.pass(m);
    },
    whole: (): SF.RallyMessage => keep.whole(ms()),
    eventId: (): string => keep.frame()?.event.id || '',
    // a car is on a stage and is being timed: no restore, import, pack or plugin change and no automatic backup now (main.ts isRacing)
    timing: (): boolean =>
      !!keep.frame()?.stages.some((s: SF.RallyFrameStage) => ['Practice', 'Ready', 'Countdown', 'JumpStart', 'Running'].includes(s.state))
  };
}

// A command for the main window and its answer: the page there knows whether the desk could do it.
function createAsker(send: (id: number, c: SF.RallyPhoneCommand | SF.RallyPhoneCard) => boolean, waitMs = 4000) {
  const open = new Map<number, (a: SF.LiveAnswer) => void>();
  let n = 0;
  return {
    ask: (c: SF.RallyPhoneCommand | SF.RallyPhoneCard) =>
      new Promise<SF.LiveAnswer>(resolve => {
        const id = ++n,
          timer = setTimeout(() => done({ ok: false, error: 'The timing computer did not answer. Look at the stage before you press again.' }), waitMs); // prettier-ignore
        const done = (a: SF.LiveAnswer) => {
          clearTimeout(timer);
          open.delete(id);
          resolve(a);
        };
        open.set(id, done);
        if (!send(id, c)) done({ ok: false, error: 'No rally is open on the timing computer.' });
      }),
    answer(id: unknown, a: unknown) {
      const r = a as Partial<SF.LiveAnswer> | null;
      open.get(id as number)?.({ ok: r?.ok === true, ...(typeof r?.error === 'string' ? { error: r.error.slice(0, 400) } : {}), ...(r?.anyway === true ? { anyway: true } : {}) }); // prettier-ignore
    }
  };
}
module.exports = { createLiveWindows, createRallyHub, createAsker, cleanShown };
export type { createLiveWindows, createRallyHub, createAsker }; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
