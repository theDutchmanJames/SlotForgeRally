'use strict';
// The shared scenarios of the SlotForge Rally board (tests/rally-scenarios, see its README.txt), read for one board: the blocks put in where they are used
// and the pin names filled in. Used by tools/rallyhost/run.cts (the sketch's logic) and tests/rallysim.test.ts (the virtual board).
const fs = require('node:fs'),
  path = require('node:path');
const dir = path.join(__dirname, '..', '..', 'tests', 'rally-scenarios');
const BOARDS = ['mega', 'uno', 'esp32'];
type Scenario = { file: string; title: string; steps: string[] };
const read = (f: string): string[] =>
  fs
    .readFileSync(path.join(dir, f), 'utf8')
    .split(/\r?\n/)
    .filter((l: string) => l.trim() && !l.startsWith('#'));

function pins(board: string): Record<string, string> {
  const col = BOARDS.indexOf(board) + 1;
  return Object.fromEntries(
    read('boards.txt').map(l => {
      const f = l.trim().split(/\s+/);
      return [f[0], f[col]];
    })
  );
}
function load(board: string): Scenario[] {
  const P = pins(board),
    out: Scenario[] = [],
    blocks: Record<string, string[]> = {},
    files: string[] = fs.readdirSync(dir).filter((f: string) => f.endsWith('.txt') && !['README.txt', 'boards.txt'].includes(f));
  const pin = (n: string, where: string) => {
    if (!(n in P)) throw new Error(`${where}: ${n} is not in boards.txt`);
    return P[n];
  };
  // (config.txt has the blocks every file uses)
  for (const file of files.sort((a, b) => Number(b === 'config.txt') - Number(a === 'config.txt') || a.localeCompare(b))) {
    let to: string[] | null = null;
    const add = (l: string) => {
      if (!to) return;
      const use = /^use (\S+)$/.exec(l);
      if (use) {
        if (!blocks[use[1]]) throw new Error(`${file}: no block ${use[1]}`);
        to.push(...blocks[use[1]]);
        return;
      }
      const io = /^(pin|out) (\S+) ([01])$/.exec(l);
      if (io) to.push(`${io[1]} ${pin(io[2], file)} ${io[3]}`);
      else if (/^([<>] |>> |<\.\.\.$|\+\d+(us|ms|s)$|reboot$)/.test(l))
        to.push(l.replace(/\$([A-Za-z]+\d*[a-z]?)/g, (_, n) => pin(n, file)));
      else throw new Error(`${file}: not a step: ${l}`);
    };
    for (const l of read(file)) {
      if (l.startsWith(':: ')) to = blocks[l.slice(3).trim()] = [];
      else if (l.startsWith('== ')) {
        const [title, boards] = l.slice(3).split(' | ');
        to = [];
        if (!boards || boards.split(' ').includes(board)) out.push({ file, title, steps: to });
      } else add(l);
    }
  }
  // (steps of time after each other are one: what happens between them is not looked at)
  for (const s of out)
    s.steps = s.steps.reduce((a: string[], l) => {
      const last = a[a.length - 1];
      if (l[0] === '+' && last && last[0] === '+') a[a.length - 1] = `+${microseconds(last) + microseconds(l)}us`;
      else a.push(l);
      return a;
    }, []);
  return out;
}
// a line the board sent against the one the scenario names: * is any word, 5000000~ a number up to 200 more
function matches(want: string, got: string) {
  const w = want.split(' '),
    g = got.split(' ');
  return (
    w.length === g.length &&
    w.every(
      (x, i) =>
        x === '*' || x === g[i] || (/^\d+~$/.test(x) && Number(g[i]) - parseInt(x, 10) >= 0 && Number(g[i]) - parseInt(x, 10) <= 200)
    )
  );
}
const microseconds = (step: string) => {
  const m = /^\+(\d+)(us|ms|s)$/.exec(step)!;
  return Number(m[1]) * { us: 1, ms: 1000, s: 1000000 }[m[2] as 'us' | 'ms' | 's'];
};
module.exports = { BOARDS, load, matches, microseconds };
