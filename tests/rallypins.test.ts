'use strict';
// The pins of a Rally board as its page changes them (renderer/rallypins.ts): the table, roles, changes in words, the sources of the stages, a car that finds the sensors.
const test = require('node:test'),
  assert = require('node:assert/strict');
const K = require('../renderer/rallylink.js'),
  P = require('../renderer/rallypins.js');
type Any = any; // layouts and rows as the test reads them
const ready = (board: string, key: string) => K.readyLayouts(board).find((x: Any) => x.key === key).layout;
const name = (n: number) => 'Stage ' + n;

test('pins that follow each other are said once', () => {
  assert.equal(P.span(['D22', 'D23', 'D24', 'D25', 'D26', 'D27']), 'D22–27');
  assert.equal(P.span(['D8', 'D11', 'D12']), 'D8 · D11–12');
  assert.equal(P.span(['IO16', 'IO17', 'IO21']), 'GPIO 16–17, 21');
  assert.equal(P.span([]), '');
});

test('every pin of every ready-made layout is in the table once, and free pins are not', () => {
  for (const board of K.BOARDS)
    for (const { key, layout } of K.readyLayouts(board)) {
      const rows = layout.slots.flatMap((_: Any, i: number) => P.rows(layout, i + 1, board)),
        pins = rows.flatMap((r: Any) => r.pins),
        used = P.used(layout);
      assert.deepEqual([...pins].sort(), [...used.keys()].sort(), `${board} ${key}`);
      const left = P.free(layout, board);
      for (const p of [...left.fast, ...left.rest, ...left.q])
        assert.ok(!used.has(p) && !P.chainOwns(layout, p, board), `${board} ${key} ${p}`);
    }
});

test('a role moves to another pin and keeps its settings; the pin leaves what it was; nothing is changed in place', () => {
  const l = ready('mega', 'hall'),
    was = JSON.stringify(l),
    pin = l.slots[1].inputs.split1.pin,
    other = l.slots[1].inputs.finish.pin;
  const a = P.setRole(l, 2, 'split1', pin, { blackoutMs: 80, inv: 1 }),
    b = P.setRole(a, 2, 'split1', other);
  assert.deepEqual(b.slots[1].inputs.split1, { ...a.slots[1].inputs.split1, pin: other });
  assert.equal(b.slots[1].inputs.split1.blackoutMs, 80);
  assert.equal(b.slots[1].inputs.finish, undefined);
  assert.equal(JSON.stringify(l), was);
  const said = P.changes(l, b, name);
  assert.ok(
    said.some((t: string) => /split 1 moves from/.test(t)) && said.some((t: string) => /finish has no pin any more/.test(t)),
    said.join('; ')
  );
  assert.deepEqual(P.changes(l, l, name), []);
  assert.equal(P.used(P.without(l, pin)).has(pin), false);
});

test('options and the marshal rule in words', () => {
  const l = ready('mega', 'hall'),
    n = P.change(l, (x: Any) => {
      x.options.safe = 3000;
      x.slots[0].mb = x.slots[0].mb === 'cut' ? 'rep' : 'cut';
    });
  const said = P.changes(l, n, name).join('; ');
  assert.match(said, /safe state comes after 3 s/);
  assert.match(said, /marshal press/);
});

test('the source of a stage from its slot, and back to the slot', () => {
  const l = ready('mega', 'hall');
  for (const n of [1, 2, 3]) {
    const src = P.sourceFor(l, n, 'board:A');
    assert.ok(src.roles.length && src.roles.every((r: Any) => r.device === 'board:A'));
    assert.equal(P.slotOf(l, src.roles, 'board:A'), n);
    assert.equal(P.slotOf(l, src.roles, 'board:B'), null);
  }
});

test('a car finds the sensors: in order, a pin twice, a pin of another stage, a swap, use', () => {
  const l = ready('mega', 'hall'),
    pin = (n: number, r: string) => l.slots[n - 1].inputs[r].pin,
    F = P.findStart([
      { slot: 2, name: 'Two', roles: ['start', 'split1', 'finish'] },
      { slot: 1, name: 'One', roles: ['lap1'] }
    ]);
  assert.equal(P.findHit(F, pin(2, 'start'), 1, 1), false, 'the level of a beam that is whole');
  assert.equal(P.findHit(F, pin(2, 'start'), 0, 1), true);
  assert.equal(P.findHit(F, pin(2, 'start'), 0, 2), false, 'the same car');
  assert.equal(F.other, null);
  assert.equal(P.findHit(F, pin(2, 'finish'), 0, 3), true);
  assert.equal(P.findHit(F, pin(2, 'split1'), 0, 4), true);
  assert.equal(F.now, 1, 'on to the next stage');
  assert.equal(P.findDone(F), false);
  assert.equal(P.findHit(F, pin(2, 'split1'), 0, 5), false);
  assert.deepEqual(F.other, { pin: pin(2, 'split1'), slot: 2, role: 'finish' });
  assert.equal(P.findHit(F, pin(1, 'lap1'), 0, 6), true);
  assert.equal(P.findDone(F), true);
  assert.equal(P.findOther(l, F).length, 2);
  const n = P.findUse(l, F);
  assert.deepEqual([n.slots[1].inputs.split1.pin, n.slots[1].inputs.finish.pin], [pin(2, 'finish'), pin(2, 'split1')]);
  assert.equal(P.used(n).size, P.used(l).size, 'no pin got lost');
});
