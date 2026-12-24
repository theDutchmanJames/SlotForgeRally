'use strict';
// The sample rally in the real app: loaded into a temporary profile (tools/qa/fixtures/load-rally.cts), read through window.api, a run saved (twice with
// one key), corrected and read back, the hall state saved, and a damaged save refused. Run with:
//   node tools/node-ts.cts --electron tools/qa/rally-storage-electron.cts
const { app } = require('electron'),
  fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const repo = path.resolve(__dirname, '../..');
fs.mkdirSync(path.join(repo, '.tmp-test'), { recursive: true });
const data = fs.mkdtempSync(path.join(repo, '.tmp-test', 'rally-'));
app.setPath('appData', data);
process.env.LOCALAPPDATA = path.join(data, 'local');
app.disableHardwareAcceleration();
const Load = require('./fixtures/load-rally.cts');
const timer = setTimeout(() => app.exit(2), 90000);
let done = false;
app.on('browser-window-created', (_: Electron.Event, win: Electron.BrowserWindow) => {
  win.webContents.on('did-finish-load', async () => {
    if (done || !win.webContents.getURL().endsWith('index.html')) return;
    done = true;
    const run = (code: string) => win.webContents.executeJavaScript(`(async()=>{${code}})()`);
    try {
      assert.equal(app.getPath('userData'), path.join(data, 'slotforge-rally'));
      const r = await run(`
        const status = await api.rallyStatus(), events = await api.rallyEvents(), input = await api.rallyStandingsInput('winter-3'),
          matrix = await api.rallyMatrixInput('winter-3'), checkpoint = await api.rallyCheckpointLoad(), detail = await api.rallyRun('winter-3', 'e16@5');
        const before = api.writeEpoch();
        const record = (await api.rallyRun('winter-3', 'e7@2')).run, save = { saveKey: 'qa-1', eventId: 'winter-3', run: record };
        const one = await api.rallyRunSave(save), two = await api.rallyRunSave(save), bad = await api.rallyRunSave({ saveKey: 'qa-2', eventId: 'winter-3', run: {} });
        const corrected = await api.rallyCorrectionAdd({ saveKey: 'qa-3', eventId: 'winter-3', runId: 'e7@2', input: { kind: 'penalty', value: { sec: 5, label: 'Late' }, reason: 'late to the line' }, by: 'Director', wall: ${Date.UTC(2026, 11, 22, 20, 44)} });
        const kept = await api.rallyCheckpointSave(checkpoint.snapshot);
        return { status, events: events.map(e => e.eventId), leader: events[0].summary.leader.no, runs: input.runs.length, records: matrix.records.length,
          checkpoint: checkpoint.eventId, crossings: detail.attempts.at(-1).crossings.length, one, two, bad, corrected, kept, wrote: api.writeEpoch() > before };`);
      assert.deepEqual(r.status, { available: true, message: '' });
      assert.deepEqual([r.events, r.leader, r.records, r.checkpoint], [['winter-3', 'winter-2', 'winter-1'], 3, 20, 'winter-3']);
      assert.ok(r.runs >= 74 && r.crossings >= 3 && r.wrote);
      assert.ok(r.one.ok && r.one.result.shownUs === 26310000, JSON.stringify(r.one));
      assert.deepEqual(r.two, r.one);
      assert.deepEqual([r.bad.ok, r.bad.code], [false, 'RALLY_INVALID']);
      assert.equal(r.corrected.result.shownUs, 31310000);
      assert.equal(r.kept.ok, true);
      console.log('RALLY STORAGE PASS');
      clearTimeout(timer);
      require('./qa-completion.cts').complete();
      app.exit(0);
    } catch (error) {
      console.error(error);
      app.exit(1);
    }
  });
});
Load.load(path.join(data, 'slotforge-rally'), 'now').then(
  () => require(path.join(repo, 'main/main')),
  (error: Error) => {
    console.error(error);
    app.exit(1);
  }
);
