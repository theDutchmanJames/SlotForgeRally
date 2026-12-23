'use strict';
// npm run test:electron runs every real-app check that Rally keeps (tools/qa/checks.cts, tools/run-electron-checks.cts): none is forgotten, each has a line in
// package.json, and none can meet the port of another. Also: every test file is in the list of the suite.
const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path');
const root = path.join(__dirname, '..');
const { KEPT, LAP_RACE, APART, PARTS } = require('../tools/qa/checks.cts'),
  { reason, verdict } = require('../tools/run-electron-checks.cts'),
  Ends = require('../tools/qa/ends.cjs'),
  Pictures = require('../tools/qa/pictures.cjs');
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

/** the paths outside the worktree that the text of a file in this folder names */
function outside(text: string, dir: string) {
  const found: string[] = [];
  for (const m of text.matchAll(/(\b(?:repo|root|appRoot), *)?(['"`])((?:\.\.?[\\/])*\.\.[\\/][^'"`\n]*)\2/g)) {
    const at = path.relative(root, path.resolve(m[1] ? root : dir, m[3]!));
    if (at.split(path.sep)[0] === '..' || path.isAbsolute(at)) found.push(m[3]!);
  }
  // a step up from a folder that is not known here
  if (/, *(['"`])\.\.\1/.test(text) && !found.includes('..')) found.push('..');
  // a fixed folder of one computer, and the home folder; a program to start is no folder to write in
  for (const m of text.matchAll(/['"`]([A-Za-z]:[\\/][^'"`\n]*|\/(?:home|Users|tmp)\/[^'"`\n]*)['"`]/g))
    if (!/\.exe$/.test(m[1]!)) found.push(m[1]!);
  if (/\bhomedir\(/.test(text)) found.push('homedir()');
  return found;
}
test('no check names a path outside its worktree; its pictures have a folder of its own', () => {
  assert.deepEqual(outside(`path.resolve(__dirname,'../../../outputs/x')`, qa), ['../../../outputs/x']);
  assert.deepEqual(outside(`path.resolve(repo, '../outputs/x')`, qa), ['../outputs/x']);
  assert.deepEqual(outside(`path.join(repo, '..', 'outputs')`, qa), ['..']);
  assert.deepEqual(outside(`x = 'C:/Users/me/Pictures'`, qa), ['C:/Users/me/Pictures']);
  assert.deepEqual(outside(`require('../../main'); path.resolve(__dirname, '../..')`, qa), []);
  const files = (fs.readdirSync(qa, { recursive: true }) as string[]).filter(f => /\.(cts|cjs|js)$/.test(f) && f !== 'pictures.cjs');
  assert.ok(files.length > 60);
  assert.deepEqual(
    // (load-rally asks for the home folder to refuse to write there)
    files
      .flatMap(f => outside(fs.readFileSync(path.join(qa, f), 'utf8'), path.dirname(path.join(qa, f))).map(p => `${f}: ${p}`))
      .filter(x => !/load-rally\.cts: homedir/.test(x)),
    [],
    'use folder() of tools/qa/pictures.cjs'
  );
});

test('the folder of a check: in its own worktree, or in the one that SF_QA_OUT names', (t: import('node:test').TestContext) => {
  const was = process.env.SF_QA_OUT,
    dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'sf-pictures-'));
  t.after(() => {
    if (was === undefined) delete process.env.SF_QA_OUT;
    else process.env.SF_QA_OUT = was;
    fs.rmSync(dir, { recursive: true, force: true });
  });
  delete process.env.SF_QA_OUT;
  assert.equal(path.relative(root, Pictures.folder('plugins:rules')), path.join('.tmp-test', 'electron-checks', 'plugins-rules-shots'));
  process.env.SF_QA_OUT = dir;
  assert.equal(Pictures.folder('startup', 'normal'), path.join(dir, 'startup-shots', 'normal'));
  assert.ok(fs.existsSync(path.join(dir, 'startup-shots', 'normal')));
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

test('a check is green only with exit code 0, in time, and with its own word that it came to its end', () => {
  const said = `HALL PASS\n${Ends.WORD}\n`;
  assert.deepEqual(verdict(0, false, said), { ok: true, why: '', not: [] });
  assert.deepEqual(verdict(0, false, said.replace(/\n/g, '\r\n')).ok, true);
  assert.match(verdict(0, false, 'HALL PASS\n').why, /ended with 0, but did not say/);
  assert.match(verdict(0, false, 'it says ' + Ends.WORD).why, /did not say/, 'a line of its own');
  assert.equal(verdict(0, 5, said).why, 'not ready after 5 minutes');
  assert.equal(verdict(1, false, 'Error: no\n' + said).why, 'Error: no');
  // what it could not look at stands in the summary
  assert.deepEqual(verdict(0, false, '[check] not looked at: the PDF\n' + said), { ok: true, why: '', not: ['the PDF'] });
});

test('the notes of a check: each app has to say its end, the launcher too, and an error window is a fault', (t: import('node:test').TestContext) => {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'sf-ends-')),
    put = (name: string, text = '') => fs.writeFileSync(path.join(dir, name), text),
    faults = (launcher = false) => Ends.judge(dir, { launcher }).faults;
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  assert.deepEqual(faults(), ['no app was started']);
  put('app.1-1');
  put('app.2-1');
  put('app-end.1-1');
  assert.deepEqual(faults(), ['1 of 2 apps ended before the check was at its end']);
  put('app-end.2-1');
  assert.deepEqual(faults(), []);
  assert.deepEqual(faults(true), ['the launcher did not come to its end']);
  put('launcher-end.3-1');
  assert.deepEqual(faults(true), []);
  // also after the end: an app that cannot close well
  put('window.2-1', 'SlotForge Rally could not finish closing: disk\n');
  assert.deepEqual(faults(true), ['an error window: SlotForge Rally could not finish closing: disk']);
});

test('node-ts judges a kept check, whoever starts it: exit code 0 and nothing done is red', () => {
  const run = (code: string, more: NodeJS.ProcessEnv = {}) => {
    const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'sf-kept-')),
      // a script with the name of a kept check, that does what the test says (without Electron)
      file = path.join(dir, 'tools', 'qa', 'home-electron.cts');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, code);
    const env = { ...process.env, ...more };
    if (!more.SF_QA_ENDS) delete env.SF_QA_ENDS;
    const r = require('node:child_process').spawnSync(process.execPath, [path.join(root, 'tools', 'node-ts.cts'), file], { cwd: root, encoding: 'utf8', env }); // prettier-ignore
    fs.rmSync(dir, { recursive: true, force: true });
    return [r.status, verdict(r.status, false, r.stdout + r.stderr).ok, r.stderr];
  };
  const ends = JSON.stringify(path.join(qa, 'ends.cjs'));
  const nothing = run(`console.log('HOME PASS');`);
  assert.deepEqual(nothing.slice(0, 2), [4, false]);
  assert.match(nothing[2], /no app was started; the launcher did not come to its end/);
  const whole = `const fs=require('node:fs'),path=require('node:path'),E=require(${ends});E.started();fs.writeFileSync(path.join(process.env.SF_QA_ENDS,'app-end.'+fs.readdirSync(process.env.SF_QA_ENDS)[0].slice(4)),'');E.ended();`;
  assert.deepEqual(run(whole).slice(0, 2), [0, true]);
  assert.deepEqual(run(whole + `E.errorWindow('It could not open');`).slice(0, 2), [4, false]);
  assert.deepEqual(run(whole + 'process.exit(3);').slice(0, 2), [3, false], 'the exit code of the check stays');
});

test('every kept check says that it came to its end, before each place where it ends well', () => {
  for (const { name } of KEPT) {
    const file = line(name)!.match(/tools\/qa\/([\w-]+\.cts)/)![1]!,
      lines: string[] = fs.readFileSync(path.join(qa, file), 'utf8').split(/\r?\n/);
    assert.ok(lines.some(l => l.includes('.complete()')), `${file} never says its end`); // prettier-ignore
    lines.forEach((l, i) => {
      if (/app\.exit\(0\)|the app closes by itself/.test(l))
        assert.match(lines.slice(Math.max(0, i - 2), i + 1).join('\n'), /\.complete\(\)/, `${file}:${i + 1}`);
    });
  }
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
