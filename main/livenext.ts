'use strict';
// What a live screen with the page "home" says before a rally: the rally that is open, else tonight's (RallyRecords.tonight: also the
// one that was picked on Home, and one that was closed half way), else the next one that is planned, with its name, date, start and its rules in words. The windows ask for it over screens:next, a browser that is a screen over /api/next. Only these few fields leave the database.
const Rules: { resolve(rulebook: unknown, own: unknown): { cfg: unknown } } = require('../renderer/rally/rulebook'),
  Words: { plain(cfg: unknown): [string, string][] } = require('../renderer/setup/rulebookwords');
const Records: { tonight(rows: readonly SF.RallyEventRow[], today: string, openId?: string | null, pickedId?: string | null): SF.RallyEventRow | null } = require('../renderer/rallyrecords'); // prettier-ignore
type Read = (kind: string, ...args: unknown[]) => Promise<unknown>;
const KEEP_MS = 3000, // (many screens ask at once: one look in the database serves them all)
  SAME_DAY = 10;
const dayOf = (wall: number) => {
  const d = new Date(wall),
    two = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
};

function createNext(o: { read: Read; openId(): string; pickedId?(): string; now?(): number }) {
  const now = o.now || Date.now;
  let kept: { at: number; id: string; rally: Promise<SF.LiveNext | null> } | null = null;
  async function one(id: string): Promise<SF.LiveNext | null> {
    const { event: e, rulebook } = ((await o.read('event', id)) || {}) as { event?: SF.RallyEvent; rulebook?: unknown };
    if (!e) return null;
    const { cfg } = Rules.resolve(rulebook, e.overrides);
    return { id: e.id, name: e.name, date: e.date, at: e.startWall ?? null, words: Words.plain(cfg) };
  }
  async function look(id: string, picked: string): Promise<SF.LiveNext | null> {
    if (id) return one(id);
    const today = dayOf(now()),
      yesterday = dayOf(now() - 864e5),
      real = ((await o.read('events', { context: 'event' })) as SF.RallyEventRow[]).filter(e => !e.simulated && e.state !== 'final'),
      night = Records.tonight(real, today, '', picked);
    if (night && (night.date === today || night.date === yesterday)) {
      const e = await one(night.eventId);
      return e && { ...e, ...(night.state === 'provisional' ? { stage: 'over' } : night.summary?.runsDone || night.state === 'running' ? { stage: 'going' } : {}) }; // prettier-ignore
    }
    const rows = real
        .filter(e => ['setup', 'checkin'].includes(e.state) && !e.summary?.runsDone && e.date >= today)
        .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)),
      first = (await Promise.all(rows.filter(e => e.date === rows[0].date).slice(0, SAME_DAY).map(e => one(e.eventId)))).filter(e => !!e); // prettier-ignore
    // (two on one day: the one that starts first)
    return first.sort((a, b) => (a.at ?? Infinity) - (b.at ?? Infinity) || 0)[0] || null;
  }
  return async (): Promise<{ now: number; rally: SF.LiveNext | null }> => {
    const picked = o.pickedId?.() || '',
      id = o.openId() || '?' + picked;
    if (!kept || kept.id !== id || Math.abs(now() - kept.at) > KEEP_MS) {
      const mine = { at: now(), id, rally: look(o.openId(), picked) };
      kept = mine;
      mine.rally.catch(() => kept === mine && (kept = null)); // (a look that failed is not kept)
    }
    try {
      return { now: now(), rally: await kept.rally };
    } catch (e) {
      // (the old JSON database has no rallies: the name of the club)
      if ((e as { code?: string }).code === 'RALLY_NEEDS_SQLITE') return { now: now(), rally: null };
      throw e;
    }
  };
}
module.exports = { createNext };
export type { createNext }; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
