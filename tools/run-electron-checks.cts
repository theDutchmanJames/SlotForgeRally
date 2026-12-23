'use strict';
// npm run test:electron [-- <word> ...]: the real-app checks that Rally keeps (tools/qa/checks.cts), one after the other. Each check has a port, a folder
// for temporary files, a Documents folder and a library folder of its own, removed when it ends, and a log in .tmp-test/electron-checks. A word runs the
// checks with that word in their name. What failed is run once more at the end, as in tools/run-tests.cts: on a busy computer an app can take longer to open than
// a check waits. One that passes only then is "unstable" and stands apart in the summary, with the log of the first time (<name>.first.log). The exit code is 1
// when a check failed twice.
const { spawn, spawnSync } = require('node:child_process'),
  fs = require('node:fs'),
  net = require('node:net'),
  os = require('node:os'),
  path = require('node:path');
const { KEPT }: { KEPT: { name: string; minutes?: number }[] } = require('./qa/checks.cts');
const root = path.join(__dirname, '..'),
  scripts: Record<string, string> = require('../package.json').scripts,
  logs = path.join(root, '.tmp-test', 'electron-checks');

const freePort = () =>
  new Promise<number>((done, fail) => {
    const s = net.createServer();
    s.on('error', fail);
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address() as import('node:net').AddressInfo;
      s.close(() => done(port));
    });
  });
// the line that says what went wrong: the first error, else the last line
function reason(text: string): string {
  const lines = text.split(/\r?\n/).filter(l => l.trim() && !/arguments are deprecated|ERROR:|Error occurred in handler/.test(l));
  return (lines.find(l => /^\s*(\w*Error\b|FAIL|not ok)/.test(l)) || lines[lines.length - 1] || 'no output').trim().slice(0, 200);
}
async function one(name: string, minutes: number) {
  const own = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-check-')),
    dir = (sub: string) => {
      const d = path.join(own, sub);
      fs.mkdirSync(d);
      return d;
    },
    log = path.join(logs, name.replace(/:/g, '-') + '.log'),
    fd = fs.openSync(log, 'w'),
    tmp = dir('tmp'),
    t0 = Date.now();
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    TEMP: tmp,
    TMP: tmp,
    TMPDIR: tmp,
    SF_QA_DOCUMENTS: dir('Documents'),
    SF_QA_LOCALAPPDATA: dir('Local'),
    QA_PORT: String(await freePort())
  };
  delete env.ELECTRON_RUN_AS_NODE;
  const args = scripts[`test:${name}:electron`]!.split(' ').slice(1); // (all of them are "node tools/node-ts.cts …": tests/electronchecks.test.ts)
  let late = false;
  const code = await new Promise<number>(done => {
    const child = spawn(process.execPath, args, { cwd: root, env, stdio: ['ignore', fd, fd], windowsHide: true });
    const timer = setTimeout(() => {
      late = true;
      // only this check and what it started
      if (process.platform === 'win32')
        spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore', windowsHide: true });
      else child.kill('SIGKILL');
    }, minutes * 60000);
    child.on('error', () => done(1));
    child.on('exit', (c: number | null) => {
      clearTimeout(timer);
      done(c ?? 1);
    });
  });
  fs.closeSync(fd);
  try {
    fs.rmSync(own, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
  } catch {} // (a file that is still held: it stays in the temporary folder)
  const ok = code === 0 && !late;
  return {
    name,
    ok,
    secs: Math.round((Date.now() - t0) / 1000),
    why: ok ? '' : late ? `not ready after ${minutes} minutes` : reason(fs.readFileSync(log, 'utf8'))
  };
}
async function run(words: string[]) {
  const list = KEPT.filter(c => !words.length || words.some(w => c.name.includes(w)));
  if (!list.length) throw Error('No check with that name. There are: ' + KEPT.map(c => c.name).join(', '));
  fs.mkdirSync(logs, { recursive: true });
  const file = (name: string, first = false) => path.join(logs, name.replace(/:/g, '-') + (first ? '.first.log' : '.log'));
  type Result = Awaited<ReturnType<typeof one>>;
  const line = (r: Result, n: string) => console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${n} ${r.name} (${r.secs} s)${r.ok ? '' : ': ' + r.why}`);
  let secs = 0;
  const again: { c: (typeof list)[number]; why: string }[] = [],
    unstable: { name: string; why: string }[] = [],
    failed: string[] = [];
  for (const [i, c] of list.entries()) {
    const r = await one(c.name, c.minutes || 5);
    secs += r.secs;
    line(r, `${String(i + 1).padStart(2)}/${list.length}`);
    fs.rmSync(file(c.name, true), { force: true });
    if (!r.ok) again.push({ c, why: r.why });
  }
  for (const { c, why } of again) {
    fs.renameSync(file(c.name), file(c.name, true));
    const r = await one(c.name, c.minutes || 5);
    secs += r.secs;
    line(r, 'again');
    if (r.ok) unstable.push({ name: c.name, why });
    else failed.push(c.name);
  }
  console.log(
    `\n${list.length - again.length} passed, ${unstable.length} unstable (failed, then passed), ${failed.length} failed · ${secs} s`
  );
  for (const u of unstable) console.log(`  unstable ${u.name}: ${u.why}`);
  for (const name of failed) console.log(`  failed ${name}: ${path.relative(root, file(name))}`);
  return failed.length ? 1 : 0;
}
module.exports = { reason, run };
if (require.main === module)
  run(process.argv.slice(2)).then(
    code => (process.exitCode = code),
    e => {
      console.error(e.message);
      process.exitCode = 2;
    }
  );
