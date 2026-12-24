// What stands beside the rally that is open (SlotForge Rally): the stage records, the personal bests from before tonight, and the championship it is a
// round of. Every rally frame of the main window that shows or says results takes them from here (the live screens, the commentary, the podium screens):
//   HallBook.source(hall)            { records, pbs, championship } for RallyFrame.create, kept up to date by itself
//   HallBook.bestsOf(event, rows, rulebook)    the best time per driver and stage, of the runs that were driven the way the stage is run tonight (pure)
//   HallBook.onChange(f)             something of it was read: whoever draws from a frame draws again
// A frame asks often: the answer is the same object until something in it changed.
const HallBookLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const Store: typeof HallStoreLib = node ? require!('./hallstore.js') : root.HallStore;
  type Champ = ReturnType<NonNullable<SF.RallyFrameSource['championship']>>;
  type Hall = Pick<SF.RallyFrameHall, 'event'> & { rulebook?(): unknown };
  const LOOK_MS = 5000;
  const epochNow = () => (typeof api !== 'undefined' && api.writeEpoch ? api.writeEpoch() : 0);
  // (the results of the app are in its database; a rally in memory has nothing beside it)
  const stored = () => typeof HallControl !== 'undefined' && HallControl.store?.()?.kind === 'app';

  function bestsOf(event: SF.RallyEvent, rows: readonly SF.RallyBestRow[], rulebook?: unknown): Record<string, number> {
    const out: Record<string, number> = {};
    for (const driverId of new Set(rows.map(r => r.driverId)))
      for (const [stage, list] of Object.entries(
        Store.recordsOf(
          event,
          rows.filter(r => r.driverId === driverId),
          rulebook
        )
      ))
        // prettier-ignore
        out[`${driverId}|${event.stages.find(s => s.stage === Number(stage))!.id}`] = Math.min(...list.map(r => r.us));
    return out;
  }
  function recordsOf(event: SF.RallyEvent, now: SF.HallRecords | null | undefined): SF.RallyRecordIn[] {
    return Object.entries(now || {}).flatMap(([n, list]) => {
      const stageId = event.stages.find(s => s.stage === Number(n))?.id;
      return stageId ? list.map(r => ({ stageId, us: r.us, name: r.name, car: r.car || '', classId: r.classId || event.entries.find(e => e.no === r.no)?.classId || '', ...(r.date ? { date: r.date } : {}) })) : []; // prettier-ignore
    });
  }

  // ---- of the rally that is open ----
  // One for all frames of the same hall, so that the database is read once.
  function follow(hall: Hall) {
    let from: SF.HallRecords | null = null,
      stagesOf: unknown = null,
      records: SF.RallyRecordIn[] = [];
    function recordsNow(): SF.RallyRecordIn[] {
      const now = (typeof HallControl !== 'undefined' && HallControl.scene()?.records) || null,
        event = hall.event();
      if (now === from && event.stages === stagesOf) return records;
      from = now;
      stagesOf = event.stages;
      const next = recordsOf(event, now);
      return JSON.stringify(next) === JSON.stringify(records) ? records : (records = next);
    }

    // the personal bests: read once (and again when a driver comes in); the runs of tonight are never among them, also not after a restart of the app
    let rows: SF.RallyBestRow[] = [],
      bests: Record<string, number> = {},
      drivers = '',
      againMs = 0,
      madeOf: unknown[] = [];
    async function readBests(event: SF.RallyEvent) {
      const got: SF.RallyBestRow[] = [];
      for (const driverId of new Set(event.entries.map(e => e.driverId)))
        got.push(...(await api.rallyBests!({ driverId, except: event.id })));
      rows = got;
      tell();
    }
    function pbs(): Record<string, number> {
      const event = hall.event(),
        key = [rows, event.entries, event.stages, event.overrides, hall.rulebook?.()];
      if (againMs && performance.now() > againMs) madeOf = [];
      if (key.every((k, i) => k === madeOf[i])) return bests;
      madeOf = key;
      const who = [...new Set(event.entries.map(e => e.driverId))].sort().join('\n');
      if (who !== drivers && stored()) {
        drivers = who;
        againMs = 0;
        readBests(event).catch(e => {
          console.error('The personal bests could not be read:', e);
          drivers = '';
          againMs = performance.now() + 10 * LOOK_MS;
        });
      }
      const next = bestsOf(event, rows, hall.rulebook?.());
      if (JSON.stringify(next) !== JSON.stringify(bests)) bests = next;
      return bests;
    }

    // the championship: read when the rally opens, and again when it, its rulebook or another round of it changed
    let champ: Champ = null,
      champOf = '',
      lookedMs = -Infinity,
      epoch: unknown = null,
      reading = false;
    async function readChampionship(event: SF.RallyEvent) {
      reading = true;
      try {
        const rec: any = await api.getRecord!('championships', event.championship!.id), // any: a record of the database
          book = rec?.rulebook ? await Promise.resolve(api.getRecord!('rulebooks' as SF.Entity, rec.rulebook)).catch(() => null) : null,
          rounds = new Set((rec?.rounds || []).map((r: { event?: string }) => r.event)),
          rallies = ((await api.rallyEvents?.({ context: 'event' })) || []) as SF.RallyEventRow[],
          key = JSON.stringify([event.id, event.championship, rec, book, rallies.filter(r => r.eventId !== event.id && rounds.has(r.eventId)).map(r => [r.eventId, r.revision, r.updatedAt])]); // prettier-ignore
        if (key === champOf) return;
        const next = rec && typeof RallySetup !== 'undefined' ? await RallySetup.championshipOf(event) : null;
        champOf = key;
        champ = next;
        tell();
      } catch (e) {
        console.error('The championship could not be read:', e);
      } finally {
        reading = false;
      }
    }
    function championship(): Champ {
      const event = hall.event(),
        ms = performance.now();
      if (!event.championship) return null;
      if (!reading && ms - lookedMs >= LOOK_MS && epoch !== epochNow() && stored()) {
        lookedMs = ms;
        epoch = epochNow();
        void readChampionship(event);
      }
      return champ;
    }
    return { records: recordsNow, pbs, championship };
  }
  const followed = new WeakMap<object, ReturnType<typeof follow>>();
  function source(hall: Hall): ReturnType<typeof follow> {
    let f = followed.get(hall);
    if (!f) followed.set(hall, (f = follow(hall)));
    return f;
  }
  const listeners = new Set<() => void>(),
    tell = () => listeners.forEach(f => f());

  const api_ = { source, bestsOf, recordsOf, onChange: (f: () => void) => (listeners.add(f), () => void listeners.delete(f)) };
  root.HallBook = api_;
  if (typeof module !== 'undefined') module.exports = api_;
  return api_;
})(typeof window !== 'undefined' ? window : globalThis);
declare var HallBook: typeof HallBookLib;
