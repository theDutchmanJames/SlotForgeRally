// Who may use the microphone (mic-permission.ts): the main window's own page, for sound only, once after Record. Everybody else: never.
const test = require('node:test');
const assert: typeof import('node:assert/strict') = require('node:assert/strict');
const fs: typeof import('node:fs') = require('node:fs');
const path: typeof import('node:path') = require('node:path');
const { createMicPermission, TURN_MS } = require('../main/mic-permission.js');
type Any = any; // any: stand-ins for Electron's windows and events
const PAGE = 'file:///C:/app/renderer/index.html';
const audio = { mediaTypes: ['audio'], isMainFrame: true, requestingUrl: PAGE },
  look = { mediaType: 'audio', isMainFrame: true, requestingUrl: PAGE };
const contents = (): Any => ({ mainFrame: {} });
function make(more: Any = {}) {
  const wc = contents(),
    clock = { t: 1000 };
  const win: Any = { webContents: wc, isDestroyed: () => false };
  const mic = createMicPermission({ mainWindow: () => win, page: PAGE, now: () => clock.t, ...more });
  return { mic, wc, win, clock, from: { sender: wc, senderFrame: wc.mainFrame } };
}

test('without Record pressed nobody may, also not the main window', () => {
  const { mic, wc } = make();
  assert.equal(mic.request(wc, 'media', audio), false);
  assert.equal(mic.check(wc, 'media', look), false);
});

test('after Record: one request for sound, then no more, and nothing after it is given back', async () => {
  const { mic, wc, from } = make();
  assert.deepEqual(await mic.open(from), { ok: true });
  assert.equal(mic.check(wc, 'media', look), true);
  assert.equal(mic.request(wc, 'media', audio), true);
  assert.equal(mic.request(wc, 'media', audio), false, 'one request per press');
  mic.close(from);
  assert.equal(mic.check(wc, 'media', look), false);
  await mic.open(from);
  mic.close(from);
  assert.equal(mic.request(wc, 'media', audio), false, 'given back unused');
});

test('a turn that is not given back ends by itself', async () => {
  const { mic, wc, from, clock } = make();
  await mic.open(from);
  clock.t += TURN_MS;
  assert.equal(mic.check(wc, 'media', look), false);
  assert.equal(mic.request(wc, 'media', audio), false);
});

test('never video, never another permission, also not during a turn', async () => {
  const { mic, wc, from } = make();
  for (const kinds of [['video'], ['audio', 'video'], ['video', 'audio'], [], undefined]) {
    await mic.open(from);
    assert.equal(mic.request(wc, 'media', { ...audio, mediaTypes: kinds }), false, String(kinds));
  }
  for (const kind of ['video', 'unknown', undefined])
    assert.equal(mic.check(wc, 'media', { ...look, mediaType: kind }), false, String(kind));
  for (const p of ['display-capture', 'geolocation', 'notifications', 'midi'])
    assert.equal(mic.request(wc, p, audio) || mic.check(wc, p, look), false, p);
  assert.equal(mic.request(wc, 'media', undefined) || mic.check(wc, 'media', undefined), false);
});

test('during a turn of the main window: no live window, no frame, no other page, no window at all', async () => {
  const { mic, wc, from, win } = make();
  await mic.open(from);
  for (const [who, d, l] of [
    [contents(), audio, look], // a live window or a print window
    [null, audio, look],
    [wc, { ...audio, isMainFrame: false }, { ...look, isMainFrame: false }],
    [wc, { ...audio, requestingUrl: 'http://192.168.1.5:8787/' }, { ...look, requestingUrl: 'http://192.168.1.5:8787/' }],
    [wc, { ...audio, requestingUrl: undefined }, { ...look, requestingUrl: undefined }]
  ] as Any[]) {
    assert.equal(mic.request(who, 'media', d), false);
    assert.equal(mic.check(who, 'media', l), false);
  }
  assert.equal(mic.request(wc, 'media', { ...audio, requestingUrl: PAGE + '#x' }), true, 'the refusals did not use up the turn');
  await mic.open(from);
  win.isDestroyed = () => true;
  assert.equal(mic.request(wc, 'media', audio), false, 'the window is gone');
});

test('only the main window can ask for a turn or end one', async () => {
  const { mic, wc, from } = make(),
    live = contents();
  for (const e of [
    { sender: live, senderFrame: live.mainFrame },
    { sender: wc, senderFrame: {} },
    { sender: wc, senderFrame: null }
  ]) {
    await assert.rejects(() => mic.open(e), /main app window/);
    assert.equal(mic.request(wc, 'media', audio), false);
  }
  await mic.open(from);
  assert.throws(() => mic.close({ sender: live, senderFrame: live.mainFrame }), /main app window/);
  assert.equal(mic.request(wc, 'media', audio), true);
});

test('macOS asks the person first; a no, or an error, gives no turn', async () => {
  for (const askSystem of [
    async () => false,
    async () => {
      throw Error('x');
    }
  ]) {
    // prettier-ignore
    const { mic, wc, from } = make({ askSystem });
    assert.deepEqual(await mic.open(from), { ok: false, why: 'system' });
    assert.equal(mic.request(wc, 'media', audio), false);
  }
  const { mic, wc, from } = make({ askSystem: async () => true });
  assert.equal((await mic.open(from)).ok, true);
  assert.equal(mic.request(wc, 'media', audio), true);
});

test('the main process uses this rule, and the Mac package has the text and the entitlement for it', () => {
  const read = (f: string) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  const main = read('main/main.ts');
  assert.match(main, /ALLOWED\.has\(permission\) \|\| microphone\.check\(wc, permission, details\)/);
  assert.match(main, /callback\(ALLOWED\.has\(permission\) \|\| microphone\.request\(wc, permission, details\)\)/);
  assert.doesNotMatch(/const ALLOWED = [^;]*;/.exec(main)![0], /media|audio|video/);
  assert.match(require('../package.json').build.mac.extendInfo.NSMicrophoneUsageDescription, /only after you press Record/);
  const plist = read('build/entitlements.mac.plist');
  assert.match(plist, /com\.apple\.security\.device\.audio-input<\/key>\s*<true\/>/);
  assert.doesNotMatch(plist, /device\.camera/);
});
