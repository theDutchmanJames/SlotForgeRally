'use strict';
// The real-app checks of this folder. KEPT: what `npm run test:electron` runs, each with a line test:<name>:electron in package.json.
// The files that are not run there stand below with the reason; tests/electronchecks.test.ts keeps the lists complete.
// minutes: how long a check may take before it counts as stuck (5 when not named; a busy computer needs several times what a free one does).
const KEPT: { name: string; minutes?: number }[] = [
  // the app as a whole: start, close, storage
  { name: 'startup' },
  { name: 'shutdown' },
  { name: 'sqlite-copy' },
  { name: 'rally-storage' },
  { name: 'media-reads' },
  { name: 'media-reads-sqlite' },
  { name: 'shots' },
  // a rally from the setup to the results
  { name: 'rally-smoke', minutes: 15 },
  { name: 'setup-guide', minutes: 15 },
  { name: 'home', minutes: 15 },
  { name: 'rally-setup', minutes: 15 },
  { name: 'game-rules', minutes: 15 },
  { name: 'hall', minutes: 15 },
  { name: 'service', minutes: 15 },
  { name: 'hall-rules', minutes: 15 },
  { name: 'results', minutes: 15 },
  { name: 'practice', minutes: 15 },
  { name: 'library', minutes: 30 },
  { name: 'database-actions' },
  { name: 'wrong-night', minutes: 15 },
  { name: 'rally-night', minutes: 30 },
  // the whole app: what is refused during a rally, every page opened and left, plugins
  { name: 'rally-guard', minutes: 15 },
  { name: 'leave-pages', minutes: 15 },
  { name: 'plugins:display', minutes: 15 },
  { name: 'plugins:rules', minutes: 15 },
  { name: 'plugins:guidance' },
  // live screens, widgets and their editors
  { name: 'live-screens', minutes: 15 },
  { name: 'live-home' },
  { name: 'rally-widgets', minutes: 10 },
  { name: 'rally-4k' },
  { name: 'rally-editor' },
  { name: 'old-widgets' },
  { name: 'widget-options', minutes: 10 },
  { name: 'layout-gestures', minutes: 10 },
  { name: 'widget-audit' },
  { name: 'widget-preview-charts' },
  { name: 'charts' },
  { name: 'chart-styles' },
  { name: 'lap-highlights' },
  { name: 'lane-style' },
  { name: 'share-picture', minutes: 15 },
  // sound, settings, help
  { name: 'audio' },
  { name: 'microphone' },
  { name: 'settings-hub', minutes: 10 },
  { name: 'help', minutes: 15 },
  // timing hardware (made-up devices, no port is opened)
  { name: 'timing-desk', minutes: 10 },
  { name: 'rally-board', minutes: 10 },
  { name: 'interfaces' },
  { name: 'ds-timing' },
  { name: 'hardware-update' }
];

/** checks of the lap race only: they go with it (WP10) and are not repaired */
const LAP_RACE: Record<string, string> = {
  'fuel-colours-electron.cts':
    'the colours of the fuel widget of a lap race; it fails, because the sample state it starts from is a rally now',
  'tyre-repairs-electron.cts': 'the tyre wear widgets of a lap race',
  'tyre-repairs-fixtures.js': 'the scenes of tyre-repairs',
  'tyre-styles-electron.cts': 'the styles of the tyre widgets of a lap race',
  'car-statistics-benchmark.cts': 'the statistics of cars over saved lap races'
};

// (Taken out: layout-editor-performance. It measured one saved layout of somebody's own profile, in the file format of before SQLite, without a limit to pass.
// What it proved about dragging, resizing and undo is layout-gestures now.)
/** checks that are kept, but not run by test:electron */
const APART: Record<string, string> = {
  'same-pictures-electron.cts': 'compares two folders of pictures, before and after a change; it needs both',
  'desktop-package.cts': 'runs inside a finished package (the build workflows start it)',
  'run-startup-portable.cts': 'packs a portable app first',
  'plugins-asar.cts': 'plugins: looked at with the plugins themselves',
  'widget-memory-electron.cts': 'a measurement of five minutes without a limit to pass',
  'media-read-benchmark.cts': 'a measurement of the storage',
  'sqlite-copy-scale.cts': 'a measurement of the storage with a very large database',
  'sqlite-volume.cts': 'a measurement of the storage with a very large database',
  'sqlite-volume-app.cts': 'a measurement of the storage with a very large database',
  'sqlite-write-scale.cts': 'a measurement of the storage with a very large database',
  'widget-engine-suite.cts': 'runs the unit tests with a log for each',
};

/** what the checks load */
const PARTS = ['checks.cts', 'offscreen.cjs', 'ends.cjs', 'pictures.cjs', 'file-diagnostics.cts', 'qa-completion.cts', 'qualified-ui.cts', 'widget-options-probe.js', 'widget-options-visual.js', 'layout-gestures-checks.js']; // prettier-ignore

module.exports = { KEPT, LAP_RACE, APART, PARTS };
