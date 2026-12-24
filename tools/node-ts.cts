'use strict';
// node tools/node-ts.cts [--electron] <arguments>: runs node (or, with --electron, Electron) on the sources, with tools/ts-sources.cts loaded through
// NODE_OPTIONS, so every process it starts has it too (docs/typescript-plan.md). A file that became x.ts is still found as x.js: by require(), by reading
// it, and (in Electron) by the page that loads <script src="x.js">. The package.json test scripts run through this.
//   node tools/node-ts.cts --test tests/dashboard-read.test.js
//   node tools/node-ts.cts --electron tools/qa/plugin-guidance-electron.cts
const { spawn } = require('node:child_process'),
  fs = require('node:fs'),
  path = require('node:path');
// a script or test file named by its old name (x.js, x.cjs) that became TypeScript (x.ts, x.cts) is run as that file: node itself does not ask the hook
const twin = (a: string) => (/\.c?js$/.test(a) && !fs.existsSync(a) ? [a.replace(/js$/, 'ts')].find(t => fs.existsSync(t)) || a : a);
const args = process.argv.slice(2).map(twin),
  electron = args[0] === '--electron';
if (electron) args.shift();
// (forward slashes: inside NODE_OPTIONS quotes a backslash is an escape)
const slashes = (file: string) => file.split(path.sep).join('/');
const hook = slashes(path.join(__dirname, 'ts-sources.cts'));
// Electron, whatever script it runs, and a real-app check (a file in tools/qa) that starts it, always load tools/qa/offscreen.cjs in every process: the run
// stops when its profile or Documents folder is not a temporary one, its windows stay off the screen, out of the taskbar and unfocused (SF_QA_VISIBLE=1 for a
// script that needs a window to be seen), and an uncaught error ends it instead of opening an error box.
const guarded = electron || args.some(a => /(^|[\\/])tools[\\/]qa[\\/]/.test(a));
const offscreen = slashes(path.join(__dirname, 'qa', 'offscreen.cjs'));
const NODE_OPTIONS = [process.env.NODE_OPTIONS, `--require "${hook}"`, guarded && `--require "${offscreen}"`].filter(Boolean).join(' ');
const bin = electron ? require('electron') : process.execPath; // (the electron package gives the path of its program)
// A test file run by itself gets a temporary folder of its own, removed when it ends, as in run-tests.cts (the tests leave thousands of folders behind).
const own =
  !electron && args.some(a => /(^|[\\/])tests[\\/]/.test(a))
    ? fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'sf-rally-tests-'))
    : '';
// A kept check (tools/qa/checks.cts) is green only when it says itself that it came to its end: tools/qa/ends.cjs. The outermost start judges it.
const script = guarded && !process.env.SF_QA_ENDS ? args.find(a => /\.cts$/.test(a)) : undefined,
  scripts: Record<string, string> = script ? require('../package.json').scripts : {},
  kept = !!script && require('./qa/checks.cts').KEPT.some((c: { name: string }) => scripts[`test:${c.name}:electron`]?.split(/[\s/]/).includes(path.basename(script))), // prettier-ignore
  // (the profile of a real-app check, removed when it ends: tools/qa/tidy.cjs; the outermost start does it)
  tidy = guarded && !process.env.SF_QA_TIDY ? path.join(require('node:os').tmpdir(), `sf-qa-tidy-${process.pid}.txt`) : '',
  noted = kept ? fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'sf-qa-ends-')) : '';
const child = spawn(bin, args, {
  stdio: 'inherit',
  env: {
    ...process.env,
    NODE_OPTIONS,
    ...(noted ? { SF_QA_ENDS: noted } : {}),
    ...(tidy ? { SF_QA_TIDY: tidy } : {}),
    ...(own ? { TEMP: own, TMP: own, TMPDIR: own } : {})
  }
});
// (Ctrl+C also reaches the check: this start waits for it to end, so its profile goes too; a second Ctrl+C stops at once)
if (tidy) {
  process.once('SIGINT', () => {});
  process.once('SIGTERM', () => child.kill());
}
child.on('exit', (code: number | null, signal: NodeJS.Signals | null) => {
  try {
    if (own) fs.rmSync(own, { recursive: true, force: true, maxRetries: 3 });
  } catch {} // (a file that is still held: it stays)
  if (tidy) require('./qa/tidy.cjs').sweep(tidy);
  let end = signal ? 1 : (code ?? 1);
  if (noted) {
    const Ends = require('./qa/ends.cjs'),
      { faults, not }: { faults: string[]; not: string[] } = Ends.judge(noted, { launcher: !electron });
    for (const x of not) console.log('[check] not looked at: ' + x);
    if (!end && faults.length) {
      console.error('[check] FAIL, though it ended without an error: ' + faults.join('; '));
      end = 4;
    }
    if (!end) console.log(Ends.WORD);
    fs.rmSync(noted, { recursive: true, force: true, maxRetries: 3 });
  }
  process.exit(end);
});
child.on('error', (e: Error) => {
  console.error(e.message);
  process.exit(1);
});
