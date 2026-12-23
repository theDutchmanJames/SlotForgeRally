// The demo rally (SlotForge Rally): "Winter Stages – Club Night 3", a made-up club night with 22 cars, 5 stages and 4 groups, ready for its first slot on
// the virtual hall. For trying Hall Control without hardware; its runs are marked as simulated, so they never count for a record or a championship.
const HallDemoLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  // number, driver, car, class, first rallied, rear axle (mm)
  const CARS: [number, string, string, string, number, number][] = [
    [1, 'Jeroen Bakker', 'Ford Escort Mk2', 'classic', 1975, 57.4],
    [2, 'Jeroen Bakker', 'Audi Quattro A2', '80s90s', 1983, 59.2],
    [3, 'Pieter Jansen', 'Subaru Impreza Rally', 'modern', 2001, 61],
    [4, 'Pieter Jansen', 'Lancia Fulvia HF', 'classic', 1969, 55.8],
    [5, 'Bram Mulder', 'Citroën C4 Rally', 'modern', 2007, 61.4],
    [6, 'Bram Mulder', 'Alpine A110', 'classic', 1971, 56.1],
    [7, 'Lotte Visser', 'Lancia 037', '80s90s', 1982, 59.6],
    [8, 'Tom Hendriks', 'Toyota Celica GT-Four', '80s90s', 1988, 59],
    [9, 'Eva de Boer', 'Lancia Stratos', 'classic', 1974, 57.9],
    [10, 'Iris Smit', 'Mitsubishi Lancer Evo VI', '80s90s', 1999, 59.8],
    [11, 'Kees Dekker', 'Ford Focus RS Rally', 'modern', 2003, 61.2],
    [12, 'Sanne de Vries', 'Peugeot 205 T16', '80s90s', 1984, 59.1],
    [13, 'Sanne de Vries', 'Peugeot 206 Rally', 'modern', 2000, 61.1],
    [14, 'Mila Bos', 'Mini Cooper S', 'classic', 1964, 54],
    [15, 'Daan Vos', 'Ford Sierra Cosworth', '80s90s', 1987, 59.4],
    [16, 'Noor Peters', 'Škoda Fabia Rally', 'modern', 2003, 61.3],
    [17, 'Ruben Meijer', 'Datsun 240Z', 'classic', 1971, 57],
    [18, 'Fleur Kok', 'Mini Cooper S', 'classic', 1964, 54],
    [19, 'Sem Willems', 'Lancia Delta Integrale', '80s90s', 1988, 59.5],
    [20, 'Julia de Graaf', 'Volkswagen Polo R Rally', 'modern', 2013, 61.5],
    [21, 'Tom Hendriks', 'Ford Fiesta Rally', 'modern', 2011, 61.6],
    [22, 'Iris Smit', 'BMW 2002 ti', 'classic', 1969, 56.7]
  ];
  const GROUPS: Record<string, string[]> = {
    A: ['Pieter Jansen', 'Lotte Visser', 'Jeroen Bakker', 'Sanne de Vries'],
    B: ['Bram Mulder', 'Eva de Boer', 'Tom Hendriks', 'Iris Smit'],
    C: ['Kees Dekker', 'Mila Bos', 'Fleur Kok', 'Noor Peters'],
    D: ['Ruben Meijer', 'Daan Vos', 'Sem Willems', 'Julia de Graaf']
  };
  const ROTATION: Record<string, number[]> = { A: [1, 2, 3, 4, 5], B: [3, 1, 2, 5, 4], C: [2, 4, 5, 1, 3], D: [4, 5, 1, 3, 2] };
  const CLASSES: [string, string, string, 'before' | 'between' | 'from', number, number, number][] = [
    ['classic', 'Classic', '#c9a227', 'before', 1980, 0, 58],
    ['80s90s', '80s & 90s', '#3fb0a8', 'between', 1980, 1999, 60],
    ['modern', 'Modern', '#5b8def', 'from', 2000, 0, 62]
  ];
  const id = (name: string) => name.toLowerCase().replaceAll(' ', '-');

  // the rally, its first slot a minute from now
  function event(now: number): SF.RallyEvent {
    const day = new Date(now),
      base = { scale: 32, overrides: {}, lanes: 1, lightsBy: 'board', powerRelay: true, marshalButton: true };
    return RallyEventOf({
      id: 'demo-' + now.toString(36),
      name: 'Winter Stages – Club Night 3',
      date: `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`,
      rulebookId: 'default',
      stages: [
        { ...base, stage: 1, id: 'demo-forest-loop', name: 'Forest Loop', type: 'lapLoop', laps: 3, lengthM: 13.4, surface: 'gravel' },
        {
          ...base,
          stage: 2,
          id: 'demo-quarry-climb',
          name: 'Quarry Climb',
          type: 'pointToPoint',
          splits: 2,
          lengthM: 9.8,
          surface: 'tarmac'
        },
        {
          ...base,
          stage: 3,
          id: 'demo-twin-ridge',
          name: 'Twin Ridge',
          type: 'crossover',
          laps: 2,
          lanes: 2,
          lengthM: 11.2,
          surface: 'mixed'
        },
        { ...base, stage: 4, id: 'demo-snow-pass', name: 'Snow Pass', type: 'lapLoop', laps: 4, lengthM: 8.9, surface: 'snow', lightsBy: 'none', overrides: { run: { startType: 'flying' } } }, // prettier-ignore
        {
          ...base,
          stage: 5,
          id: 'demo-harbour-sprint',
          name: 'Harbour Sprint',
          type: 'pointToPoint',
          splits: 1,
          lengthM: 7.6,
          surface: 'tarmac'
        }
      ],
      classes: CLASSES.map(([cid, name, colour, op, a, b, axle]) => ({
        id: cid,
        name,
        colour,
        rules: [
          op === 'between' ? { field: 'firstRallied', op: 'between', value: [a, b] } : { field: 'firstRallied', op: op === 'before' ? '<' : '>=', value: a }, // prettier-ignore
          { field: 'rearAxleMm', op: '<=', value: axle }
        ]
      })) as SF.RallyClass[],
      entries: CARS.map(([no, name, car, classId]) => ({
        entryId: 'e' + no,
        no,
        driverId: id(name),
        driverName: name,
        carId: no === 18 ? 'car14' : 'car' + no,
        carName: car,
        classId,
        groupId: Object.keys(GROUPS).find(g => GROUPS[g].includes(name))!,
        tags: no === 14 || no === 18 ? ['junior'] : [],
        rtr: [14, 16, 18, 20].includes(no),
        checkIn: 'in' as const,
        scrut: [],
        parc: []
      })),
      groups: Object.entries(GROUPS).map(([g, names]) => ({ id: g, driverIds: names.map(id) })),
      rotation: {
        mode: 'golf',
        how: 'balanced',
        seed: null,
        slots: 5,
        stages: [1, 2, 3, 4, 5],
        groups: ['A', 'B', 'C', 'D'],
        cells: [0, 1, 2, 3, 4].map(s => Object.fromEntries(Object.entries(ROTATION).map(([g, r]) => [g, r[s]])))
      } as SF.RallyRotation,
      state: 'checkin',
      seed: 48213,
      startWall: Math.ceil(now / 60000) * 60000,
      simulated: true
    });
  }
  const RallyEventOf = (raw: Partial<SF.RallyEvent>): SF.RallyEvent =>
    (typeof module !== 'undefined' ? require!('../rally/event.js') : root.RallyEvent).create(raw);

  const api = { event };
  root.HallDemo = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var HallDemo: typeof HallDemoLib;
