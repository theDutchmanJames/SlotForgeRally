'use strict';
// The SlotForge Rally sketch in the app (renderer/rallysketch.js) is the one in firmware/SlotForgeRally, and the zip of every board has what its IDE needs.
const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path');
const Sketch = require('../renderer/rallysketch.js'),
  K = require('../renderer/rallylink.js'),
  Zip = require('../renderer/zipfile.js');
const dir = path.join(__dirname, '..', 'firmware', 'SlotForgeRally');

test('the packed sketch is the firmware (else: npm run rally:pack), and the app expects its version', () => {
  const files: string[] = fs.readdirSync(dir).filter((f: string) => /\.(ino|h|md)$/.test(f));
  assert.deepEqual(Object.keys(Sketch.files).sort(), files.sort());
  for (const f of files)
    assert.ok(Sketch.files[f] === fs.readFileSync(path.join(dir, f), 'utf8').replace(/\r\n/g, '\n'), f + ' is out of step');
  assert.equal(Sketch.version, K.VERSION);
  assert.match(Sketch.files['README.md'], new RegExp(`sketch ${Sketch.version.replace(/\./g, '\\.')} `));
  assert.match(Sketch.files['SlotForgeRally.ino'], new RegExp(`board ${Sketch.version.replace(/\./g, '\\.')} `));
});

test('the zip of a board: the folder and the .ino alike, only its board file, the steps, and PINS.txt when asked', () => {
  const want: Record<string, [name: string, file: string]> = {
    mega: ['SlotForgeRallyMega', 'board_mega.h'],
    uno: ['SlotForgeRallyUno', 'board_uno.h'],
    nano: ['SlotForgeRallyNano', 'board_uno.h'],
    esp32: ['SlotForgeRallyESP32', 'board_esp32.h']
  };
  for (const [b, [name, file]] of Object.entries(want)) {
    assert.equal(Sketch.zipName(b), `${name}-${Sketch.version}.zip`);
    const list: { name: string; text: string }[] = Sketch.filesFor(b);
    assert.deepEqual(
      list.map(f => f.name),
      [`${name}.ino`, 'rally_core.h', file, 'README.md', 'HOW-TO-UPLOAD.txt'].map(f => name + '/' + f)
    );
    assert.ok(list.every(f => f.text.length > 100));
    // every local file the sketch includes for this board is there
    for (const f of [list[1], list[2]])
      for (const m of f.text.matchAll(/#include "([\w]+\.h)"/g))
        if (fs.existsSync(path.join(dir, m[1]))) assert.ok(list.some(x => x.name.endsWith('/' + m[1])));
  }
  assert.match(Sketch.filesFor('esp32')[4].text, /BOOT/);
  assert.match(Sketch.filesFor('nano')[4].text, /Old Bootloader/);
  const lay = K.readyLayouts('nano')[0].layout,
    pins = K.pinsText(lay, { board: 'nano', id: 'C', name: 'Start box', stages: ['Stage 2 Quarry Climb'] }),
    files = Sketch.filesFor('nano', { pins });
  assert.equal(files.at(-1).name, 'SlotForgeRallyNano/PINS.txt');
  const bytes = Zip.make(files);
  assert.equal(String.fromCharCode(...bytes.slice(0, 2)), 'PK');
});

test('PINS.txt: the pins of a board in words, with the chain and its resistors', () => {
  const lay = K.readyLayouts('nano')[0].layout,
    t = K.pinsText(lay, { board: 'nano', id: 'C', name: 'Start box', uid: '1C88E05B', stages: ['Stage 2 Quarry Climb'] });
  assert.match(t, /pins of Board C \(Start box\)/);
  assert.match(t, /Slot 1: Stage 2 Quarry Climb/);
  assert.match(t, /D2 +Start +active LOW, 20 ms blackout/);
  assert.match(t, /Q6 \(chip 1, QG\) +Power relay +on = HIGH/);
  assert.match(t, /D10 +OUTPUT ENABLE .*10 k to 5V/);
  assert.match(t, /D8 +LATCH .*10 k to GND/);
  assert.doesNotMatch(t, /Slot 2/);
});
