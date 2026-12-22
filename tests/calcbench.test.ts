'use strict';
// 2.4.0: App Settings › Calculations as an Engineer's Bench (renderer/calcbench.js, calculationsui.js, SlotForgeRestyle.md "Engineer's Bench"): each topic as a
// question, Try it (nothing is saved) beside Your rules with one save bar and Undo, the formulas with your numbers, compare with
// another system, where a system is used, find a calculation, and the formula sheet.
const test = require('node:test'),
  assert = require('node:assert/strict');
const B = require('../renderer/calcbench.js');
const { code, has } = require('./source.cjs');

test('every topic is a question with one line', () => {
  for (const id of ['fuel', 'effects', 'pits', 'estimates', 'results']) {
    const [q, line] = B.head(id);
    assert.match(q, /\?$/, id);
    assert(line.length > 20, id);
  }
  assert.equal(B.head('fuel')[0], 'Where does the fuel go?');
});

test('where a saved system is used: the race setups that point to it', () => {
  const fields = [
    { key: 'tyreWear', ref: 'tyrewearsystems' },
    { key: 'fuelRules', ref: 'fuelrules' }
  ];
  const setups = [
    { name: 'Club night', tyreWear: 'p1' },
    { name: 'Endurance', tyreWear: 'p2' },
    { name: 'Test race', tyreWear: 'p1', fuelRules: 'f1' }
  ];
  assert.deepEqual(B.usedBy(setups, fields, 'tyrewearsystems', 'p1'), ['Club night', 'Test race']);
  assert.deepEqual(B.usedBy(setups, fields, 'fuelrules', 'f1'), ['Test race']);
  assert.deepEqual(B.usedBy(setups, fields, 'weathersystems', 'w1'), [], 'a kind no setup field points to');
  assert.equal(B.usedText(['A', 'B', 'C', 'D', 'E']), 'Used by A · B · C +2');
  assert.equal(B.usedText([]), 'Not used by a race setup yet');
});

test('find a calculation: every word must be in it, the title counts double', () => {
  const idx = B.index([
    {
      id: 'estimates',
      title: 'Estimates & timing',
      formulas: [{ title: 'Fuel Range widget', equation: 'laps left = remaining fuel ÷ use', text: 'samples recent laps' }]
    },
    {
      id: 'fuel',
      title: 'Fuel & tyres',
      formulas: [
        { title: 'Fuel consumption', equation: 'litres used = base × factors', text: 'per lap' },
        { title: 'Tyre life used', equation: 'wear = …', text: 'fuel is not part of it' }
      ]
    }
  ]);
  assert.deepEqual(
    B.find(idx, 'fuel').map((f: { title: string }) => f.title),
    ['Fuel consumption', 'Fuel Range widget', 'Tyre life used']
  );
  assert.deepEqual(
    B.find(idx, 'fuel range').map((f: { title: string; topic: string }) => [f.title, f.topic]),
    [['Fuel Range widget', 'estimates']]
  );
  assert.deepEqual(B.find(idx, ''), []);
  assert.deepEqual(B.find(idx, 'nothing here'), []);
});

test('the formula sheet: every topic and formula on one page, escaped', () => {
  const html = B.sheetHtml(
    [
      {
        id: 'fuel',
        title: 'Fuel & tyres',
        formulas: [{ title: 'Fuel <used>', equation: 'base × (1 − effect)', text: 'Per lap.', worked: '2 L × 1.2' }]
      }
    ],
    { title: 'Race calculations' }
  );
  assert.match(html, /^<!doctype html>/);
  assert.match(html, /<h2>Fuel &amp; tyres<\/h2>/);
  assert.match(html, /Where does the fuel go\?/);
  assert.match(html, /<h3>Fuel &lt;used&gt;<\/h3>/);
  assert.match(html, /<pre>base × \(1 − effect\)<\/pre>/);
  assert.match(html, /@media print/);
});

test('the bench is wired: Try it, Your rules with one save bar, the formulas with your numbers', () => {
  const ui = code('renderer/calculationsui.js');
  assert(has(ui, '<span class="cb-tag">Preview · nothing is saved</span>'));
  assert(has(ui, 'data-cb-saveall'), 'one save bar');
  assert(has(ui, 'data-cb-undo'));
  assert(has(ui, 'await f._submit?.({ preventDefault() {} });'), 'Save submits each changed form');
  assert(has(ui, 'drafts[e] = patchOf();'), 'Try it follows unsaved values');
  assert(has(ui, 'data-cb-compare'), 'compare with another system');
  assert(has(ui, 'CalcBench.usedBy(refs.racesetups, fields, e, row.id)'));
  assert(has(ui, 'CalcBench.find(findIndex, find.value)'));
  assert(has(ui, "'Race calculations.html'"), 'the formula sheet');
  assert(has(ui, 'data-cb-reset'));
  assert(has(ui, "'Combined fuel effects': 'combined'"), 'the formulas that follow Try it');
  assert(has(code('renderer/generalpage.js'), '.cb-on'), 'the page is drawn as it is');
  const html = code('renderer/index.html');
  assert(html.indexOf('calcbench.js') > 0 && html.indexOf('calcbench.js') < html.indexOf('calculationsui.js'));
});
