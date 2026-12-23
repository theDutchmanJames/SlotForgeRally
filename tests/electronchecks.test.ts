'use strict';
// npm run test:electron runs every real-app check that Rally keeps (tools/qa/checks.cts, tools/run-electron-checks.cts): none is forgotten, each has a line in
// package.json, and none can meet the port of another. Also: every test file is in the list of the suite.
const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path');
const root = path.join(__dirname, '..');
const { KEPT, LAP_RACE, APART, PARTS } = require('../tools/qa/checks.cts'),
  { reason } = require('../tools/run-electron-checks.cts');
const scripts: Record<string, string> = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).scripts,
  qa = path.join(root, 'tools', 'qa'),
  line = (name: string) => scripts[`test:${name}:electron`];

test('every kept check has its own line in package.json, started by node-ts', () => {
  for (const { name } of KEPT)
    assert.match(line(name) || '', /^node tools\/node-ts\.cts (--electron )?tools\/qa\/[\w-]+\.cts( \w+)?$/, name);
  // (without --electron the check runs in Node, so it has to start Electron itself)
  for (const { name } of KEPT)
    if (!line(name)!.includes('--electron')) {
      const file = line(name)!.match(/tools\/qa\/([\w-]+\.cts)/)![1]!;
      assert.match(fs.readFileSync(path.join(qa, file), 'utf8'), /spawn|qualified-ui/, `${name} needs --electron`);
    }
  assert.equal(new Set(KEPT.map((c: { name: string }) => line(c.name))).size, KEPT.length, 'none is run twice');
  assert.equal(scripts['test:electron'], 'node tools/run-electron-checks.cts');
});

test('every file of tools/qa is run, or stands in a list with the reason', () => {
  const run = new Set<string>();
  for (const { name } of KEPT) {
    const file = line(name)!.match(/tools\/qa\/([\w-]+\.cts)/)![1]!;
    run.add(file);
    // (a launcher names the check that it starts)
    for (const m of fs.readFileSync(path.join(qa, file), 'utf8').matchAll(/['"/]([\w-]+-electron\.cts)['"]/g))
      if (/^run-/.test(file)) run.add(m[1]!);
  }
  const listed = [...run, ...Object.keys(LAP_RACE), ...Object.keys(APART), ...PARTS, 'run-comparison-rows.cts'],
    files = fs.readdirSync(qa).filter((f: string) => /\.(cts|cjs|js)$/.test(f));
  assert.deepEqual(
    files.filter((f: string) => !listed.includes(f)),
    [],
    'not in a list of tools/qa/checks.cts'
  );
  assert.deepEqual(
    listed.filter(f => !files.includes(f)),
    [],
    'no such file'
  );
  assert.deepEqual(
    [...run].filter(f => f in LAP_RACE || f in APART),
    [],
    'kept and left out'
  );
  for (const why of [...Object.values(LAP_RACE), ...Object.values(APART)]) assert.ok((why as string).length > 10);
});

test('a kept check that serves pages takes its port from QA_PORT', () => {
  for (const { name } of KEPT) {
    const file = line(name)!.match(/tools\/qa\/([\w-]+\.cts)/)![1]!,
      text: string = fs.readFileSync(path.join(qa, file), 'utf8');
    for (const l of text.split('\n'))
      if (/\b(PORT = |netPort: ?)\d|\b187\d\d\b/.test(l)) assert.match(l, /process\.env\.QA_PORT/, `${file}: ${l.trim().slice(0, 100)}`);
  }
});

test('the summary names the error, not the noise around it', () => {
  assert.equal(
    reason("(electron) 'console-message' arguments are deprecated\n\nError: Missing setting\n    at x\n"),
    'Error: Missing setting'
  );
  assert.equal(reason('AssertionError [ERR_ASSERTION]: no picture\n  code: 1\n}\n'), 'AssertionError [ERR_ASSERTION]: no picture');
  assert.equal(reason('started\nstopped\n'), 'stopped');
  assert.equal(reason(''), 'no output');
});

test('every test file is in the list of the suite', () => {
  const suite: string = fs.readFileSync(path.join(root, 'tests', 'suite.cts'), 'utf8'),
    // (the sector times of the lap race: it fails since the sector sensors went, and goes with them in WP10)
    out = ['sectortimes'];
  const missing = fs
    .readdirSync(path.join(root, 'tests'))
    .filter((f: string) => /\.test\.(ts|js|cts)$/.test(f))
    .map((f: string) => f.replace(/\.test\.\w+$/, ''))
    .filter((n: string) => !suite.includes(`'${n}.test.`) && !out.includes(n));
  assert.deepEqual(missing, []);
});
export type {};
