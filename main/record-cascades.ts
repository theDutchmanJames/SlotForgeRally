'use strict';
// Shared domain deletion rules; each backend supplies its transaction. The races and laps of a lap race in an older database are not
// touched: nothing shows them any more, and what a car drove in them stays in its mileage.
const schema = require('./schema');
function dependencies(entity: string) {
  const special: Record<string, string[]> = {
    tracks: ['championships', 'events'],
    drivers: ['teams', 'championships', 'events'],
    slotcars: ['championships', 'events'],
    rulebooks: ['events', 'championships'],
    events: ['championships'],
    teams: ['championships'],
    // (drivers and teams: the class an older version kept with them has no field any more, so the schema does not name it)
    raceclasses: ['championships', 'events', 'rulebooks', 'drivers', 'teams']
  };
  return [
    ...new Set<string>([
      entity,
      ...(special[entity] || []),
      ...Object.entries<any>(schema) // any: schema.ts's entities (its module.exports is an unnamed object literal, so no type of it can be exported without changing the code)
        .filter(([, s]) => (s.fields || []).some((f: { type?: string; ref?: string }) => f.type === 'ref' && f.ref === entity))
        .map(([name]) => name)
    ])
  ];
}
function remove(d: Partial<SF.DatabaseFile>, entity: string, id: string) {
  // (a rally that still has to be driven, a championship, a rulebook: what they use is not taken away from under them)
  const used = require('../renderer/rallyrecords.js').inUse(d, entity, id);
  if (used) throw Error(used);
  if (entity === 'events')
    (d.championships || []).forEach((c: { rounds?: { event?: string }[] }) =>
      (c.rounds || []).forEach(r => {
        if (r.event === id) r.event = '';
      })
    );
  if (entity === 'raceclasses') {
    // Remove current catalogue links, never frozen race/heat/championship history.
    for (const table of ['slotcars', 'drivers', 'teams'])
      d[table].forEach((row: { raceClass?: string }) => {
        if (row.raceClass === id) row.raceClass = '';
      });
  }
  if (entity === 'tracks')
    d.championships.forEach((c: { rounds?: { track?: string }[] }) =>
      (c.rounds || []).forEach(r => {
        if (r.track === id) r.track = '';
      })
    );
  if (entity === 'teams')
    d.championships.forEach((c: SF.ChampionshipRosterLinks) =>
      (c.roster || []).forEach(x => {
        if (x.team === id) x.team = '';
      })
    );
  // (the car or the class of a driver in a championship: empty again, the driver stays)
  if (entity === 'slotcars' || entity === 'raceclasses')
    (d.championships || []).forEach((c: SF.ChampionshipRosterLinks) =>
      (Array.isArray(c.roster) ? c.roster : []).forEach(x => {
        const key = entity === 'slotcars' ? 'car' : 'class';
        if (x[key] === id) x[key] = '';
      })
    );
  if (entity === 'drivers')
    d.championships.forEach((c: SF.ChampionshipRosterLinks) => {
      if (Array.isArray(c.roster)) c.roster = c.roster.filter(x => x.driver !== id);
    });
  if (entity === 'drivers') {
    d.teams.forEach((t: SF.Team) => {
      if (Array.isArray(t.drivers)) t.drivers = t.drivers.filter((x: string) => x !== id);
    });
  }
  for (const [table, definition] of Object.entries<any>(schema))
    // any: schema.ts's entities (its module.exports is an unnamed object literal, so no type of it can be exported without changing the code)
    for (const field of definition.fields || [])
      if (field.type === 'ref' && field.ref === entity) for (const row of d[table] || []) if (row[field.key] === id) row[field.key] = '';
  d[entity] = d[entity].filter((r: { id: string }) => r.id !== id);
}
// (2.4) One driver merged into another: the kept driver takes over every team place, roster place, rally and class of the duplicate, then the duplicate is
// removed. (The runs follow in sqlite-rally.ts.)
function merge(d: Partial<SF.DatabaseFile>, fromId: unknown, intoId: unknown) {
  if (typeof fromId !== 'string' || !fromId || typeof intoId !== 'string' || !intoId) throw new Error('Choose two drivers to merge.');
  if (fromId === intoId) throw new Error('A driver cannot be merged into itself.');
  const from = (d.drivers || []).find((r: SF.Driver) => r.id === fromId),
    into = (d.drivers || []).find((r: SF.Driver) => r.id === intoId);
  if (!from) throw new Error('The driver to merge was not found.');
  if (!into) throw new Error('The driver to keep was not found.');
  const name = into.name;
  (d.teams || []).forEach((t: SF.Team) => {
    if (!Array.isArray(t.drivers) || !t.drivers.includes(fromId)) return;
    const out: string[] = [];
    for (const x of t.drivers.map((x: string) => (x === fromId ? intoId : x))) if (x !== intoId || !out.includes(x)) out.push(x);
    t.drivers = out;
  });
  (d.championships || []).forEach((c: SF.ChampionshipRosterLinks) => {
    if (!Array.isArray(c.roster) || !c.roster.some(x => x.driver === fromId)) return;
    const kept = c.roster.some(x => x.driver === intoId);
    c.roster = kept ? c.roster.filter(x => x.driver !== fromId) : c.roster;
    c.roster.forEach(x => {
      if (x.driver === fromId) x.driver = intoId;
    });
  });
  (d.events || []).forEach((e: any) => {
    // any: an events record (the event of the engine)
    const points = `plugin-points:${fromId}:`; // (points of a rule plugin that the Director took off, kept by driver: ruling.ts, pointsId)
    if (!JSON.stringify([e.entries, e.groups, e.keepTogether]).includes(JSON.stringify(fromId)) && !e.waived?.some((w: string) => w.startsWith(points))) return; // prettier-ignore
    e.entries = (e.entries || []).map((x: SF.RecordBase) =>
      x.driverId === fromId ? { ...x, driverId: intoId, ...(name !== undefined ? { driverName: name } : {}) } : x
    );
    e.groups = (e.groups || []).map((g: { driverIds: string[] }) => ({ ...g, driverIds: [...new Set(g.driverIds.map(x => (x === fromId ? intoId : x)))] })); // prettier-ignore
    if (e.waived)
      e.waived = [
        ...new Set(e.waived.map((w: string) => (w.startsWith(points) ? `plugin-points:${intoId}:${w.slice(points.length)}` : w)))
      ];
    if (e.keepTogether) e.keepTogether = e.keepTogether.map((p: string[]) => [...new Set(p.map(x => (x === fromId ? intoId : x)))]).filter((p: string[]) => p.length > 1); // prettier-ignore
  });
  for (const [table, definition] of Object.entries<any>(schema))
    // any: schema.ts's entities (its module.exports is an unnamed object literal, so no type of it can be exported without changing the code)
    for (const field of definition.fields || [])
      if (field.type === 'ref' && field.ref === 'drivers')
        for (const row of d[table] || []) if (row[field.key] === fromId) row[field.key] = intoId;
  d.drivers = d.drivers.filter((r: SF.Driver) => r.id !== fromId);
}
module.exports = { remove, merge, dependencies };
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
