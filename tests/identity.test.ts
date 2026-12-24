'use strict';
// SlotForge Rally never shows or uses SlotForge Timing's identity: its name, data folder, file names and app id.
const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path');
const root = path.join(__dirname, '..');
// the files that name Timing on purpose: they refuse its backups and exports, or say in a comment where old fields came from
const ALLOWED = new Set([
  'main/backup.ts',
  'main/transfer.ts',
  'main/sqlite-bulk.ts',
  'main/sqlite-store.ts',
  'main/sqlite-catalogue.ts',
  'main/sqlite-working.ts'
]);
const files = (dir: string): string[] =>
  fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((e: { name: string; isDirectory(): boolean }) => {
    const rel = path.posix.join(dir, e.name);
    if (e.isDirectory()) return dir === '.' && !['main', 'renderer', 'build'].includes(e.name) ? [] : files(rel);
    return /\.(ts|cts|js|json|html|css|svg|txt)$/.test(e.name) ? [rel] : [];
  });

test('no file of the app carries the name, data folder or file names of SlotForge Timing', () => {
  const all = files('.');
  assert.ok(all.filter(f => f.startsWith('main/')).length > 20, 'the files of the main process are read');
  const found = all.filter(
    f => !ALLOWED.has(f) && /SlotForge[ -]?Timing|slotforge-?timing/i.test(fs.readFileSync(path.join(root, f), 'utf8'))
  );
  assert.deepEqual(found, []);
});

test('the wordmark needs no font, the update check is on, and one without an address asks nothing', () => {
  for (const ink of ['dark', 'light']) {
    const svg = fs.readFileSync(path.join(root, 'renderer', 'assets', 'brand', `rally-wordmark-${ink}.svg`), 'utf8');
    assert.ok(!svg.includes('<text') && svg.includes('#e5484d'));
  }
  assert.match(fs.readFileSync(path.join(root, 'main/main.ts'), 'utf8'), /const RELEASES_PUBLISHED: boolean = true;/);
  const { UpdateCheck } = require('../main/update-check.cts');
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'sf-rally-update-'));
  const check = new UpdateCheck({ profile: dir, current: '0.1.0', homepage: null, fetch: () => assert.fail('nothing is asked') });
  assert.equal(check.status().available, false);
  assert.equal(check.status().automatic, false);
  fs.rmSync(dir, { recursive: true, force: true });
});
