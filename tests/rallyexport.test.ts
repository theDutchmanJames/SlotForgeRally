// The results outside the app (renderer/results/resultsshare.ts, resultsreport.ts): CSV, forum text, the picture, the PDF pages and the time cards, against
// DATA.md §6.
process.env.TZ = 'UTC';
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const { Scene, session, book, plain, rows } = require('./resultsscene.ts'),
  W = require('./fixtures/rally/winter-event.ts'),
  Sh = require('../renderer/results/resultsshare.js'),
  R = require('../renderer/results/resultsreport.js');
type Any = any; // the engine's records
const end = book(session(Scene.night('final', { awards: Scene.AWARDS }))),
  now = book(session(Scene.now()));
// a CSV as a spreadsheet reads it
function parse(text: string, sep: string): string[][] {
  assert.equal(text[0], '\ufeff', 'it says that it is UTF-8');
  const out: string[][] = [[]];
  let cell = '',
    quoted = false;
  for (let i = 1; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') ((cell += '"'), i++);
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === sep || c === '\r') {
      out[out.length - 1].push(cell);
      cell = '';
      if (c === '\r') (out.push([]), i++);
    } else cell += c;
  }
  out.pop();
  return out;
}

test('the web page: every table in one file, its state in the title, and nothing that runs or loads', () => {
  const html = R.web(end);
  assert.match(html, /^<!DOCTYPE html>/);
  for (const id of ['overall', 'classes', 'matrix', 'stages', 'awards', 'cards']) assert.ok(html.includes(`<a href="#${id}">`) && html.includes(`id="${id}"`), id); // prettier-ignore
  assert.match(html, /<title>[^<]*results \(final\)<\/title>/);
  assert.match(R.web(now), /<title>[^<]*results \(provisional\)<\/title>/);
  assert.ok(!/<script|<link|@import|url\(|\son\w+=|src=/i.test(html), 'nothing runs, nothing is loaded');
  assert.ok(!html.replace(/xmlns="[^"]*"/g, '').match(/https?:/), 'no address in it');
  const text = plain(html);
  for (const s of end.event.stages) assert.ok(text.includes(`Stage ${s.stage} · ${s.name}`), s.name);
  for (const e of end.event.entries) assert.ok(text.includes(e.driverName), e.driverName);
  const odd = structuredClone(end.event.name);
  end.event.name = '<b>Night</b>';
  assert.ok(!R.web(end).includes('<b>Night</b>'));
  end.event.name = odd;
});
test('the championship as a picture, a forum table and plain text: the points of every round', () => {
  const c = end.champ()!,
    t = c.tables[0],
    s = Sh.subject(end, 'champ:' + t.id),
    top = t.season.rows[0];
  assert.equal(s.title, c.champ.name);
  assert.match(s.of, new RegExp(`^Championship · after round ${c.n} of ${c.champ.rounds.length}$`));
  assert.deepEqual([s.rows.length, s.rows[0].name, s.rows[0].value], [t.season.rows.length, c.name(top.id), `${top.total} pt`]);
  assert.match(s.rows[0].sub, /^R1 \d+/);
  const card = plain(Sh.card(end, s.id)).replace(/\u2060/g, ''); // (the dash of a season does not end a line)
  assert.ok(card.includes(c.champ.name) && card.includes(`${top.total} pt`) && / and \d+ more drivers? /.test(card), card);
  assert.match(Sh.text(end, s.id), /FINAL\n1\. /);
  assert.equal(Sh.subject(end, 'champ:gone').id, 'overall', 'a table that is gone');
});
test('CSV of the matrix: a row per car with the numbers of DATA §6', () => {
  const list = parse(Sh.csv(Sh.matrixRows(end), 'comma'), ','),
    [head, ...cars] = list,
    at = (r: string[], name: string) => r[head.indexOf(name)];
  assert.equal(cars.length, 22);
  assert.ok(list.every(r => r.length === head.length));
  W.FINAL.forEach(([pos, no, times, total]: Any, i: number) => {
    const r = cars[i];
    assert.deepEqual([at(r, 'pos'), at(r, 'no'), at(r, 'total'), at(r, 'status')], [String(pos), String(no), total, 'final']);
    assert.deepEqual([1, 2, 3, 4, 5].map(s => at(r, 's' + s)), times.map((t: number) => t.toFixed(2))); // prettier-ignore
  });
  assert.equal(at(cars[1], 'gap_s'), '0.16');
  assert.equal(at(cars[20], 'gap_s'), '74.38');
  assert.equal(at(cars[20], 'marks'), 'S3:MT');
  assert.equal(at(cars[7], 'marks'), 'S5:R');
  assert.equal(at(cars[7], 'car'), 'Škoda Fabia Rally');
  assert.equal(at(cars[7], 'tie'), 'tie · S1');
});
test('CSV for a spreadsheet that writes 1,5; at 20:43 the blocks have no gap', () => {
  const list = parse(Sh.csv(Sh.matrixRows(now), 'semicolon'), ';'),
    head = list[0],
    noor = list.find(r => r[1] === '16')!;
  assert.deepEqual([noor[0], noor[head.indexOf('s5')], noor[head.indexOf('s1')], noor[head.indexOf('total')], noor[head.indexOf('gap_s')], noor[head.indexOf('status')]], ['C1', '20,58', '', '1:35,94', '', 'provisional']); // prettier-ignore
  const runs = parse(Sh.csv(Sh.runRows(end), 'comma'), ',');
  assert.equal(runs.length, 111);
  const lotte = runs.find(r => r[0] === '2' && r[3] === '7')!,
    h = runs[0];
  assert.deepEqual(['split1', 'split2', 'measured', 'penalties', 'effects', 'stage_time', 'gap'].map(k => lotte[h.indexOf(k)]), ['8.42', '17.95', '26.31', '0.00', '0.00', '26.31', '0.48']); // prettier-ignore
  const champ = parse(Sh.csv(Sh.champRows(end), 'comma'), ',');
  assert.deepEqual(champ[1], ['1', 'Pieter Jansen', '20', '25', '25', '', '', '70', '0', '', 'final']);
});
test('typed text can never become a formula, a new row or a new column', () => {
  for (const bad of ['=1+1', '+cmd|calc', '-2+3', '@SUM(A1)', '\t=1', '  =1', '"=1"', '\uff1d1', '\n=1', '−1']) assert.ok(Sh.safe(bad).startsWith("'"), JSON.stringify(bad)); // prettier-ignore
  for (const fine of ['Škoda Fabia Rally', '80s & 90s', '037', 'C1', "O'Neill"]) assert.equal(Sh.safe(fine), fine);
  const evil = ['=HYPERLINK("http://x";"y")', 'a\r\nb;c,"d"', '\t@x'],
    list = parse(Sh.csv([evil, evil], 'semicolon'), ';');
  assert.deepEqual(list[0], ['\'=HYPERLINK("http://x";"y")', 'a b;c,"d"', "' @x"]);
  assert.equal(list.length, 2);
  // our own numbers stay numbers
  assert.equal(Sh.csv([[{ us: -130000, dp: 2 }, 3.5]], 'comma'), '\ufeff-0.13,3.5\r\n');
});
test('forum text: a table in columns; a name cannot close the block', () => {
  const text = Sh.text(end, 'class:80s90s');
  assert.equal(text.split('\n')[0], 'Winter Stages – Club Night 3 · 80s & 90s · FINAL');
  assert.match(text, /1\. +7 {2}Lotte Visser +Lancia 037 +3:08\.28/);
  assert.match(text, /2\. +12 {2}Sanne de Vries +Peugeot 205 T16 +\+3\.01/);
  assert.match(text, /3\. +19 {2}Sem Willems +Lancia Delta Integrale +\+3\.54/);
  assert.match(text, /Stage wins: Lotte Visser S3, S4/);
  const table = text.split('\n').slice(1, 8);
  assert.equal(new Set(table.map((l: string) => l.length)).size, 1, 'the columns line up');
  assert.match(Sh.text(end, 'overall', true), /^\[b\].* · Overall · FINAL\[\/b\]\n\[code\]\n1\. /);
  const x = Scene.night();
  x.snapshot.event.entries[0].driverName = '[/code][url=http://x]y[/url]\nz';
  const bb = Sh.text(book(session(x)), 'overall', true);
  assert.equal(bb.match(/\[\/?\w+[^\]]*\]/g).join(' '), '[b] [/b] [code] [/code]');
  assert.match(Sh.text(end, 'stages'), /5\. +1 {2}Jeroen Bakker +Harbour Sprint +20\.05/);
  assert.match(Sh.text(end, 'car:e7'), /Quarry Climb +P3 on the stage · P1 in 80s & 90s +26\.31/);
});
test('the picture: a class result with the name of the event and Final', () => {
  const html = Sh.cardPage(end, 'class:80s90s'),
    text = plain(html);
  assert.match(
    text,
    /Winter Stages – Club Night 3 · Final Class result 80s & 90s 1 Lotte Visser Lancia 037 · car 7 3:08\.28 2 Sanne de Vries .* \+3\.01 3 Sem Willems .* \+3\.54/
  );
  assert.match(html, /\/\*SF-PDF-FONTS\*\//, 'main.ts puts the fonts in');
  assert.match(plain(Sh.card(now, 'overall')), /Provisional Rally result Overall 1 Pieter Jansen .* 1:59\.79 .* and 14 more cars/);
});
test('the report: every part of the night, and no script', () => {
  const html = R.report(end),
    text = plain(html),
    list = rows(html);
  for (const t of ['Winter Stages – Club Night 3 22 Dec 2026', 'Round 3 of 5 · Winter Series 2026–27', 'Final', 'Class winners', 'Stage winners', 'Side awards', 'Championship after round 3', 'Stage matrix', "Director's final check", 'Audit trail', 'Time cards per driver', 'Tie: Noor Peters (16) ahead of Kees Dekker (11) on the first stage time (43.66 vs 43.80)', 'Best junior Mila Bos · car 14 3:17.30', 'Most stage wins Pieter Jansen · car 3, Lotte Visser · car 7 2 each', 'published 21:41 by Director']) assert.ok(text.includes(t), t); // prettier-ignore
  W.FINAL.forEach(([pos, no, times, total, gap]: Any) => {
    const r = list.find((x: string) => x.startsWith(`${pos} ${no} `))!;
    for (const t of [...times.map((x: number) => x.toFixed(2)), total, gap]) assert.ok(r.includes(t), `car ${no}: ${t}`);
  });
  assert.equal(html.match(/<div class="tc">/g).length, 22, 'a card for every car');
  assert.equal(html.match(/<section/g).length, 11, 'overall, classes, matrix, 5 stages, awards, check, cards');
  assert.match(html, /@bottom-right\{content:"SlotForge Rally · page " counter\(page\) " of " counter\(pages\)/);
  assert.match(R.report(end, true), /class="pg mono"/);
  assert.match(plain(R.report(now)), /Provisional .*Group C · ran stages 2, 4, 5/);
});
test('nothing typed can become part of the page of the PDF or the picture', () => {
  const bad = '</style><script>alert(1)</script><img src=x>"\\',
    x = Scene.night('provisional', { awards: Scene.AWARDS });
  x.snapshot.event.name = bad;
  for (const e of x.snapshot.event.entries) ((e.driverName = bad), (e.carName = bad));
  for (const s of x.snapshot.event.stages) s.name = bad;
  for (const c of x.snapshot.event.classes) c.name = bad;
  for (const a of x.snapshot.audit) a.reason = a.by = bad;
  const b = book(session(x));
  for (const html of [
    R.report(b),
    ...['filled', 'blank', 'nameless', 'sheets'].map(k => R.cards(b, k)),
    Sh.cardPage(b, 'overall'),
    Sh.cardPage(b, 'stages'),
    Sh.cardPage(b, 'car:e7')
  ]) {
    // prettier-ignore
    assert.doesNotMatch(html, /<script|<img/);
    assert.equal(html.match(/<\/style>/g).length, 1);
  }
});
test('time cards: a card per car in the order of its group, a sheet per group and stage, and the filled ones', () => {
  const blank = R.cards(end, 'blank');
  assert.equal(blank.match(/<article class="bc">/g).length, 22);
  const c = blank.split('<article').find((x: string) => /Kees Dekker/.test(x))!;
  assert.deepEqual(
    [...c.matchAll(/<b>(\d)<\/b>/g)].map(m => m[1]),
    ['2', '4', '5', '1', '3'],
    'group C starts on stage 2'
  );
  assert.doesNotMatch(plain(c), /43\.80|3:12\.78/, 'no time is filled in');
  assert.equal(R.cards(end, 'blank', 'C').match(/<article/g).length, 4);
  assert.equal(R.cards(end, 'nameless').match(/<article/g).length, 4);
  const sheets = R.cards(end, 'sheets', 'A');
  assert.equal(sheets.match(/<section/g).length, 5);
  const four = plain(sheets.split('<section')[4]);
  assert.match(four, /Slot 4 · Group A .*Stage 4 · Snow Pass/);
  assert.match(four, /1 7 Lotte Visser .* 2 1 Jeroen Bakker .* 3 4 Pieter Jansen .* 4 12 Sanne de Vries/, 'in the run order of DATA §3');
  const lotte = plain(R.cards(end, 'filled').split('<div class="tc">').find((x: string) => /Lotte Visser/.test(x))!); // prettier-ignore
  assert.match(
    lotte,
    /3:08\.28 P2 overall · P1 in class Stage .* S1 Forest Loop 42\.31 2 1 .* S2 Quarry Climb 8\.42 17\.95 26\.31 3 1 \+0\.48/
  );
});
export type {};
