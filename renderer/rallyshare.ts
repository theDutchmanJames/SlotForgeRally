// The rally on its way to the other screens (SlotForge Rally): the main window sends the whole frame once and then only what changed (rallyframe.ts diff);
// a beat every few seconds keeps the clocks together and shows that a message was missed. Every screen runs its own clocks from it. The same receiver()
// keeps the frame in the main process (livewindows.ts), in a live window and on a phone. Pure: no page, the clock is given.
const RallyShareLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const F: typeof RallyFrameLib = typeof module !== 'undefined' ? require!('./rallyframe.js') : root.RallyFrame;
  type Frame = SF.RallyFrame;
  type Message = SF.RallyMessage;
  const BEAT_MS = 5000,
    /** a clock that is this far behind is another clock, not a slow message */
    JUMP_US = 250000;

  // ---- the main window ----
  function sender(send: (m: Message) => void) {
    let last: Frame | null = null,
      sid = '',
      rate = 1,
      beatMs = -Infinity;
    return {
      // the frame now; `id` names the hall it comes from (another hall starts again with the whole frame), nowMs is any steady clock
      push(id: string, f: Frame, nowMs: number, clockRate = 1) {
        const patch = last && id === sid ? F.diff(last, f) : null;
        if (!last || id !== sid) send({ t: 'all', sid: id, rate: clockRate, frame: f });
        else if (patch) send({ t: 'patch', sid: id, rate: clockRate, patch });
        else if (nowMs - beatMs >= BEAT_MS || clockRate !== rate) send({ t: 'beat', sid: id, rate: clockRate, rev: f.rev, at: f.at });
        else return;
        // (the frame object moves its `at` on by itself: the baseline is a copy of the outside)
        last = { ...f };
        sid = id;
        rate = clockRate;
        beatMs = nowMs;
      },
      /** somebody missed a message: the next one is whole */
      again() {
        last = null;
      },
      stop() {
        if (last || sid) send({ t: 'none' });
        last = null;
        sid = '';
      }
    };
  }

  // ---- the other side ----
  // feed() says what a message did: 'new' (draw again), 'same', or 'miss' (it does not fit: ask for the whole frame)
  function receiver() {
    let frame: Frame | null = null,
      sid = '',
      rate = 1,
      base = 0, // the app clock (µs) at 0 of the clock of this screen
      baseMs = 0,
      wallOff = 0; // wall ms at 0 µs of the app clock
    const nowUs = (ms: number) => Math.round(base + (ms - baseMs) * 1000 * rate);
    function clock(at: Frame['at'], ms: number, r: number, fresh: boolean) {
      const mine = nowUs(ms);
      // (a message that was on its way for long makes the clock late: the earliest one is the right one)
      if (fresh || r !== rate || r !== 1 || at.us > mine || at.us < mine - JUMP_US) {
        base = at.us;
        baseMs = ms;
      }
      rate = r;
      wallOff = at.wall - at.us / 1000;
    }
    function feed(m: Message | null | undefined, ms: number): 'new' | 'same' | 'miss' {
      if (!m || typeof m !== 'object') return 'same';
      if (m.t === 'none') {
        const had = !!frame;
        frame = null;
        sid = '';
        return had ? 'new' : 'same';
      }
      if (m.t === 'all') {
        if (!m.frame || !Array.isArray(m.frame.stages) || !m.frame.at) return 'miss';
        // (older than what is here already)
        if (frame && m.sid === sid && m.frame.rev < frame.rev) return 'same';
        const other = m.sid !== sid;
        clock(m.frame.at, ms, m.rate, other || !frame);
        frame = m.frame;
        sid = m.sid;
        return 'new';
      }
      if (!frame || m.sid !== sid) return 'miss';
      if (m.t === 'beat') {
        if (m.rev > frame.rev) return 'miss';
        if (m.rev === frame.rev) clock(m.at, ms, m.rate, false);
        return 'same';
      }
      if (m.t !== 'patch' || !m.patch) return 'same';
      if (m.patch.rev <= frame.rev) return 'same';
      const next = F.apply(frame, m.patch);
      if (!next) return 'miss';
      frame = next;
      clock(m.patch.at, ms, m.rate, false);
      return 'new';
    }
    return {
      feed,
      frame: () => frame,
      nowUs,
      rate: () => rate,
      /** the whole of it as a message, with its clock at this moment: for a screen that opens now */
      whole(ms: number): Message {
        if (!frame) return { t: 'none' };
        const us = nowUs(ms);
        return { t: 'all', sid, rate, frame: { ...frame, at: { us, wall: wallOff + us / 1000 } } };
      }
    };
  }

  const api = { sender, receiver, BEAT_MS };
  root.RallyShare = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RallyShare: typeof RallyShareLib;
