// The cards of Home for the rally (SlotForge Rally): which ones there are, their options, and what stands on Home until the user customizes it. The rules of
// the grid (where a card sits, how wide it is) are those of homegrid.ts; this is the list it works with. No page.
const HomeCatalogueLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const Grid: typeof HomeGridLib = node ? require!('../homegrid.js') : root.HomeGrid;
  type Option = SF.HomeCardOption;

  const COUNTS = ['3', '5', '8', '10'].map(n => [n, n]);
  const count = (label: string, def: string): Option => ({ key: 'count', label, type: 'select', choices: COUNTS, default: def });
  const pick = (key: string, label: string, choices: [string, string][], def = choices[0][0]): Option => ({ key, label, type: 'select', choices, default: def }); // prettier-ignore
  const yesNo = (key: string, label: string, on: boolean): Option => ({ key, label, type: 'check', default: on });
  const card = (key: string, label: string, note: string, options: Option[] = []): SF.HomeCard => ({ key, label, note, options });
  const PERIOD = (label: string, def: 'all' | 'year') => pick('period', label, [['year', 'This year'], ['all', 'All time']], def); // prettier-ignore

  // Where a shortcut goes: a tab, and maybe a page inside it.
  const SHORTCUTS: SF.HomeShortcut[] = [
    { key: 'results', label: 'Results', on: true, to: { results: 'standings' } },
    { key: 'rallies', label: 'All rallies', on: true, to: { results: 'rallies' } },
    { key: 'drivers', label: 'Drivers', on: true, to: { tab: 'database', sub: 'drivers' } },
    { key: 'slotcars', label: 'Slotcars', on: true, to: { tab: 'database', sub: 'slotcars' } },
    { key: 'tracks', label: 'Stages', on: true, to: { tab: 'database', sub: 'tracks' } },
    { key: 'timing', label: 'Timing Desk', on: true, to: { tab: 'settings', settingsSub: 'hardware' } },
    { key: 'custom', label: 'Customization', on: false, to: { tab: 'custom' } },
    { key: 'settings', label: 'App Settings', on: false, to: { tab: 'settings' } },
    { key: 'rules', label: 'Racing Rules', on: false, to: { tab: 'rules' } },
    { key: 'live', label: 'Live screens', on: false, to: null },
    { key: 'help', label: 'Help', on: true, to: { tab: 'settings', settingsSub: 'help' } }
  ];

  // (Notes and Countdown are the user's own words)
  const text = (key: string, label: string, max: number, def: string, placeholder: string): Option => ({ key, label, type: 'text', max, default: def, placeholder }); // prettier-ignore
  const notes = card(
    'notes',
    'Notes',
    'Your own words: the plan of the night, who marshals, what to watch on a stage. Every line is a note of its own',
    [
      text('title', 'Title of the card', 40, 'Notes', 'Notes'),
      { key: 'text', label: 'Your notes (a new line stays a new line)', type: 'longtext', max: 600, rows: 6, default: '', placeholder: 'Doors open 18:30, first car 19:00.' }, // prettier-ignore
      pick('size', 'Size of the text', [['normal', 'Normal'], ['large', 'Large']]), // prettier-ignore
      yesNo('showTitle', 'Show the title', true)
    ]
  );
  const countdown = card(
    'countdown',
    'Countdown',
    'The days, hours and minutes to the next rally night: the next rally with a start time, or the moment you type here',
    [
      text('title', 'What is coming', 40, '', 'The name of the next rally'),
      { ...text('when', 'When (empty: the next rally)', 16, '', '2026-11-22T19:30'), input: 'datetime-local' },
      text('where', 'Where (or empty)', 60, '', 'Clubhouse hall, doors open 18:30'),
      text('done', 'At zero it says', 40, 'Rally night!', 'Rally night!')
    ]
  );

  const CARDS: SF.HomeCard[] = [
    {
      ...card('start', 'Start the rally', 'The rally of tonight with a slot per stage. It is always on Home, across the top.'),
      fixed: true
    },
    card('standings', 'Rally standings', 'The standings of the rally so far: total time, gaps and the time of every stage', [
      pick('by', 'Show', [['overall', 'Overall'], ['class', 'Class'], ['group', 'Group']]), // prettier-ignore
      count('Cars shown', '5')
    ]),
    card('rotation', 'Next rotation', 'Which group goes to which stage, and how long until it does'),
    card('record', 'Records to beat', 'The record of every stage of the rally, and who came closest tonight', [
      { key: 'class', label: 'Records of (the name of a class; empty: all classes)', type: 'text', max: 40, default: '', placeholder: 'All classes' } // prettier-ignore
    ]),
    card('overview', 'Stage overview', 'Best time, average time and max times of every stage'),
    card('bests', 'Personal bests next up', 'The best time of the next car on every stage, in that car on that stage'),
    card('rules', 'Rules of this rally', 'What the rulebook of the rally says: max time, start, practice, jump start, tie-break'),
    notes,
    card('last', 'Last rally', 'The winner, the class winners and the stage wins of the last rally that was finished'),
    card('glance', 'At a glance', 'How many rallies, stage runs and stages there are, and who won most'),
    card('recent', 'Recent rallies', 'The latest rallies with their winners; click one to open its results', [count('Rallies shown', '5')]),
    card('fastest', 'Best stage times this week', 'The best times since Monday, in rallies and at practice', [
      pick('scope', 'Stages', [['one', 'One list: the stage that was driven most'], ['all', 'A list for every stage']]), // prettier-ignore
      count('Times per stage', '3')
    ]),
    card('records', 'Records on all stages', 'The record of every stage, also the ones that are not in the rally', [
      yesNo('classes', 'Show the record of every class', false)
    ]),
    card('top', 'Top drivers', 'Who has won most', [
      pick('what', 'Count', [['rallies', 'Rally wins'], ['classes', 'Class wins'], ['stages', 'Stage wins']]), // prettier-ignore
      PERIOD('Count the wins of', 'year'),
      count('Drivers shown', '5')
    ]),
    card('champ', 'Championship', 'The standings of the championship of the rally (or the newest one), and its next round', [count('Drivers shown', '5')]), // prettier-ignore
    card('form', 'Form', 'The places of the entered drivers in their last rallies, and their average gap to the winner', [count('Drivers shown', '5')]), // prettier-ignore
    card('h2h', 'Head to head', 'Two drivers compared, stage by stage and over the last rallies', [
      { key: 'a', label: 'First driver (empty: the leader)', type: 'text', max: 60, default: '', placeholder: 'The leader' },
      { key: 'b', label: 'Second driver (empty: the one behind)', type: 'text', max: 60, default: '', placeholder: 'The one behind' }
    ]),
    card('mileage', 'Car mileage', 'The cars that have driven most: stage runs and distance, from the length of the stages', [
      count('Cars shown', '3'),
      PERIOD('Count', 'all')
    ]),
    card(
      'service',
      'Service due',
      'The cars that need a service or soon will: laps since the last one against the service interval (Database, Slotcars)',
      [
        pick('show', 'Show', [['soon', 'Due and coming up'], ['due', 'Due only']]), // prettier-ignore
        pick('within', 'Coming up means within', [['5', '5% of the interval'], ['10', '10% of the interval'], ['20', '20% of the interval'], ['25', '25% of the interval']], '10'), // prettier-ignore
        count('Cars shown', '5')
      ]
    ),
    // (the cards of the rally game systems: only offered while the rulebook of the rally has the system on)
    { ...card('raweather', 'Weather', 'The weather on every stage now, and the first change that is forecast'), system: 'weather' },
    {
      ...card('ratyres', 'Tyres available', 'The tyres of the cars: the set that is on, the one that came off at service, and the new sets that are left', [count('Cars shown', '3')]), // prettier-ignore
      system: 'tyres'
    },
    countdown,
    card('milestones', 'Milestones', 'The next round numbers of the entered drivers: stage runs, stage wins, rally wins', [count('Milestones shown', '3')]), // prettier-ignore
    card(
      'shortcuts',
      'Shortcuts',
      'One click to the pages you use most',
      SHORTCUTS.map(s => yesNo('go_' + s.key, s.label, s.on))
    )
  ];

  // What stands on Home until it is customized: other cards for a rally night, a night with nothing planned and practice at home.
  type Mode = 'night' | 'none' | 'practice';
  const row = (...rows: [string, number?][][]): SF.HomeGrid => ({
    cols: 3,
    rows: rows.length,
    boards: rows.flatMap((r, i) => {
      let c = 1;
      return r.map(([key, w = 1]) => {
        const b = { c, r: i + 1, w, h: 1, opt: { card: key } };
        c += w;
        return b;
      });
    })
  });
  const DEFAULTS: Record<Mode, SF.HomeGrid> = {
    night: row([['standings', 2], ['rotation']], [['record'], ['overview'], ['bests']], [['notes'], ['rules', 2]]),
    none: row([['last'], ['countdown'], ['glance']]),
    practice: row([['fastest'], ['mileage'], ['milestones']])
  };
  // a rally night with the weather or the tyres on: both have a row of their own under the standings; the weather alone has the cell of the best times
  function nightWith(on: readonly SF.RallyGameSystem[]): SF.HomeGrid {
    const wx = on.includes('weather'),
      ty = on.includes('tyres');
    if (!wx && !ty) return DEFAULTS.night;
    const under: [string, number?][][] = [[['notes'], ['rules', 2]]],
      top: [string, number?][] = [['standings', 2], ['rotation']]; // prettier-ignore
    if (!ty) return row(top, [['record'], ['overview'], ['raweather']], ...under);
    return row(top, wx ? [['raweather'], ['ratyres', 2]] : [['ratyres', 3]], [['record'], ['overview'], ['bests']], ...under);
  }
  const rules = Grid.make(CARDS, SHORTCUTS, DEFAULTS.night);
  /** the grid of the user, or the usual one of this moment */
  const gridFor = (settings: { homeGrid?: unknown } | null | undefined, mode: Mode, on: readonly SF.RallyGameSystem[] = []): SF.HomeGrid =>
    settings?.homeGrid && typeof settings.homeGrid === 'object' && !Array.isArray(settings.homeGrid)
      ? rules.gridOf(settings)
      : rules.tidy(mode === 'night' ? nightWith(on) : DEFAULTS[mode]);
  // the cards a cell can have; one of a system that is off only where it stands already
  const available = (g: SF.HomeGrid, i: number, on: readonly SF.RallyGameSystem[] = []): SF.HomeCard[] =>
    rules.available(g, i).filter(c => !c.system || on.includes(c.system) || (!!g.boards[i] && rules.cardOf(g.boards[i]) === c.key));

  const api = { ...rules, DEFAULTS, gridFor, available };
  root.HomeCatalogue = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var HomeCatalogue: typeof HomeCatalogueLib;
