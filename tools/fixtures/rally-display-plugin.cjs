// Example package: a stage widget, a rally widget, a page and a tool for a rally (Display API 2, docs/PLUGIN-DISPLAYS.md). Written to a
// .slotforge-plugin file by tools/plugin-examples.cts.
const code = `const metric = (label, text, tone = 'normal') => ({ kind: 'metric', label, text: String(text === null || text === '' ? '–' : text), tone });
const sec = ms => (ms === null ? '–' : (ms / 1000).toFixed(2));
const clock = ms => Math.floor(ms / 60000) + ':' + String(Math.floor(ms / 1000) % 60).padStart(2, '0');
const nameOf = (rally, id) => (rally.cars.find(c => c.id === id) || {}).driver || '–';

exports.widgets = {
  // one stage: the car on it against a target time
  target: (_context, { snapshot: rally, settings, stage }) => {
    const s = rally.stages.find(x => x.stage === stage);
    if (!s) return { kind: 'text', text: 'No stage', tone: 'muted' };
    const target = s.lengthM * settings.sec_per_m * 1000,
      cars = (s.lanes || []).filter(l => l.car), // (two cars at once: a lane each)
      block = (x, lane) => {
        const ms = x.result ? x.result.ms : x.clock.ms;
        return { kind: 'column', children: [
          metric(settings.heading + ' · ' + s.name + lane, x.car ? nameOf(rally, x.car) : 'No car'),
          { kind: 'row', children: [metric('Time', sec(ms), ms > target ? 'amber' : 'green'), metric('Target', sec(target)), metric('Best', s.best ? sec(s.best.ms) : '–', 'purple')] },
          { kind: 'bar', label: 'Of the target', min: 0, max: 100, value: Math.max(0, Math.min(100, target ? (100 * (ms || 0)) / target : 0)), tone: ms > target ? 'amber' : 'green' }
        ] };
      };
    return cars.length > 1 ? { kind: 'column', children: cars.map(l => block(l, ' · lane ' + l.lane)) } : block(s, '');
  },
  // the whole rally: the first three, and what is left of the slot
  podium: (_context, { snapshot: rally }) => ({ kind: 'column', children: [
    { kind: 'row', children: [metric(rally.event.provisional ? 'Provisional' : 'Final', rally.event.stagesDone + ' of ' + rally.event.stages + ' stages'), ...(rally.slot ? [metric('Slot ' + rally.slot.n, clock(rally.slot.leftMs), 'blue')] : [])] },
    ...rally.standings.overall.slice(0, 3).map(r => metric(r.label, nameOf(rally, r.car) + '  ' + sec(r.totalMs)))
  ] })
};
exports.pages = {
  // how even the laps of the cars are, per stage
  even: (_context, { snapshot: rally, settings }) => {
    const s = rally.stages.find(x => x.stage === settings.stage);
    if (!s) return { kind: 'text', text: 'This rally has no Stage ' + settings.stage + '.', tone: 'muted' };
    const rows = s.results.filter(r => r.ms !== null).slice(0, 12).map(r => ({ kind: 'row', children: [metric('P' + (r.pos || '–'), nameOf(rally, r.car)), metric('Time', sec(r.ms)), metric('First split', sec(r.splitsMs.length ? r.splitsMs[0] : null), 'blue')] }));
    return { kind: 'column', children: [{ kind: 'text', text: 'Stage ' + s.stage + ' ' + s.name + ' · ' + s.runsDone + ' of ' + s.runs + ' runs' + (rally.preview ? ' · sample data' : ''), tone: 'muted' }, ...(rows.length ? rows : [{ kind: 'text', text: 'No results yet.' }])] };
  }
};
exports.tools = {
  // a tool runs only when it is asked, and gets only its own inputs
  duration: (context, { settings }) => {
    context.storage.set('last_duration', settings);
    return { kind: 'column', children: [metric('The rally takes about', ((settings.cars * settings.sec_per_run) / 60 / settings.stages_at_once * settings.stages).toFixed(0) + ' minutes', 'blue'), { kind: 'text', text: 'An estimate. It changes nothing in Rally Setup.', tone: 'muted' }] };
  }
};
`;
const number = (id, label, min, max, def) => ({ id, label, type: 'number', min, max, default: def });
exports.make = () => ({
  format: 'slotforge-code-plugin',
  apiVersion: 1,
  manifest: {
    id: 'example.rally-companion',
    name: 'Rally Companion',
    version: '1.0.0',
    author: 'SlotForge API example',
    license: 'MIT',
    minAppVersion: '0.1.0',
    runtime: 'node',
    description: 'A target time for a stage, the first three of the rally, a page with stage times and a duration calculator.',
    display: {
      api: 2,
      widgets: [
        {
          id: 'target',
          label: 'Target time',
          description: 'The car on this stage against a target time, or both cars',
          scope: 'stage',
          settings: [
            { id: 'heading', label: 'Heading', type: 'text', default: 'Target' },
            number('sec_per_m', 'Target (seconds per metre)', 0.1, 60, 2)
          ]
        },
        { id: 'podium', label: 'First three', description: 'The first three of the rally and the time left in the slot', scope: 'rally' }
      ],
      pages: [
        { id: 'even', label: 'Stage times', description: 'The results of a stage with the first split.', settings: [number('stage', 'Stage', 1, 20, 1)] }
      ],
      tools: [
        {
          id: 'duration',
          label: 'Duration calculator',
          description: 'How long a rally takes, about.',
          settings: [
            number('cars', 'Cars', 1, 200, 22),
            number('stages', 'Stages', 1, 20, 5),
            number('stages_at_once', 'Stages in use at the same time', 1, 20, 4),
            number('sec_per_run', 'Seconds per car, with practice', 10, 1800, 150)
          ]
        }
      ]
    }
  },
  entry: 'main.cjs',
  files: { 'main.cjs': Buffer.from(code).toString('base64') }
});
