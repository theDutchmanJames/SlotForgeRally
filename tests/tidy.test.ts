'use strict';
// The tests and the real-app checks leave no folder behind, also when they fail (tests/tidy.cts, tools/qa/tidy.cjs).
const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path'),
  { spawnSync } = require('node:child_process');
const root = path.join(__dirname, '..'),
  place = path.join(root, '.tmp-test'),
  Tidy = require('../tools/qa/tidy.cjs');

test('what may go: the own folder of a check, never the pictures, the logs or what lies outside', () => {
  const at = (...p: string[]) => path.join(place, ...p);
  assert.equal(Tidy.own(at('home-Ab12')), at('home-Ab12'));
  assert.equal(Tidy.own(at('home-Ab12', 'app', 'deep')), at('home-Ab12'));
  assert.equal(Tidy.own(at('electron-checks', 'startup-shots', 'profile-x1')), at('electron-checks', 'startup-shots', 'profile-x1'));
  for (const no of [
    place,
    root,
    at('electron-checks'),
    at('electron-checks', 'home-shots'),
    at('rally-night', 'data'),
    at('rally-night-failed'),
    at('..', 'main'),
    os.tmpdir(),
    path.join(os.tmpdir(), 'other')
  ])
    // prettier-ignore
    assert.equal(Tidy.own(no), null, no);
});
test('pictures in a folder of their own (SF_QA_OUT) stay: only the profile among them goes', () => {
  const at = (...p: string[]) => path.join(place, ...p),
    env = { SF_QA_OUT: at('after') };
  assert.equal(Tidy.own(at('after', 'startup-shots', 'normal', 'profile-ab'), env), at('after', 'startup-shots', 'normal', 'profile-ab'));
  assert.equal(Tidy.own(at('after', 'startup-shots'), env), null);
  assert.equal(Tidy.own(at('home-Ab12', 'app'), env), at('home-Ab12'));
  assert.equal(Tidy.own(at('startup-shots'), { SF_QA_OUT: place }), null);
  assert.equal(Tidy.own(at('startup-artwork', 'profile-1')), at('startup-artwork', 'profile-1'));
  assert.equal(Tidy.own(at('startup-artwork')), null);
  assert.equal(
    Tidy.own(at('electron-checks', 'sqlite-copy-shots', 'runtime-x1')),
    at('electron-checks', 'sqlite-copy-shots', 'runtime-x1')
  );
});
test('a list is swept once, and a line that should not be there removes nothing', () => {
  const list = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sf-tidy-')), 'list.txt'),
    keep = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-keep-'));
  fs.mkdirSync(place, { recursive: true });
  const gone = fs.mkdtempSync(path.join(place, 'tidy-'));
  fs.writeFileSync(path.join(gone, 'x'), 'x');
  Tidy.note(gone, { SF_QA_TIDY: list });
  Tidy.note(keep, { SF_QA_TIDY: list });
  fs.appendFileSync(list, keep + '\n');
  Tidy.sweep(list);
  assert.ok(!fs.existsSync(gone) && fs.existsSync(keep) && !fs.existsSync(list));
  Tidy.sweep(list); // (no list: nothing was written down)
});
test('a test that fails leaves no folder', () => {
  fs.mkdirSync(place, { recursive: true });
  const code = `const d=require(${JSON.stringify(path.join(__dirname, 'tidy.cts'))})(require('node:fs').mkdtempSync(${JSON.stringify(path.join(place, 'tidy-'))}));require('node:fs').writeFileSync(d+'/x','x');console.log(d);throw Error('made to fail')`,
    r = spawnSync(process.execPath, ['-e', code], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stdout, /tidy-/);
  assert.ok(!fs.existsSync(r.stdout.trim()));
});
export type {}; // (TypeScript: a module of its own)
