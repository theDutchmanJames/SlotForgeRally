// What a Director page on a phone or tablet does in the running hall (SlotForge Rally): the command (checked by the server, rally-net.ts) is given to the
// hall as a button of the desk would do it, signed "Director (phone)" in the audit trail. A phone looks at the hall a moment later than Hall Control
// does: when another car is on the desk by now, the command is refused instead of hitting the wrong run. Pure: no page.
const HallPhoneLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const Ask: typeof ServiceAskLib = node ? require!('./serviceask.js') : root.ServiceAsk;
  const K: typeof RallyCorrectionsLib = node ? require!('../rally/corrections.js') : root.RallyCorrections;
  const Ruling: typeof RallyRulingLib = node ? require!('../rally/ruling.js') : root.RallyRuling;
  type Session = ReturnType<typeof HallRunLib.create>;
  const BY = 'Director (phone)';
  function run(
    session: Session | null,
    c: SF.RallyPhoneCommand,
    callAgain: (stage: number, entryId: string | null) => void = () => {}
  ): SF.LiveAnswer {
    if (!session) return { ok: false, error: 'No rally is open in Hall Control.' };
    // (two cars at once: the lane the phone shows, or else the one of Hall Control)
    const d = (session.hall.desk(c.stage, c.lane) || session.desk(c.stage))?.data;
    if (!d) return { ok: false, error: `This rally has no stage ${c.stage}.` };
    const name = c.commands[0],
      a = c.args;
    // a service card of a racer: the one the Director saw, not one that came after it
    if (name === 'acceptCard' || name === 'refuseCard') {
      const v = { entryId: a.entryId!, loop: a.loop! },
        now = Ask.waiting(session).find(x => x.entryId === v.entryId && x.loop === v.loop);
      if (!now) return { ok: false, error: 'This card does not wait any more.' };
      if (now.wall !== a.sent) return { ok: false, error: 'The racer sent another card meanwhile: look again.' };
      if (name === 'refuseCard') return (Ask.refuse(session, v), { ok: true });
      const error = Ask.accept(session, v, BY);
      return error ? { ok: false, error } : { ok: true };
    }
    const ctx = session.ctx(BY),
      runId = `${a.entryId}@${c.stage}`,
      about = ['penalty', 'rulePenalty', 'points', 'editTime', 'typeOther'].includes(name), // (about a result: it does not matter which car is on the desk)
      answer = (o: { error?: string }): SF.LiveAnswer => (o.error ? { ok: false, error: o.error } : { ok: true });
    if (!about && c.seen !== undefined && c.seen !== (d.entryId || '')) return { ok: false, error: 'This stage moved on: look again before you press.' }; // prettier-ignore
    if (a.attempt !== undefined && a.attempt !== d.attempt)
      return { ok: false, error: 'This car started again: look again before you press.' };
    switch (name) {
      case 'callAgain':
        if (d.state !== 'CarCalled') return { ok: false, error: 'No car is called to this stage now.' };
        callAgain(c.stage, d.entryId);
        return { ok: true };
      case 'penalty':
        return answer(session.take(session.hall.correct(runId, { kind: 'penalty', value: { sec: a.sec, label: a.reason }, reason: a.reason }, ctx))); // prettier-ignore
      case 'rulePenalty': {
        const x = K.byRule(session.hall.cfg(), a.rule!, a.reason!);
        return answer('error' in x ? x : session.take(session.hall.correct(runId, x, ctx)));
      }
      case 'points':
        return answer(
          session.take(session.hall.change(e => Ruling.give(e, a.entryId!, a.pts!, { by: ctx.by, wall: ctx.wall }, a.reason!), ctx))
        );
      case 'editTime':
        // (a run without a time of its own, a breakdown for example: the time is typed, and marked M)
        return answer(session.take(session.hall.correct(runId, session.hall.results().find(r => r.runId === runId)?.status === 'ok' ? { kind: 'editTime', value: { us: a.us }, reason: a.reason } : { kind: 'typeTime', value: { us: a.us, from: a.from || 'stopwatch' }, reason: a.reason }, ctx))); // prettier-ignore
      case 'typeOther':
        return answer(session.take(session.hall.typeTimes([{ entryId: a.entryId!, stage: c.stage, us: a.us! }], a.from!, a.reason!, ctx)));
    }
    const o = c.commands.reduce<SF.RallyDeskOutput | null>((was, x, i) => (was?.error ? was : session.command(c.stage, x as SF.RallyCommandName, { ...(i ? {} : (a as SF.RallyCommandArgs)), ...(d.lane ? { lane: d.lane } : {}) }, BY)), null)!; // prettier-ignore
    return { ...answer(o), ...(o.error && name === 'call' && !a.override ? { anyway: true } : {}) };
  }
  const api = { run, BY };
  root.HallPhone = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var HallPhone: typeof HallPhoneLib;
