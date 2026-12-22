'use strict';
// The rally pages on the network (SlotForge Rally): what server.ts asks this file for. Who follows (a device, the page it is on), the pages the club has
// switched on, a browser screen's own settings, and the commands of the Director pages, each checked field by field before it goes to the main window.
// Everything here only reads, except the command, which needs a Director login (server.ts checks the token before it calls command()).
type Req = import('node:http').IncomingMessage;
const { randomBytes } = require('node:crypto');
const Screens = require('./renderer/screenset');

// ---- the commands of a Director page ----
const COMMANDS = ['call', 'skip', 'practice', 'endPractice', 'arm', 'start', 'abort', 'restartJump', 'stop', 'breakdown', 'dnf', 'continueRun', 'accept', 'rerun', 'next', 'note', 'typeTime', 'callAgain', 'penalty', 'editTime', 'typeOther']; // prettier-ignore
const NOTES = ['deslot', 'carPutBack', 'barrier', 'offTrack', 'marshalSlow', 'beamMiss', 'other'],
  FROM = ['stopwatch', 'lapCounter', 'video', 'timeCard', 'noHardware'];
const NEEDS_REASON = ['rerun', 'typeTime', 'typeOther', 'editTime', 'penalty', 'dnf'],
  NEEDS_TIME = ['typeTime', 'typeOther', 'editTime'];
const id = (v: unknown, max = 120) => typeof v === 'string' && v.length > 0 && v.length <= max && !/[\u0000-\u001f\u007f<>"]/.test(v); // eslint-disable-line no-control-regex
const words = (v: unknown) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim() : ''); // eslint-disable-line no-control-regex

// a clean copy of a command, or null: only known commands, each with only its own fields, all of the right kind
function cleanRallyCommand(c: any): SF.RallyPhoneCommand | null {
  // any: wire data (a Director command, checked here)
  if (!c || typeof c !== 'object' || Array.isArray(c)) return null;
  if (!Number.isInteger(c.stage) || c.stage < 1 || c.stage > 20) return null;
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
  if (['call', 'typeOther', 'editTime', 'penalty'].includes(name) && !args.entryId) return null;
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
  if (name === 'note') {
    const text = words(a.text);
    if (!NOTES.includes(a.kind) || text.length > 300 || (a.kind === 'other' && !text)) return null;
    args.kind = a.kind;
    if (text) args.text = text;
  }
  const out: SF.RallyPhoneCommand = { stage: c.stage, commands: [...c.commands], args };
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
const VIEWS = ['desk', 'screen', ...Screens.PAGES.map((p: string[]) => p[0])];

function createRallyNet(rally: SF.NetServerRally) {
  const viewers = new Map<string, SF.LiveViewer>();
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
    // a device that opens the live updates: its id, and the whole rally at once
    join(req: Req): { viewer: SF.LiveViewer; hello: string } {
      const viewer: SF.LiveViewer = { id: randomBytes(9).toString('hex'), device: deviceOf(req.headers['user-agent']), view: 'desk', of: '', since: Date.now() }; // prettier-ignore
      viewers.set(viewer.id, viewer);
      changed();
      return { viewer, hello: `event: hello\ndata: ${JSON.stringify({ id: viewer.id, info: info() })}\n\nevent: rally\ndata: ${JSON.stringify(rally.whole())}\n\n` }; // prettier-ignore
    },
    leave(id: string) {
      const v = viewers.get(id);
      if (!viewers.delete(id)) return;
      if (v?.view === 'screen' && rally.screen(v.of) && ![...viewers.values()].some(x => x.view === 'screen' && x.of === v.of)) rally.onShown?.(v.of, null); // prettier-ignore
      changed();
    },
    list: (): SF.LiveViewer[] => [...viewers.values()].map(v => ({ ...v })),
    whole: () => rally.whole(),
    info,
    /** the settings of a browser screen, without what is only about this computer */
    screen(id: string) {
      const s = /^[A-Za-z0-9_-]{1,64}$/.test(id) ? rally.screen(id) : null;
      if (!s || s.kind !== 'browser' || !s.on) return null;
      return { screen: { ...s, monitor: null }, paused: rally.paused() };
    },
    // a device says which page it is on; a browser screen also what it shows. It changes nothing but its own line in the list.
    here(b: any): boolean {
      // any: wire data, checked here
      const v = typeof b?.id === 'string' ? viewers.get(b.id) : null;
      if (!v || !here(v, b)) return false;
      if (v.view === 'screen' && b.shown && rally.screen(v.of)?.kind === 'browser') rally.onShown?.(v.of, b.shown);
      return true;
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
