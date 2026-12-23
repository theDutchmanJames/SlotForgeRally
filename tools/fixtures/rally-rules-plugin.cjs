// Example package: a rule plugin for a rally (Rules API 2, docs/PLUGIN-RULES.md). Written to a .slotforge-plugin file by tools/plugin-examples.cts.
const code = `// Runs once, when somebody switches the plugin on in a rulebook. It gives formulas; the app works them out for every run.
exports.rules = context => {
  const s = context.settings;
  const stage = [
    // class handicap: a share of the measured time off
    { id: 'handicap', reason: 'Class handicap', when: { class: s.handicap_class },
      timeMs: { op: 'mul', args: [{ var: 'measuredMs' }, -s.handicap_pct / 100] } },
    // even laps: at least three laps, all within so many seconds
    { id: 'even', reason: 'Even laps',
      when: { op: 'and', args: [
        { op: 'ge', args: [{ var: 'laps' }, 3] },
        { op: 'le', args: [{ op: 'sub', args: [{ var: 'worstLapMs' }, { var: 'bestLapMs' }] }, s.even_sec * 1000] } ] },
      timeMs: -s.even_bonus_sec * 1000 },
    // too many penalty seconds on one stage
    { id: 'limit', reason: 'Too many penalty seconds',
      when: { op: 'gt', args: [{ var: 'penaltyMs' }, s.max_penalty_sec * 1000] }, status: 'maxTime' }
  ];
  const points = [
    { id: 'clean', reason: 'No penalties all rally',
      when: { op: 'and', args: [
        { op: 'eq', args: [{ var: 'penaltyMs' }, 0] },
        { op: 'eq', args: [{ var: 'stagesRun' }, { var: 'stages' }] } ] },
      points: s.clean_points }
  ];
  return { stage, points };
};
`;
const number = (id, label, min, max, def) => ({ id, label, type: 'number', min, max, default: def });
exports.make = () => ({
  format: 'slotforge-code-plugin',
  apiVersion: 1,
  manifest: {
    id: 'example.club-rally-rules',
    name: 'Club rally rules',
    version: '1.0.0',
    author: 'SlotForge API example',
    license: 'MIT',
    minAppVersion: '0.1.0',
    runtime: 'node',
    description: 'A class handicap, a bonus for even laps, a limit on penalty seconds, and points for a rally without penalties.',
    rules: { api: 2, label: 'Club rally rules', description: 'Class handicap, even laps, penalty limit, clean rally points.' },
    settings: [
      { id: 'handicap_class', label: 'Class with a handicap', type: 'text', default: 'Classic' },
      number('handicap_pct', 'Handicap (% of the measured time)', 0, 50, 2),
      number('even_sec', 'Even laps: within (seconds)', 0, 60, 0.3),
      number('even_bonus_sec', 'Even laps: bonus (seconds)', 0, 60, 1),
      number('max_penalty_sec', 'Max time above this many penalty seconds', 0, 3600, 20),
      number('clean_points', 'Points for a rally without penalties', 0, 100, 1)
    ]
  },
  entry: 'main.cjs',
  files: { 'main.cjs': Buffer.from(code).toString('base64') }
});
