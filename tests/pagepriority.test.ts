// The switch at the top of main.ts that gives the process of every page normal priority from its first moment. Without it a computer that is busy with other
// programs keeps a page away for most of a minute: an empty TV in the hall. tools/qa/startup-electron.cts reads the priorities in the real app.
const test = require('node:test');
const assert: typeof import('node:assert/strict') = require('node:assert/strict');
const fs: typeof import('node:fs') = require('node:fs');
const path: typeof import('node:path') = require('node:path');

test('the switch is given before the first window and before the app is ready, in every way it starts', () => {
  const lines = fs.readFileSync(path.join(__dirname, '..', 'main/main.ts'), 'utf8').split(/\r?\n/),
    at = lines.indexOf("app.commandLine.appendSwitch('disable-renderer-backgrounding');"),
    first = (word: string) => lines.findIndex(line => !line.trim().startsWith('//') && line.includes(word));
  assert.ok(at > 0, 'the line stands in main.ts, not indented: no condition around it');
  for (const word of ['requestSingleInstanceLock(', 'app.whenReady(', 'new BrowserWindow('])
    assert.ok(first(word) > at, word + ' comes after it');
});

test('the process that stores the crossings goes one step before the others, and never more than one', () => {
  const calls = fs.readFileSync(path.join(__dirname, '..', 'main/main.ts'), 'utf8').match(/os\.setPriority\([^)]*\)/g);
  assert.deepEqual(calls, ['os.setPriority(os.constants.priority.PRIORITY_ABOVE_NORMAL)']);
});
