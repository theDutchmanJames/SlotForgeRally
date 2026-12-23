// The Chart Editor reads and hides parts of its own form by their id. A part that is taken out of the form while refresh() still asks for it stops the
// whole editor: no preview, no "In plain words", every option shown. (It did: chart-track-preview-field, gone with the Circuit designs.)
const test: typeof import('node:test') = require('node:test'),
  assert: typeof import('node:assert/strict') = require('node:assert/strict'),
  fs: typeof import('node:fs') = require('node:fs'),
  path: typeof import('node:path') = require('node:path');
const src = fs.readFileSync(path.join(__dirname, '../renderer/charteditor.ts'), 'utf8');

test('every part the Chart Editor asks for is in its form', () => {
  const made = new Set([...src.matchAll(/id="chart-([\w-]+)"/g)].map(m => m[1])),
    fields = new Set([...src.matchAll(/(?:(?:select|number|toggle)\(\s*'|data-chart-field=")(\w+)['"]/g)].map(m => m[1]));
  const asked = [...src.matchAll(/\bq\('([\w-]+)'\)/g)].map(m => m[1]!);
  for (const m of src.matchAll(/for \(const k of \[([^\]]+)\]\) q\(k \+ '([\w-]+)'\)/g))
    for (const k of m[1]!.matchAll(/'(\w+)'/g)) asked.push(k[1]! + m[2]);
  assert(asked.length > 12, 'the parts are found');
  assert.deepEqual(asked.filter(id => !made.has(id)), []); // prettier-ignore
  const wanted = [...src.matchAll(/querySelector\('\[data-chart-field="(\w+)"\]'\)/g)].map(m => m[1]!);
  for (const m of src.matchAll(/for \(const k of \[([^\]]+)\]\) box\.querySelector\(`\[data-chart-field="\$\{k\}"\]`\)/g))
    wanted.push(...[...m[1]!.matchAll(/'(\w+)'/g)].map(x => x[1]!));
  assert(wanted.length > 6);
  assert.deepEqual(wanted.filter(f => !fields.has(f)), []); // prettier-ignore
});

test('Live Track is offered with its own settings, and no word of a lap race stands in the form', () => {
  assert.ok(!/STYLES\.filter|not in Rally/.test(src));
  for (const k of ['trackStage', 'drawing', 'pace', 'motion', 'empty']) assert.ok(src.includes(`'${k}'`), k);
  const form = src.slice(src.indexOf('function renderChartForm'), src.indexOf('const preview = box.querySelector'));
  assert.deepEqual(form.match(/>[^<$]*\b(?:[Ll]aps?|[Ll]anes?|virtual rival)\b[^<$]*<|'[A-Z][^']*\b(?:laps?|lanes?)\b[^']*'/g) || [], []);
});
