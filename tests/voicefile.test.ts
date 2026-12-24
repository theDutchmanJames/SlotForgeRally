'use strict';
// The computer voice on a speaker of its own (voicefile.ts, sound.ts): a sentence goes to Windows as data and comes back as a sound; whatever fails, the
// browser says it on the speaker Windows uses.
const test = require('node:test'),
  assert = require('node:assert/strict');
const V = require('../main/voicefile.js');
type Any = any; // the stand-in for PowerShell and for the browser

function shell(answer: (q: Any, id: string) => string | null) {
  const s: Any = { asked: [], started: 0, killed: 0 };
  s.start = () => {
    s.started++;
    let out: (t: string) => void = () => {},
      exit = () => {};
    s.exit = () => exit();
    return {
      stdin: {
        on() {},
        end() {},
        write(line: string) {
          const [id, data] = line.trim().split(' '),
            q = JSON.parse(Buffer.from(data, 'base64').toString('utf8'));
          s.asked.push(q);
          const a = answer(q, id);
          // (in two pieces, as a pipe does it)
          if (a !== null) setImmediate(() => (out((id + ' ' + a).slice(0, 3)), out((id + ' ' + a).slice(3) + '\r\n')));
        }
      },
      stdout: { setEncoding() {}, on: (_e: string, f: Any) => (out = f) },
      on: (e: string, f: Any) => e === 'exit' && (exit = f),
      kill: () => s.killed++
    };
  };
  return s;
}

test('a sentence comes back as a sound; it is data and never part of the command', async () => {
  const s = shell(() => 'UklGRg=='),
    v = V.create({ platform: 'win32', start: s.start });
  const text = `Car 7 "René"'; Remove-Item x\nto stage 2`;
  assert.deepEqual(await Promise.all([v.say({ text, voice: 'Microsoft David', rate: 9, pitch: 1.2 }), v.say({ text: 'two' })]), ['data:audio/wav;base64,UklGRg==', 'data:audio/wav;base64,UklGRg==']); // prettier-ignore
  assert.deepEqual(s.asked[0], { text, voice: 'Microsoft David', rate: 2, pitch: 1.2 });
  assert.equal(s.started, 1, 'one PowerShell for all of them');
  assert.ok(!V.PS.includes('"'));
  v.stop();
  assert.equal(s.killed, 1);
});
test('no Windows, no such voice, no answer, a PowerShell that stops: an empty answer, and after three it is not asked again', async () => {
  assert.equal(await V.create({ platform: 'linux', start: () => assert.fail('nothing is started') }).say({ text: 'x' }), '');
  const quiet = shell(() => null),
    v = V.create({ platform: 'win32', start: quiet.start, waitMs: 20 });
  assert.equal(await v.say({ text: 'x' }), '');
  const p = v.say({ text: 'y' });
  quiet.exit();
  assert.equal(await p, '');
  assert.equal(await v.say({ text: 'z' }), '');
  assert.equal(await v.say({ text: 'again' }), '');
  assert.equal(quiet.asked.length, 3);
  v.stop();
});
test('the voice of a call goes to its speaker; without one, or when Windows cannot, the browser says it (au09)', async () => {
  const g = globalThis as Any,
    said: string[] = [],
    played: Any[] = [];
  let url = 'data:audio/wav;base64,UklGRg==';
  g.api = { voiceFile: async (q: Any) => (q.text ? url : '') };
  g.speechSynthesis = { getVoices: () => [], speak: (u: Any) => (said.push(u.text), setImmediate(() => u.onend())), cancel() {} };
  g.SpeechSynthesisUtterance = function (this: Any, t: string) {
    this.text = t;
  };
  g.Audio = function (this: Any, src: string) {
    const a: Any = { src, setSinkId: async (id: string) => void (a.sink = id), play: async () => void setImmediate(() => a.onended()), pause() {} }; // prettier-ignore
    played.push(a);
    return a;
  };
  try {
    const Sound = require('../renderer/sound.js'),
      set = { ...Sound.defaultSet() };
    set.calls.rleader = { on: true, lines: [{ text: 'New leader', mode: 'text' }] };
    const say = async (more: object) => {
      Sound.say({ ...set, ...more }, 'rleader', {});
      await new Promise(r => setTimeout(r, 40));
    };
    await say({ sink: 'hall-2' });
    assert.deepEqual([played.map(a => a.sink), said], [['hall-2'], []]);
    url = '';
    await say({ sink: 'hall-2' });
    assert.deepEqual([played.length, said], [1, ['New leader']]);
    await say({ sink: '' });
    assert.deepEqual([played.length, said.length], [1, 2]);
    Sound.stop();
  } finally {
    for (const k of ['api', 'speechSynthesis', 'SpeechSynthesisUtterance', 'Audio']) delete g[k];
  }
});
