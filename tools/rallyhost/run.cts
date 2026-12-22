'use strict';
// npm run test:rally:firmware (node tools/node-ts.cts tools/rallyhost/run.cts): the host test of the SlotForge Rally sketch (firmware/SlotForgeRally).
// Builds tools/rallyhost/test.cpp, which runs the sketch's logic (rally_core.h) against a fake board and the shared scenarios (tests/rally-scenarios), once
// as a Mega, once as an Uno / Nano and once as an ESP32. It checks the logic and the protocol, not the board files (board_*.h).
// With a desktop g++ or clang++ the test runs as a program. Without one, the RISC-V compiler that the Arduino IDE's ESP32 board package brings builds it for
// the small machine in rv32.cts. Without that either it prints SKIPPED and exits 0. Nothing is ever installed.
// (The real sketch is built for the boards by npm run rally:compile, with arduino-cli.)
const { spawnSync } = require('node:child_process'),
  fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');
const { load } = require('./scenarios.cts'),
  rv32 = require('./rv32.cts');
const root = path.join(__dirname, '..', '..'),
  sketch = path.join(root, 'firmware', 'SlotForgeRally');
const BOARDS: { name: string; key: string; flags: string[]; pins: Record<string, string> }[] = [
  { name: 'Mega', key: 'mega', flags: [], pins: { BEAM: 'A8', BEAM2: 'A9', POWER: 'D40', FREE: 'D9' } },
  { name: 'Uno / Nano', key: 'uno', flags: ['-DRALLY_BOARD_UNO'], pins: { BEAM: 'D2', BEAM2: 'D3', POWER: 'Q6', FREE: 'D9' } },
  { name: 'ESP32', key: 'esp32', flags: ['-DRALLY_BOARD_ESP32'], pins: { BEAM: 'IO32', BEAM2: 'IO33', POWER: 'IO23', FREE: 'IO13' } }
];
const works = (c: string) => {
  const r = spawnSync(c, ['--version']);
  return !r.error && r.status === 0;
};
// the RISC-V compiler of the Arduino IDE's esp32 package
function riscv(): string | null {
  const home = os.homedir(),
    base = [
      process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Arduino15'),
      path.join(home, 'Library', 'Arduino15'),
      path.join(home, '.arduino15')
    ].filter(Boolean) as string[];
  for (const b of base) {
    const dir = path.join(b, 'packages', 'esp32', 'tools', 'esp-rv32');
    if (!fs.existsSync(dir)) continue;
    for (const v of fs.readdirSync(dir).sort().reverse()) {
      const c = path.join(dir, v, 'bin', 'riscv32-esp-elf-g++' + (process.platform === 'win32' ? '.exe' : ''));
      if (fs.existsSync(c) && works(c)) return c;
    }
  }
  return null;
}
const text = (s: string) => JSON.stringify(s); // (printable ASCII: a C string too)
function inc(b: (typeof BOARDS)[number]) {
  const list: { file: string; title: string; steps: string[] }[] = load(b.key);
  return [
    ...Object.entries(b.pins).map(([k, v]) => `#define T_${k} ${text(v)}`),
    ...list.map((s, i) => `static const char* const SC${i}[] = {${s.steps.map(text).join(', ')}, 0};`),
    `static const Scene SCENES[] = {${list.map((s, i) => `{${text(s.file + ': ' + s.title)}, SC${i}}`).join(', ')}, {0, 0}};`,
    ''
  ].join('\n');
}

const native = ['g++', 'clang++'].find(works),
  cross = native ? null : riscv();
if (!native && !cross) {
  console.log(
    'SKIPPED: no g++ or clang++ on this machine (the SlotForge Rally host test is not run). Install g++ (build-essential) or clang to run it.'
  );
  process.exit(0);
}
if (!native)
  console.log("no g++ or clang++ here: the test is built with the Arduino IDE's RISC-V compiler and run by tools/rallyhost/rv32.cts");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sfrally-host-'));
let failed = false;
for (const b of BOARDS) {
  const own = path.join(dir, b.key);
  fs.mkdirSync(own);
  fs.writeFileSync(path.join(own, 'scenarios.inc'), inc(b));
  const exe = path.join(own, 'rallytest' + (native ? (process.platform === 'win32' ? '.exe' : '') : '.elf'));
  const args = [
    '-std=c++11',
    '-O1',
    '-Wall',
    '-Wextra',
    '-Wno-class-memaccess',
    ...b.flags,
    '-I',
    sketch,
    '-I',
    own,
    path.join(__dirname, 'test.cpp'),
    '-o',
    exe
  ];
  if (native && /clang/.test(native)) args.splice(args.indexOf('-Wno-class-memaccess'), 1);
  if (!native)
    args.push(
      '-march=rv32i_zicsr_zifencei',
      '-mabi=ilp32',
      '-nostartfiles',
      '-nostdlib',
      '-fno-exceptions',
      '-fno-rtti',
      '-Wl,-Ttext=0x1000',
      '-lc',
      '-lgcc'
    );
  const build = spawnSync(native || cross, args, { encoding: 'utf8' });
  if (build.status !== 0) {
    console.error(`the SlotForge Rally host test (${b.name}) did not compile:\n` + (build.stderr || String(build.error)));
    failed = true;
    continue;
  }
  if (build.stderr) console.log(build.stderr);
  console.log(`== ${b.name}`);
  if (native) {
    if (spawnSync(exe, [], { stdio: 'inherit' }).status !== 0) failed = true;
  } else if (rv32.run(fs.readFileSync(exe), (s: string) => process.stdout.write(s)) !== 0) failed = true;
}
try {
  fs.rmSync(dir, { recursive: true, force: true });
} catch (e) {
  /* the temp folder stays */
}
process.exit(failed ? 1 : 0);
