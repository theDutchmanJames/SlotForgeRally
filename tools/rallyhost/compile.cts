'use strict';
// npm run rally:compile (node tools/node-ts.cts tools/rallyhost/compile.cts [mega|uno|nano|esp32 ...]): builds the SlotForge Rally sketch with arduino-cli, as
// the Arduino IDE does, from the zips as the app hands them out (renderer/rallysketch.js: run npm run rally:pack first after a change), with every warning
// on. A warning from the sketch's own files fails it (the Arduino core's own warnings do not). Prints the flash and RAM of every board; more than 75 % of an
// Uno's or Nano's RAM in globals fails it (the stack needs the rest).
// arduino-cli is looked for in PATH and in the Arduino IDE 2 folder; without it (or without the board's core installed) it prints SKIPPED and exits 0.
// It never installs or uploads anything.
const { spawnSync } = require('node:child_process'),
  fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');
const Sketch = require('../../renderer/rallysketch.js');
const FQBN: Record<string, string> = {
  mega: 'arduino:avr:mega',
  uno: 'arduino:avr:uno',
  nano: 'arduino:avr:nano',
  esp32: 'esp32:esp32:esp32'
};
const RAM_LIMIT = 75;
const exe = process.platform === 'win32' ? '.exe' : '';
const candidates = [
  'arduino-cli',
  process.env.LOCALAPPDATA &&
    path.join(process.env.LOCALAPPDATA, 'Programs', 'Arduino IDE', 'resources', 'app', 'lib', 'backend', 'resources', 'arduino-cli' + exe),
  process.platform === 'darwin' && '/Applications/Arduino IDE.app/Contents/Resources/app/lib/backend/resources/arduino-cli',
  path.join(os.homedir(), '.local', 'bin', 'arduino-cli')
].filter(Boolean) as string[];
const cli = candidates.find(c => {
  const r = spawnSync(c, ['version'], { encoding: 'utf8' });
  return !r.error && r.status === 0;
});
if (!cli) {
  console.log('SKIPPED: arduino-cli not found (PATH or the Arduino IDE 2 folder): the SlotForge Rally sketch is not compiled.');
  process.exit(0);
}
const cores = String(spawnSync(cli, ['core', 'list'], { encoding: 'utf8' }).stdout || '');
const asked = process.argv.slice(2).filter(b => FQBN[b]),
  boards = asked.length ? asked : Object.keys(FQBN);
let failed = false;
for (const board of boards) {
  const fqbn = FQBN[board],
    core = fqbn.split(':').slice(0, 2).join(':');
  if (!cores.split('\n').some(l => l.startsWith(core + ' '))) {
    console.log(`SKIPPED ${board}: the core ${core} is not installed`);
    continue;
  }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sfrally-cli-')),
    files: { name: string; text: string }[] = Sketch.filesFor(board),
    folder = files[0].name.split('/')[0];
  fs.mkdirSync(path.join(tmp, folder));
  for (const f of files) fs.writeFileSync(path.join(tmp, f.name), f.text);
  const r = spawnSync(
    cli,
    ['compile', '--fqbn', fqbn, '--warnings', 'all', '--build-path', path.join(tmp, 'build'), path.join(tmp, folder)],
    { encoding: 'utf8', maxBuffer: 1 << 26 }
  );
  const text = String(r.stdout || '') + String(r.stderr || '');
  // warnings and errors that point into the sketch's own folder
  const own = text.split('\n').filter((l: string) => /(warning|error):/.test(l) && l.includes(folder));
  const ram = /Global variables use \d+ bytes \((\d+)%\)/.exec(text),
    bytes = /Global variables use (\d+) bytes.*Maximum is (\d+)/.exec(text);
  const full = !!bytes && (board === 'uno' || board === 'nano') && (100 * Number(bytes[1])) / Number(bytes[2]) > RAM_LIMIT;
  const ok = r.status === 0 && !own.length && !!ram && !full;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${board} (${fqbn}), sketch ${Sketch.version}`);
  text
    .split('\n')
    .filter((l: string) => /^(Sketch uses|Global variables use)/.test(l))
    .forEach((l: string) => console.log('     ' + l.trim()));
  if (full) console.log(`     more than ${RAM_LIMIT} % of the RAM in globals`);
  if (!ok) {
    failed = true;
    if (!full) console.log(own.length ? own.join('\n') : text);
  }
  try {
    fs.rmSync(tmp, { recursive: true, force: true });
  } catch (e) {
    /* the temp folder stays */
  }
}
process.exit(failed ? 1 : 0);
