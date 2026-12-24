'use strict';
// The rally pages on the network (SlotForge Rally): what server.ts asks this file for. Who follows (a device, the page it is on), the pages the club has
// switched on, a browser screen's own settings, and the commands of the Director pages, each checked field by field before it goes to the main window.
// Everything here only reads, except the command, which needs a Director login (server.ts checks the token before it calls command()).
type Req = import('node:http').IncomingMessage;
const { randomBytes, createHash } = require('node:crypto');
const Screens = require('../renderer/screenset');
const Cut = require('./rally-cut'), // (what of the rally a device gets)
  PhoneCard = require('../renderer/phonecard'); // (which service card may come from a phone)

// ---- the commands of a Director page ----
const COMMANDS = ['call', 'skip', 'practice', 'endPractice', 'arm', 'start', 'abort', 'restartJump', 'stop', 'breakdown', 'dnf', 'continueRun', 'accept', 'rerun', 'next', 'note', 'typeTime', 'callAgain', 'penalty', 'editTime', 'typeOther', 'rulePenalty', 'points', 'acceptCard', 'refuseCard', 'startWas']; // prettier-ignore
const NOTES = ['deslot', 'carPutBack', 'barrier', 'offTrack', 'marshalSlow', 'beamMiss', 'other'],
  FROM = ['stopwatch', 'lapCounter', 'video', 'timeCard', 'noHardware'];
const NEEDS_REASON = ['rerun', 'typeTime', 'typeOther', 'editTime', 'penalty', 'rulePenalty', 'points', 'dnf'],
  NEEDS_TIME = ['typeTime', 'typeOther', 'editTime'];
const id = (v: unknown, max = 120) => typeof v === 'string' && v.length > 0 && v.length <= max && !/[\u0000-\u001f\u007f<>"]/.test(v); // eslint-disable-line no-control-regex
const words = (v: unknown) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim() : ''); // eslint-disable-line no-control-regex

// a clean copy of a command, or null: only known commands, each with only its own fields, all of the right kind
function cleanRallyCommand(c: any): SF.RallyPhoneCommand | null {
  // any: wire data (a Director command, checked here)
  if (!c || typeof c !== 'object' || Array.isArray(c)) return null;
  if (!Number.isInteger(c.stage) || c.stage < 1 || c.stage > 20) return null;
  if (c.lane !== undefined && c.lane !== 1 && c.lane !== 2) return null;
  if (!Array.isArray(c.commands) || !c.commands.length || c.commands.length > 2 || !c.commands.every((x: unknown) => typeof x === 'string' && COMMANDS.includes(x))) return null; // prettier-ignore
  // (two at once only as Hall Control's own buttons do it: this car is done, the next one)
  if (c.commands.length === 2 && !(c.commands[1] === 'next' && ['skip', 'accept'].includes(c.commands[0]))) return null;
  const name = c.commands[0],
    a = c.args && typeof c.args === 'object' && !Array.isArray(c.args) ? c.args : {},
    args: SF.RallyPhoneCommand['args'] = {};
  if (a.entryId !== undefined) {
    if (!id(a.entryId)) return null;
    args.entryId = a.entryId;
  }
  // (Call it anyway: only with a car, and it goes into the audit trail with its reason)
  if (a.override !== undefined) {
    if (a.override !== true || name !== 'call' || !words(a.reason)) return null;
    args.override = true;
  }
  const reason = words(a.reason);
  if (reason.length > 300 || (NEEDS_REASON.includes(name) && !reason)) return null;
  if (reason) args.reason = reason;
  if (['call', 'typeOther', 'editTime', 'penalty', 'rulePenalty', 'points'].includes(name) && !args.entryId) return null;
  if (NEEDS_TIME.includes(name)) {
    if (!Number.isSafeInteger(a.us) || a.us <= 0 || a.us > 3600e6) return null;
    args.us = a.us;
    if (name !== 'editTime') {
      if (!FROM.includes(a.from)) return null;
      args.from = a.from;
    }
  }
  if (name === 'penalty') {
    if (typeof a.sec !== 'number' || !Number.isFinite(a.sec) || a.sec <= 0 || a.sec > 600) return null;
    args.sec = Math.round(a.sec * 1000) / 1000;
  }
  if (name === 'points') {
    if (typeof a.pts !== 'number' || !Number.isFinite(a.pts) || !a.pts || Math.abs(a.pts) > 1000) return null;
    args.pts = Math.round(a.pts * 100) / 100;
  }
  // (a rule of the rulebook by its name: what it costs is looked up in the hall)
  if (name === 'rulePenalty') {
    if (typeof a.rule !== 'string' || a.rule.length > 200 || /[\u0000-\u001f\u007f]/.test(a.rule) || !/^(wrongConfig$|own:.)/.test(a.rule))
      return null; // eslint-disable-line no-control-regex
    args.rule = a.rule;
  }
  // (a service card of a racer: which stop, and which of its cards)
  if (name === 'acceptCard' || name === 'refuseCard') {
    if (!args.entryId || !Number.isInteger(a.loop) || a.loop < 0 || a.loop > 50 || !Number.isSafeInteger(a.sent) || a.sent < 0) return null;
    Object.assign(args, { loop: a.loop, sent: a.sent });
  }
  // (what the first crossing after the green was: of the car and the attempt that the phone shows)
  if (name === 'startWas') {
    if ((a.was !== 'start' && a.was !== 'lap') || !Number.isInteger(a.attempt) || a.attempt < 1 || a.attempt > 1000 || !c.seen) return null;
    Object.assign(args, { was: a.was, attempt: a.attempt });
  }
  if (name === 'note') {
    const text = words(a.text);
    if (!NOTES.includes(a.kind) || text.length > 300 || (a.kind === 'other' && !text)) return null;
    args.kind = a.kind;
    if (text) args.text = text;
  }
  const out: SF.RallyPhoneCommand = { stage: c.stage, ...(c.lane ? { lane: c.lane } : {}), commands: [...c.commands], args };
  if (c.seen !== undefined) {
    if (c.seen !== '' && !id(c.seen)) return null;
    out.seen = c.seen;
  }
  return out;
}

// ---- who follows ----
// 'iPhone · Safari' from what a browser says about itself; only these words, never its own text
function deviceOf(agent: unknown): string {
  const a = String(agent || ''),
    what = /iPhone/.test(a) ? 'iPhone' : /iPad/.test(a) ? 'iPad' : /Android/.test(a) ? (/Mobile/.test(a) ? 'Android' : 'Android tablet') : /SMART-TV|SmartTV|Tizen|Web0S|webOS/i.test(a) ? 'TV' : /Windows/.test(a) ? 'Windows' : /Macintosh/.test(a) ? 'Mac' : /Linux|CrOS/.test(a) ? 'Linux' : 'Device', // prettier-ignore
    with_ = /Edg\//.test(a) ? 'Edge' : /Firefox|FxiOS/.test(a) ? 'Firefox' : /SamsungBrowser/.test(a) ? 'Samsung Internet' : /Chrome|CriOS/.test(a) ? 'Chrome' : /Safari/.test(a) ? 'Safari' : 'browser'; // prettier-ignore
  return `${what} · ${with_}`;
}
const CARDS_A_MINUTE = 20;
const VIEWS = ['desk', 'screen', ...Screens.PAGES.map((p: string[]) => p[0])];

/** a device that follows: what is told about it, how to write to it, its Director login, and which cut of the rally it gets */
interface Follower {
  v: SF.LiveViewer;
  write(text: string): void;
  token: string;
  channel: Channel;
  /** the last time it was placed (a layout is read from the database: a later answer must not be passed by an earlier one) */
  turn: number;
  /** when its last service cards came (epoch ms) */
  cards: number[];
}
/** one cut of the rally, for every device that may see the same */
interface Channel {
  key: string;
  cut(f: SF.RallyFrame): SF.RallyFrame;
  /** the last frame that went out, and the hall it is of */
  last: SF.RallyFrame | null;
  sid: string;
}
const event = (name: string, data: unknown) => `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`;

// loggedIn: whether a Director login is good now (it does not make it last longer)
function createRallyNet(rally: SF.NetServerRally, loggedIn: (token: string) => boolean = () => false) {
  const F: { diff(a: SF.RallyFrame, b: SF.RallyFrame): SF.RallyFramePatch | null } = require('../renderer/rallyframe');
  const viewers = new Map<string, Follower>(),
    channels = new Map<string, Channel>();
  // ---- the pictures of drivers, cars, teams and makes, of the badges of the classes and of the stages ----
  // A phone gets a short address instead of the picture: it asks for each one once and keeps it, and no patch carries a picture again.
  const PICTURES = ['picture', 'avatar', 'makeLogo', 'teamPicture'] as const;
  const shots = new Map<string, { type: string; data: Buffer }>(),
    addressOf = new Map<string, string>(); // (by the picture itself)
  let carsOf: { from: SF.RallyFrame['cars']; to: SF.RallyFrame['cars'] } | null = null,
    classesOf: { from: SF.RallyFrame['classes']; to: SF.RallyFrame['classes'] } | null = null,
    maps = '';
  // (a stage that did not change stays the same object: the cuts go by that)
  let stageOf = new WeakMap<SF.RallyFrameStage, SF.RallyFrameStage>();
  function address(src: string): string {
    if (!src.startsWith('data:')) return src;
    let a = addressOf.get(src);
    if (a === undefined) {
      const m = /^data:(image\/(?:png|jpeg|webp|gif|avif|svg\+xml))(;base64)?,/.exec(src.slice(0, 60)),
        name = createHash('sha256').update(src).digest('hex').slice(0, 32);
      a = m ? '/api/picture/' + name : '';
      if (m) shots.set(name, { type: m[1], data: m[2] ? Buffer.from(src.slice(m[0].length), 'base64') : Buffer.from(unescaped(src.slice(m[0].length))) }); // prettier-ignore
      addressOf.set(src, a);
    }
    return a;
  }
  const unescaped = (s: string) => {
    try {
      return decodeURIComponent(s);
    } catch {
      return s;
    }
  };
  function linked(f: SF.RallyFrame): SF.RallyFrame {
    const pics = f.stages.map(s => s.picture || '').join('\n');
    if (carsOf?.from !== f.cars || classesOf?.from !== f.classes || maps !== pics) {
      const seen = new Set<string>();
      const to = Object.fromEntries(
        Object.entries(f.cars).map(([id, c]) => {
          const out = { ...c };
          for (const k of PICTURES) {
            if (!c[k]) continue;
            seen.add(c[k]!);
            out[k] = address(c[k]!);
          }
          return [id, out];
        })
      );
      const classes = f.classes.map(c => {
        if (!c.badge?.picture) return c;
        seen.add(c.badge.picture);
        const picture = address(c.badge.picture);
        return { ...c, badge: picture ? { picture } : undefined };
      });
      for (const s of f.stages) if (s.picture) seen.add(s.picture);
      // (a picture nobody has any more is let go)
      for (const [src, a] of addressOf) if (!seen.has(src)) (addressOf.delete(src), shots.delete(a.slice(-32)));
      // (the old object when only something else changed, so no patch sends it again)
      carsOf = { from: f.cars, to: carsOf?.from === f.cars ? carsOf.to : to };
      classesOf = { from: f.classes, to: classesOf?.from === f.classes ? classesOf.to : classes };
      if (maps !== pics) stageOf = new WeakMap();
      maps = pics;
    }
    const stages = f.stages.map(s => {
      if (!s.picture) return s;
      let to = stageOf.get(s);
      if (!to) stageOf.set(s, (to = { ...s, picture: address(s.picture) }));
      return to;
    });
    return { ...f, cars: carsOf.to, classes: classesOf!.to, stages };
  }
  // ---- what a device may see (rally-cut.ts) ----
  function channelOf(parts: string[], car = '', plugins: string[] = []): Channel {
    const key = parts.join() + (car && '#' + car) + plugins.join();
    let c = channels.get(key);
    if (!c) channels.set(key, (c = { key, cut: Cut.cutter(parts, car, plugins), last: null, sid: '' }));
    return c;
  }
  // (the car a device follows on its My car page: the only one whose service card and changed runs it may see)
  const followed = (v: SF.LiveViewer) => (rally.pages().mycar && v.view === 'mycar' ? v.of : '');
  // (… and send a card for, only while the club lets racers choose)
  const cardOf = (v: SF.LiveViewer) => (rally.service?.() ? followed(v) : '');
  function phone(token = '', v: SF.LiveViewer | null = null): Channel {
    const parts = Cut.ofPages(rally.pages(), !!token && loggedIn(token)),
      car = v ? followed(v) : '',
      own = car ? [...(rally.service?.() ? ['mycard'] : []), ...(rally.effects?.() ? ['myrun'] : [])] : [];
    return own.length ? channelOf([...parts, ...own], car) : channelOf(parts);
  }
  const browserScreen = (id: string) => {
    const s = /^[A-Za-z0-9_-]{1,64}$/.test(id) ? rally.screen(id) : null;
    return s && s.kind === 'browser' && s.on ? s : null;
  };
  async function screenChannel(s: SF.LiveScreen): Promise<Channel> {
    const list = await Promise.all(Cut.layoutsOf(s).map((l: string) => Promise.resolve(rally.layout?.(l) ?? null).catch(() => null)));
    return channelOf(Cut.ofScreen(s, list), '', Cut.pluginsOf(list));
  }
  // the whole of a cut as a message, with the clock of this moment
  function whole(c: Channel): SF.RallyMessage {
    const m = rally.whole();
    if (m.t !== 'all') return m;
    const frame = c.cut(linked(m.frame));
    if (!c.last) Object.assign(c, { last: frame, sid: m.sid });
    return { ...m, frame };
  }
  // a device that may see something else from now on gets that at once, whole (and what it had is gone from its page)
  function move(w: Follower, c: Channel) {
    if (w.channel === c) return;
    w.channel = c;
    w.write(event('rally', whole(c)));
    for (const [key, x] of channels) if (![...viewers.values()].some(y => y.channel === x)) channels.delete(key);
  }
  async function place(w: Follower) {
    const turn = ++w.turn,
      s = w.v.view === 'screen' ? browserScreen(w.v.of) : null,
      c = s ? await screenChannel(s) : phone(w.token, w.v);
    if (viewers.get(w.v.id) === w && w.turn === turn) move(w, c);
  }
  /** the rally moved on: every cut goes to the devices it is for */
  function push(m: SF.RallyMessage) {
    // (a login that ran out, or a password that was changed: the buttons go)
    for (const w of viewers.values()) if (w.v.view !== 'screen') move(w, phone(w.token, w.v));
    const now = m.t === 'none' ? null : rally.whole();
    for (const c of new Set([...viewers.values()].map(w => w.channel))) {
      let out: SF.RallyMessage;
      if (!now || now.t !== 'all') {
        out = { t: 'none' };
        c.last = null;
      } else {
        const f = c.cut(linked(now.frame)),
          patch = c.last && c.sid === now.sid && m.t !== 'all' ? F.diff(c.last, f) : null;
        if (patch) out = { t: 'patch', sid: now.sid, rate: now.rate, patch };
        else if (c.last && c.sid === now.sid && m.t !== 'all') out = { t: 'beat', sid: now.sid, rate: now.rate, rev: f.rev, at: f.at };
        else out = { ...now, frame: f };
        c.last = f;
        c.sid = now.sid;
      }
      const text = event('rally', out);
      for (const w of viewers.values()) if (w.channel === c) w.write(text);
    }
  }
  const changed = () => rally.onViewers?.();
  // the page a device is on: a word of the list and a car number, a stage, a class or a screen's id
  function here(v: SF.LiveViewer, b: any): boolean {
    // any: wire data, checked here
    if (!b || !VIEWS.includes(b.view)) return false;
    const of = b.of === undefined ? '' : b.of;
    if (typeof of !== 'string' || !/^[\p{L}\p{N} &'._-]{0,40}$/u.test(of)) return false;
    if (v.view !== b.view || v.of !== of) {
      v.view = b.view;
      v.of = of;
      changed();
    }
    return true;
  }
  return {
    // a device that opens the live updates: its id, and at once the part of the rally that it may see
    join(req: Req, write: (text: string) => void): SF.LiveViewer {
      const v: SF.LiveViewer = { id: randomBytes(9).toString('hex'), device: deviceOf(req.headers['user-agent']), view: 'desk', of: '', since: Date.now() }, // prettier-ignore
        channel = phone();
      viewers.set(v.id, { v, write, token: '', channel, turn: 0, cards: [] });
      write(event('hello', { id: v.id, info: info() }) + event('rally', whole(channel)));
      changed();
      return v;
    },
    leave(id: string) {
      const v = viewers.get(id)?.v;
      if (!viewers.delete(id)) return;
      if (v?.view === 'screen' && rally.screen(v.of) && ![...viewers.values()].some(x => x.v.view === 'screen' && x.v.of === v.of)) rally.onShown?.(v.of, null); // prettier-ignore
      changed();
    },
    list: (): SF.LiveViewer[] => [...viewers.values()].map(w => ({ ...w.v })),
    push,
    /** the pages, the screens or their layouts changed: everybody gets what it may see now */
    refresh: () => void Promise.all([...viewers.values()].map(place)),
    /** the rally as a device may see it (its own id; without one: as any phone) */
    whole: (id?: unknown) => whole((typeof id === 'string' && viewers.get(id)?.channel) || phone()),
    info,
    picture: (name: string) => shots.get(name) || null,
    /** the next rally, for the page home of a screen: its name, day and start (livenext.ts) */
    next: () => rally.next(),
    /** the settings of a browser screen, without what is only about this computer (nothing of the rally itself: that comes with the live updates) */
    screen(id: string) {
      const s = browserScreen(id);
      return s && { screen: { ...s, monitor: null }, paused: rally.paused() };
    },
    // A device says which page it is on; a browser screen also what it shows, a Director page also its login. It changes nothing but its own line in the
    // list, and which part of the rally it gets.
    async here(b: any): Promise<boolean> {
      // any: wire data, checked here
      const w = typeof b?.id === 'string' ? viewers.get(b.id) : null;
      if (!w || !here(w.v, b)) return false;
      w.token = typeof b.token === 'string' && b.token.length <= 100 ? b.token : '';
      await place(w);
      if (w.v.view === 'screen' && b.shown && browserScreen(w.v.of)) rally.onShown?.(w.v.of, b.shown);
      return true;
    },
    // The service card of the car this device follows. It never says which car by itself: the car is the one of its own line in the list.
    async card(b: any): Promise<{ code: number; body: SF.LiveAnswer }> {
      // any: wire data, checked here
      const no = (code: number, error: string) => ({ code, body: { ok: false, error } });
      const w = typeof b?.id === 'string' ? viewers.get(b.id) : null;
      if (!w) return no(403, 'This page is not connected. Open it again.');
      if (!rally.service?.() || !rally.onCard || !rally.pages().mycar) return no(403, 'Choosing on the phone is switched off.');
      const car = cardOf(w.v);
      if (!car || b.car !== car) return no(403, 'A phone can only choose for the car it follows.');
      const now = Date.now();
      w.cards = w.cards.filter(t => now - t < 60000);
      if (w.cards.length >= CARDS_A_MINUTE) return no(429, 'Too many cards in a minute. Wait a moment.');
      w.cards.push(now);
      const m = rally.whole(),
        f = m.t === 'all' ? m.frame : null,
        entryId = f && Cut.carOf(f, car),
        stop: SF.RallyGameStop | undefined = entryId && f!.phone?.cars[entryId]?.stop;
      if (!stop || b.loop !== stop.loop) return no(409, 'This service is not open any more.');
      if (stop.state !== 'open')
        return no(409, stop.state === 'waiting' ? 'This service is not open yet.' : 'Your car was called: this service is closed.');
      const card = PhoneCard.check(stop, f!.phone!.rules, b.card);
      if (!card) return no(400, 'This card is not possible.');
      return { code: 200, body: await rally.onCard({ entryId, loop: stop.loop, card, device: w.v.device }) };
    },
    directorOn: () => rally.pages().director,
    async command(c: unknown): Promise<{ code: number; body: SF.LiveAnswer }> {
      const cmd = cleanRallyCommand(c);
      if (!cmd) return { code: 400, body: { ok: false, error: 'bad command' } };
      return { code: 200, body: await rally.onCommand(cmd) };
    }
  };
  function info() {
    return { pages: rally.pages(), paused: rally.paused() };
  }
}
module.exports = { createRallyNet, cleanRallyCommand, deviceOf, COMMANDS };
export type { createRallyNet }; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
