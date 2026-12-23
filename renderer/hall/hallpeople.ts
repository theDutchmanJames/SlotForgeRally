// What the Database knows of the people of a rally (SlotForge Rally): nickname, callsign, flag, avatar and team of a driver, make, make logo and picture of
// a car. One helper for every rally frame of the main window (the live screens, the commentary, the podium screens) and for the photos of Hall Control:
//   HallPeople.of(event, lists)      the same, from records that are here already (pure)
//   HallPeople.source(event)         { people, pictures, art } for RallyFrame.create, kept up to date by itself
//   HallPeople.photos                the avatars by driver, for the desks (HallRun.create photos)
// The frame asks often: the answer is the same object until something in it changed.
const HallPeopleLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  type People = Record<string, SF.RallyFramePerson>;
  interface Lists {
    drivers: Record<string, Any | null>;
    cars: Record<string, Any | null>;
    teams: readonly Any[];
    makers: readonly Any[];
  }
  type Any = any; // records of the database, read field by field
  const LOOK_MS = 5000;
  const word = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const some = (o: SF.RallyFramePerson): SF.RallyFramePerson => Object.fromEntries(Object.entries(o).filter(([, v]) => v));
  const makers = (): typeof CarMakersLib => (typeof module !== 'undefined' ? require!('../carmakers.js') : root.CarMakers);

  function of(event: Pick<SF.RallyEvent, 'entries'>, l: Lists): { people: People; pictures: Record<string, string> } {
    const people: People = {},
      pictures: Record<string, string> = {};
    for (const e of event.entries) {
      const d = l.drivers[e.driverId] || {},
        c = l.cars[e.carId] || {},
        t = l.teams.find(x => Array.isArray(x?.drivers) && x.drivers.includes(e.driverId)) || {},
        make = word(c.manufacturer);
      people[e.entryId] = some({ nickname: word(d.nickname), callsign: word(d.callsign), flag: word(d.flag), avatar: word(d.avatar), team: word(t.name), teamPicture: word(t.picture), make, makeLogo: make ? makers().logoOf(make, l.makers as SF.CarMaker[]) : '' }); // prettier-ignore
      if (word(c.picture)) pictures[e.entryId] = c.picture;
    }
    return { people, pictures };
  }

  // ---- the ones of the hall that is open, read from the database ----
  let key = '', // whose records these are: the entries of the event
    entriesOf: unknown = null,
    epoch: unknown = null,
    lookedMs = -Infinity,
    reading = false,
    now: ReturnType<typeof of> = { people: {}, pictures: {} };
  const photos: Record<string, string> = {};
  const listeners = new Set<() => void>();
  const epochNow = () => (typeof api !== 'undefined' && api.writeEpoch ? api.writeEpoch() : 0);
  async function read(event: SF.RallyEvent) {
    reading = true;
    const mine = key;
    try {
      // (one record at a time: a record may hold a big picture, and the clocks go on meanwhile)
      const all = async (entity: SF.Entity, ids: string[]) => {
        const got: Record<string, Any> = {};
        for (const id of new Set(ids)) got[id] = await Promise.resolve(api.getRecord!(entity, id)).catch(() => null);
        return got;
      };
      const optional = (entity: string) => Promise.resolve(api.list(entity as SF.Entity)).then(x => (Array.isArray(x) ? x : []), () => []); // prettier-ignore
      const next = of(event, { drivers: await all('drivers', event.entries.map(e => e.driverId)), cars: await all('slotcars', event.entries.map(e => e.carId)), teams: await optional('teams'), makers: await optional('carmakers') }); // prettier-ignore
      if (mine !== key) return; // (another rally was opened)
      const people = same(now.people, next.people) ? now.people : next.people,
        pictures = same(now.pictures, next.pictures) ? now.pictures : next.pictures;
      if (people === now.people && pictures === now.pictures) return;
      now = { people, pictures };
      for (const id of Object.keys(photos)) delete photos[id];
      for (const e of event.entries) if (people[e.entryId]?.avatar) photos[e.driverId] = people[e.entryId].avatar!;
      listeners.forEach(f => f());
    } catch (e) {
      console.error('The drivers and cars of the rally could not be read:', e);
    } finally {
      reading = false;
    }
  }
  const same = (a: object, b: object) => JSON.stringify(a) === JSON.stringify(b);
  function look(event: SF.RallyEvent) {
    if (typeof api === 'undefined' || !api.getRecord) return;
    if (event.entries !== entriesOf) {
      entriesOf = event.entries;
      const k = event.id + '|' + event.entries.map(e => `${e.entryId}:${e.driverId}:${e.carId}`).join();
      if (k !== key) {
        // (nobody of another rally is shown)
        if (key.split('|')[0] !== event.id) now = { people: {}, pictures: {} };
        key = k;
        epoch = null;
        lookedMs = -Infinity;
      }
    }
    const ms = performance.now();
    if (reading || ms - lookedMs < LOOK_MS || epoch === epochNow()) return;
    lookedMs = ms;
    epoch = epochNow();
    void read(event);
  }
  const source = (event: () => SF.RallyEvent) => ({
    people: () => (look(event()), now.people),
    pictures: () => now.pictures,
    ...(root.RallyArt ? { art: root.RallyArt.art as () => SF.RallyArt } : {})
  });

  const api_ = { of, source, photos, onChange: (f: () => void) => (listeners.add(f), () => void listeners.delete(f)) };
  root.HallPeople = api_;
  if (typeof module !== 'undefined') module.exports = api_;
  return api_;
})(typeof window !== 'undefined' ? window : globalThis);
declare var HallPeople: typeof HallPeopleLib;
