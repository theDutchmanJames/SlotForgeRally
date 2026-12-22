'use strict';
// 2.4.0: App Settings grouped by task (renderer/app.js, settingsoverview.js, generalpage.js, padui.js, transferui.js, settingsindex.js, help.js,
// SlotForgeRestyle.md "Settings Hub"): an Overview first that says how every part stands, the side list by task (Look and feel, Race night, Your data,
// This computer), General split into the pages of its topics, Database storage on Backups and storage, the Race Director password on the Race Director
// page (Phones and tablets), Content Packs page of its own, and the old pages still found (links, the settings search, Find, Help).
const test = require('node:test'),
  assert = require('node:assert/strict');
const SO = require('../renderer/settingsoverview.js');
const SI = require('../renderer/settingsindex.js');
const { code, has, flat } = require('./source.cjs');
/** An entry the settings search found (SI.search): the entry with where it is, in words. */
interface SettingsHubTestFound extends SF.SettingsIndexEntry {
  where: string;
}

test('the Overview: every page with how it stands, and the band on top', () => {
  const t = SO.tiles(
    { netOn: true, netPort: 8799, netPassword: 'x', appName: 'Club', clubLogo: 'data:' },
    {
      hw: { id: 'trackmate', name: 'Trackmate Interface', device: true },
      backups: { list: [{ date: '2026-11-20T13:43:00Z' }], status: { on: true }, sameDrive: true },
      when: () => 'Today, 14:43',
      storage: 'SQLite',
      library: true,
      plugins: 0,
      packs: 2,
      version: '2.4.0',
      lib: { uiScale: '100%', times: '0.01 s', speed: 'km/h', dist: 'metres' }
    }
  );
  assert.equal(t.display.line, '0.01 s · metres · km/h');
  assert.deepEqual(t.hardware, { line: 'Trackmate Interface · remembered', tone: 'ok' });
  assert.equal(t.director.line, 'Password set');
  assert.deepEqual(t.sharing, { line: 'On · port 8799', tone: 'ok' });
  assert.deepEqual(t.transfer, { line: 'Backed up today, 14:43 · SQLite', tone: 'warn', note: 'The backups are on the same drive' });
  assert.equal(t.packs.line, '2 packs installed');
  assert.equal(t.plugins.line, 'None installed');
  assert.equal(t.updates.line, 'Version 2.4.0');
  assert.deepEqual(SO.band(t), {
    ready: false,
    line: 'make your stages and choose what times them',
    look: ['The backups are on the same drive']
  });
  const none = SO.tiles({}, { hw: { id: 'none' } });
  assert.equal(none.hardware.tone, 'warn');
  assert.equal(SO.band(none).ready, false);
  const h = SO.html(t);
  assert(h.includes('data-so-go="director"') && h.includes('Not ready for the rally night') && h.includes('1 thing to look at'));
  assert.deepEqual(
    SO.GROUPS.map((g: (string | string[])[]) => g[0]),
    ['Look and feel', 'Rally night', 'Your data', 'This computer']
  );
});

test('the side list by task, and the old pages open where they are now', () => {
  const app = code('renderer/app.js');
  assert(
    has(
      flat(app),
      "['overview','Overview','home'],['display','Displayandunits','screen'],['theme','AppTheme','paint'],['home','Homeandclub','home'],['hardware','TimingHardware','timing'],['director','RallyDirector','director'],['sharing','Sharetherally','screen'],['scoring','Scoringexplained','balance']"
    )
  );
  assert(
    has(
      app,
      "const SETTINGS_GROUPS = { display: 'Look and feel', hardware: 'Rally night', transfer: 'Your data', performance: 'This computer' };"
    )
  );
  assert(has(app, "if (sub === 'general') return 'display';"));
  assert(has(app, "if (sub === 'network' || sub === 'connections') return 'sharing';"));
  assert(has(app, 'state.settingsSub = settingsRoute(state.settingsSub);'), 'every way in goes through the route');
  assert(
    has(app, 'return settingsGo({ ...e, s: GENERAL_TOPIC_PAGE[topic.dataset.gtopic] });'),
    'a setting of another topic opens its page'
  );
  assert(
    has(
      code('renderer/mainbar.js'),
      "{ hardware: 'hardware', connections: 'sharing', qr: 'sharing', backup: 'transfer' }[go] || 'overview'"
    )
  );
  assert(has(code('renderer/generalpage.js'), 'function build(box, only) {'));
});

test('what moved: Database storage, the Race Director password and Content Packs', () => {
  const app = code('renderer/app.js');
  assert(!app.includes("'data',\n      'Database storage'"), 'General has no Database storage any more');
  assert(has(code('renderer/transferui.js'), "tf('storage', 'Database storage',"));
  assert(has(code('renderer/transferui.js'), "GeneralPage.storageOn(box.querySelector('[data-storage-body]'))"));
  assert(has(code('renderer/padui.js'), "typeof netAccessHtml === 'function' ? netAccessHtml() : ''"));
  assert(has(code('renderer/settingspage.js'), "['phones', 'Phones and tablets', 'Password and pairing a phone', 'parallel']"));
  assert(has(app, "${part === 'sharing' ? '' : `<section data-settings-group=\"access\">"), 'Share the race has no password');
  assert(!app.includes("state.settingsSub === 'paddock'") && has(app, "if (state.settingsSub === 'packs')"));
});

test('the settings search, Find and Help know the new places', () => {
  assert.equal(SI.ENTRIES.filter((e: SF.SettingsIndexEntry) => e.s === 'general' || e.s === 'network').length, 0);
  assert.equal(SI.search('password director')[0].where, 'Rally Director');
  assert(SI.search('database storage').some((e: SettingsHubTestFound) => e.where === 'Backups and storage'));
  assert(SI.search('club logo').some((e: SettingsHubTestFound) => e.where === 'Home and club'));
  assert(!SI.ENTRIES.some((e: SF.SettingsIndexEntry) => e.s === 'paddock'));
  const help = code('renderer/help.js');
  ['App Settings → Connections', 'App Settings, General', 'App Settings → General', 'App Settings → Import and Export'].forEach(t =>
    assert(!help.includes(t), t)
  );
  assert(help.includes('App Settings → Share the rally') && help.includes('App Settings → Backups and storage → Database storage'));
});

test('the Overview: a card per stage, as the Timing Desk sees it, and the band over all of them', () => {
  const view = (stage: number, more: object = {}) => ({
    stage: { stage, id: 's' + stage, name: 'Stage ' + stage, type: 'pointToPoint', colour: '#2f9fc5' },
    startType: 'standing',
    source: {
      device: 'b',
      roles: [],
      outputs: { lights: true, power: true, marshal: true },
      tested: new Date(2026, 11, 22, 18, 30 + stage).getTime()
    },
    device: { id: 'b', name: 'Hall board', facts: { inputs: 'pins' } },
    roles: [{}, {}, {}, {}],
    issues: [],
    level: 'ok',
    key: 'F' + stage,
    keyNow: false,
    ...more
  });
  const lines = (v: object) => SO.stageLines(v).map((l: { text: string; tone: string }) => l.tone + ' ' + l.text);
  assert.deepEqual(lines(view(2)), ['ok Hall board · 4 sensors', 'ok Lights, power, marshal', 'ok Tested 18:32']);
  const old = view(3, { level: 'warn', issues: [{ level: 'warn', code: 'device', text: 'Board B: older sketch' }] }),
    none = view(4, {
      source: null,
      device: null,
      level: 'bad',
      issues: [{ level: 'bad', code: 'noSource', text: 'Nothing times this stage yet' }]
    }),
    keys = view(5, { device: { id: 'keyboard', name: 'Keyboard', facts: { inputs: 'next' } }, source: { device: 'keyboard', roles: [] } });
  assert.deepEqual(lines(old), ['ok Hall board · 4 sensors', 'warn Board B: older sketch', 'ok Tested 18:33']);
  assert.deepEqual(lines(none), ['bad Nothing times this stage yet']);
  assert.deepEqual(lines(keys), ['ok Keyboard · Key F5', 'ok Lights on the screen, no power']);
  assert.deepEqual(SO.hall([view(1), old, keys]), {
    ready: true,
    line: '3 of 3 stages timed, sensors tested 18:33',
    look: ['Board B: older sketch']
  });
  assert(
    SO.html(SO.tiles({}, { stages: [view(1), keys], devices: ['Hall board'] }), [view(1), keys]).includes(
      '<b>Ready for the rally night</b>'
    )
  );
  const all = [view(1), old, none],
    t = SO.tiles({}, { stages: all, devices: ['Hall board', 'keys'] });
  assert.deepEqual(t.hardware, { line: 'Hall board · keys', tone: 'warn', note: 'Board B: older sketch (+1)' });
  const b = SO.band(t, all);
  assert.deepEqual([b.ready, b.line], [false, '2 of 3 stages timed, sensors tested 18:33']);
  assert.deepEqual(b.look, ['Board B: older sketch', 'Stage 4: nothing times this stage yet']);
  const h = SO.html(t, all);
  assert.equal(h.match(/data-so-desk/g).length, 3);
  assert(h.includes('Not ready for the rally night') && h.includes('2 things to look at'));
});
