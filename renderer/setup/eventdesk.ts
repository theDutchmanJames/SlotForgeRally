// One stored rally that is being prepared (SlotForge Rally): the hall behind the event pages of Rally Setup. When the rally is open in Hall Control its own
// session is used, else the rally is opened quietly from the storage (ResultsBook.openSession: nothing runs, and no checkpoint is left). Every change goes
// through the engine and is saved with its audit line before the page says it is done.
const EventDeskLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  type Session = ReturnType<typeof HallRun.create>;
  type Output = SF.RallyDeskOutput & { warnings?: string[] };
  type Done = { event: SF.RallyEvent; audit?: SF.RallyEventAudit } | { error: string };
  let session: Session | null = null,
    own = false,
    locked = '';
  const hall = () => (typeof HallControl !== 'undefined' && HallControl.active() ? HallControl.session() : null);

  async function drop() {
    const s = session,
      mine = own;
    session = null;
    own = false;
    locked = '';
    if (s && mine) await s.stop();
  }
  /** the session of a rally; null: it is not in the storage. fresh: read it again (its record was changed) */
  async function open(eventId: string, fresh = false): Promise<Session | null> {
    const h = hall();
    if (h && h.hall.event().id === eventId) {
      if (session !== h) await drop();
      own = false;
      return (session = h);
    }
    if (!fresh && own && session?.hall.event().id === eventId) return session;
    await drop();
    const store = HallControl.store(),
      s = await ResultsBook.openSession(eventId, store);
    if (!s) return null;
    session = s;
    own = true;
    const c = await store.loadCheckpoint(eventId).catch(() => null);
    locked = c && c.eventId === eventId && c.snapshot.event.state !== 'final' ? 'This rally was still open when the app stopped. Resume it or close it on Home first.' : ''; // prettier-ignore
    return s;
  }
  // what was asked of the hall, saved; throws the sentence that says why not. Warnings (an entry over its limit) come back and nothing has changed
  async function done(f: (s: Session) => Output): Promise<string[]> {
    const s = session;
    if (!s) throw new Error('This rally is not open any more.');
    if (locked) throw new Error(locked);
    const o: Output = s.take(f(s));
    if (o.warnings?.length && o.error) return o.warnings;
    if (o.error) throw new Error(o.error);
    await s.saved();
    if (s.unsaved()) throw new Error(`It is changed here, but it could not be saved yet: ${s.saveError()} It is tried again every few seconds.`); // prettier-ignore
    return [];
  }
  const change = (fn: (event: SF.RallyEvent, who: SF.RallyCtx) => Done | (Done & { warnings?: string[] })) =>
    done(s => {
      const ctx = s.ctx();
      let warnings: string[] | undefined;
      const o = s.hall.change(e => {
        const r = fn(e, ctx) as Done & { warnings?: string[] };
        if ('error' in r) warnings = r.warnings;
        return r;
      }, ctx);
      return { ...o, ...(warnings ? { warnings } : {}) };
    });
  /** the rules of this rally only (path → value; what is left out goes by the rulebook) */
  const overrides = (values: Record<string, unknown>) => done(s => s.hall.recalculate({ overrides: values }, s.ctx()));
  /**
   * Changes the record itself: the stages, the classes, the rulebook or the name. Only before the start (later it is the rally as it was driven), or for
   * the few fields that stay free. Then the rally is read again.
   */
  async function rewrite(
    eventId: string,
    fn: (record: Record<string, any>) => Record<string, any>,
    lists: Record<string, any[]>
  ): Promise<void> {
    // any: records of the database -- prettier-ignore
    if (locked) throw new Error(locked);
    if (hall()?.hall.event().id === eventId) throw new Error('This rally is open in Hall Control. Close it there before you change this.');
    await session?.saved();
    const old = ((await api.list('events' as SF.Entity)) as any[]).find(r => r.id === eventId); // any: a record of the database
    if (!old) throw new Error('This rally is not in the database any more.');
    const { id: _id, ...rec } = RallyRecords.eventDraft(fn(structuredClone(old)), lists);
    await api.update('events' as SF.Entity, eventId, rec as any); // any: a record of the database
    await open(eventId, true);
  }

  const api_ = {
    open,
    drop,
    done,
    change,
    overrides,
    rewrite,
    session: () => session,
    locked: () => locked,
    inHall: () => !!session && !own
  };
  root.EventDesk = api_;
  return api_;
})(typeof window !== 'undefined' ? window : globalThis);
declare var EventDesk: typeof EventDeskLib;
