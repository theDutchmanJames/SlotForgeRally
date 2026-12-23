'use strict';
// The documents of the repository: every link leads somewhere, every file and command they name is there, and nothing private or not there yet is in them.
const test: typeof import('node:test') = require('node:test');
const assert: typeof import('node:assert/strict') = require('node:assert/strict');
const fs: typeof import('node:fs') = require('node:fs');
const path: typeof import('node:path') = require('node:path');
const root = path.join(__dirname, '..');
const read = (f: string) => fs.readFileSync(path.join(root, f), 'utf8');
const SKIP = /^(node_modules|app|dist|work)$|^\.(?!github)/;
const walk = (dir: string): string[] =>
  fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap(e => {
    const f = dir ? `${dir}/${e.name}` : e.name;
    return e.isSymbolicLink() || SKIP.test(e.name) ? [] : e.isDirectory() ? walk(f) : [f];
  });
const all = walk('');
const docs = all.filter(f => /\.md$|(^|\/)README\.txt$/.test(f));
// (a plan for taking code out names files that are gone as soon as it is followed)
const PLAN = 'docs/WP10-REMOVAL.md';
const pkg = JSON.parse(read('package.json')) as { scripts: Record<string, string>; repository: { url: string } };
// what a document may name although it is not in the repository, and why
const MADE = /^(app|dist)\/$/; // (by the build)
const ELSEWHERE: Record<string, RegExp> = {
  'docs/RALLY-BUILD.md': /^(PLAN|UI-SPEC|ENGINE-SPEC|PROTOCOL-DRAFT|CONCEPT-rally-systems)\.md$|^docs\/previews\//, // (the folder of the plan, beside the repository)
  'docs/ARCHITECTURE.md': /^SlotForgeRestyle\.md$/, // (said there to be missing)
  'docs/RALLY-TODO.md': /^SlotForgeRestyle\.md$|^docs\/typescript-plan\.md$/, // (the same)
  'docs/STORAGE.md':
    /^(storage-backend|backup-index|auto-backup|update-check|slotforge-rally|slotforge-rally\.packs)\.json$|^(sqlite|plugins)\//, // (in the data folder)
  'docs/BUILDING-FROM-SOURCE.md': /^node_modules\/|^resources\/|^shots\/|^linux-tools\/|^fpm\.tar$|^npm\.(ps1|cmd)$/, // (made or fetched by who builds)
  'docs/content-packs.md': /^\.packs\.json$/, // (the same)
  'docs/PLUGIN-RUNTIME.md': /^plugins\//, // (the same)
  'docs/DESKTOP-RELEASES.md': /^SHA256SUMS-desktop\.txt$/, // (made with a release)
  'docs/slotforge-rally/PROTOCOL.md': /^PINS\.txt$/, // (in the download that the app makes)
  'README.md': /^node_modules\/|^LICENSES?\.(electron\.txt|chromium\.html)$|^renderer\/fonts$/ // (in the installed app)
};
const slug = (h: string) =>
  h
    .toLowerCase()
    .replace(/[`*]/g, '')
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .trim()
    .replace(/\s/g, '-');
const plain = (s: string) => s.replace(/<!--[\s\S]*?-->/g, '');

test('the documents are found', () => {
  for (const f of ['README.md', 'CHANGELOG.md', 'docs/ARCHITECTURE.md', 'docs/DESKTOP-RELEASES.md', 'firmware/SlotForgeRally/README.md'])
    assert(docs.includes(f), f);
});
test('every link to a file, a folder or a heading leads there', () => {
  const bad: string[] = [];
  for (const f of docs)
    for (const m of read(f).matchAll(/\]\(([^)\s]+)\)/g)) {
      if (/^https?:/.test(m[1])) continue;
      const [to, head] = m[1].split('#'),
        file = to ? path.posix.join(path.posix.dirname(f), decodeURIComponent(to)) : f;
      if (!fs.existsSync(path.join(root, file))) bad.push(`${f}: ${m[1]}`);
      else if (head && ![...read(file).matchAll(/^#+ (.+)$/gm)].some(h => slug(h[1]) === head)) bad.push(`${f}: no heading for ${m[1]}`);
    }
  assert.deepEqual(bad, []);
});
test('every file that a document names is in the repository', () => {
  const bad: string[] = [],
    names = new Set(all.map(f => path.posix.basename(f)));
  for (const f of docs.filter(x => x !== PLAN)) {
    // (the list of the lap race in the open points names files on their way out; that part goes with them)
    const text = plain(read(f)).split('### WP8 step 4')[0];
    for (const m of text.matchAll(
      /`([\w@./*…-]+\.(?:c?ts|c?js|mjs|css|html|json|md|txt|h|ino|sh|bat|command|cpp|plist|yml|tar))`|`((?:[\w-]+\/)+)`/g
    )) {
      const name = (m[1] || m[2]).replace(/^\.\//, '');
      if (MADE.test(name) || /…|x\.y\.z|vX/i.test(name) || ELSEWHERE[f]?.test(name)) continue;
      const re = new RegExp('^' + name.replace(/[.]/g, '\\.').replace(/\*/g, '[\\w-]*') + (m[2] ? '' : '$'));
      // (a page of the app is often named from renderer/, a file without a folder from anywhere)
      if (!all.some(x => re.test(x) || re.test(x.replace(/^renderer\//, ''))) && (name.includes('/') || ![...names].some(n => re.test(n)))) bad.push(`${f}: ${name}`); // prettier-ignore
    }
  }
  assert.deepEqual([...new Set(bad)], []);
});
test('every npm command that a document names is there', () => {
  const bad: string[] = [];
  for (const f of docs) for (const m of plain(read(f)).matchAll(/npm run (?:-s )?([\w:-]+)(…?)/g)) if (!m[2] && !pkg.scripts[m[1].replace(/[:-]$/, '')]) bad.push(`${f}: npm run ${m[1]}`); // prettier-ignore
  assert.deepEqual(bad, []);
});
test('no e-mail address, no address of the repository that does not exist yet, no folder of a person', () => {
  const repo = /github\.com\/([^/]+\/[^/.]+)/.exec(pkg.repository.url)![1].toLowerCase();
  for (const f of [...docs, ...all.filter(x => /^build-|^tools\/linux\//.test(x))]) {
    const text = read(f);
    assert(!/[\w.+-]+@[\w-]+\.[a-z]{2,}/i.test(text), f + ': an e-mail address');
    assert(!text.toLowerCase().includes(repo), f + ': the repository is not there yet');
    assert(!/[A-Z]:[\\/]Users[\\/]\w/i.test(text), f + ': a folder of a person');
  }
});
test('the version: the changelog is headed by the coming one, the README does not promise a download', () => {
  assert.match(read('CHANGELOG.md'), /^# Changelog\n\n## \d+\.\d+\.\d+( \(not released yet\))?\n/);
  if (/## \S+ \(not released yet\)/.test(read('CHANGELOG.md'))) assert(read('README.md').includes('There are no downloads yet.'));
});
test('nothing of a lap race is told as if Rally does it', () => {
  // (the plan and the open points name what goes out; the changelog and "How it is built" say where the app comes from)
  const words = /lap race|race screen|race setup|pit stop|pit & strategy|endurance|paddock|slotforge (mega|uno|nano)\b/i;
  const bad = docs
    .filter(f => ![PLAN, 'docs/RALLY-TODO.md', 'docs/RALLY-BUILD.md'].includes(f))
    .flatMap(f =>
      plain(read(f))
        .split('\n')
        .filter(l => words.test(l) && !/SlotForge Timing|does nothing in a rally|was made for a lap race/.test(l))
        .map(l => `${f}: ${l.slice(0, 90)}`)
    );
  assert.deepEqual(bad, []);
});
test('the open points hold only what is open: a merge does not bring the old list back', () => {
  // (.gitattributes merges that file by keeping the lines of both sides: a branch from before it was cleaned up puts whole parts back)
  assert(!/^## From /m.test(read('docs/RALLY-TODO.md')));
});
