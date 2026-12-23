'use strict';
// Every Rally widget in every state and look, and the nine ready-made layouts, drawn by the app's own canvas from the sample rally, on a temporary
// profile: pictures at 1600 and 900 px, dark and light, in ../outputs/rally-qa/WP5 with a contact sheet beside the approved mockups; and checks: no
// console errors, nothing cut off, the numbers of DATA.md on the screen, a driving clock that patches its text and builds nothing again.
// Run with: node tools/node-ts.cts --electron tools/qa/rally-widgets-electron.cts [part of a name]   (npm run build first)
const { app, BrowserWindow } = require('electron'),
  fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const repo = path.resolve(__dirname, '../..'),
  renderer = path.join(repo, 'app', 'renderer'),
  out = path.resolve(repo, '../outputs/rally-qa/WP5'),
  mock = path.resolve(repo, '../Rally/docs/previews');
fs.mkdirSync(path.join(out, 'mockups'), { recursive: true });
fs.mkdirSync(path.join(repo, '.tmp-test'), { recursive: true });
const data = fs.mkdtempSync(path.join(repo, '.tmp-test', 'rally-widgets-'));
app.setPath('appData', data);
app.setPath('userData', path.join(data, 'profile'));
app.disableHardwareAcceleration();
const only = process.argv.slice(2).find(a => !a.startsWith('-') && !a.endsWith('.cts') && !a.endsWith('.js')) || '';
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

// the page: the app's own styles and widget scripts, the rally engine, and the new files
const index = fs.readFileSync(path.join(renderer, 'index.html'), 'utf8'),
  scripts = [...index.matchAll(/<script src="([^"]+)"/g)].map(m => m[1]),
  from = scripts.indexOf('weather.js'),
  to = scripts.indexOf('canvas.js');
const ENGINE = ['units', 'rulebook', 'rng', 'stage', 'crossings', 'run', 'lights', 'corrections', 'desk', 'rotation', 'event', 'systems/weather', 'systems/fuel', 'systems/tyres', 'systems/damage', 'systems/service', 'systems/effects', 'standings', 'championship', 'hall'].map(f => `rally/${f}.js`); // prettier-ignore
const NEW = [
  'firststage.js',
  'rallygame.js',
  'gameart.js',
  'rallyframe.js',
  'stagebinding.js',
  'rallysample.js',
  'rallyover.js',
  'gamewidgets.js',
  'rallywidgets.js',
  'rallyvalues.js',
  'rallyadapt.js',
  'layouts/rally.js'
];
const css = [...index.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].map(m => m[1]);
const page = path.join(data, 'page.html');
fs.writeFileSync(
  page,
  `<!DOCTYPE html><html data-theme="dark"><head><meta charset="utf-8"><base href="file:///${renderer.replace(/\\/g, '/')}/">${[...new Set([...css, 'rallywidgets.css'])].map(c => `<link rel="stylesheet" href="${c}">`).join('')}
<style>body{margin:0;padding:18px;background:var(--bg);color:var(--ink);height:auto;overflow:auto;display:block}h2{font:italic 700 20px 'SF Barlow Condensed';text-transform:uppercase;margin:0 0 10px}
.g{display:flex;flex-wrap:wrap;align-items:flex-start;gap:14px}.g>div{min-width:0;max-width:100%}.g p{margin:4px 2px;font:12px sans-serif;color:var(--muted)}.g .canvas{width:100%!important}</style></head><body><main></main>
${[...scripts.slice(from, to + 1), ...ENGINE, ...NEW]
  .filter((x, i, a) => a.indexOf(x) === i)
  .map(s => `<script src="${s}"></script>`)
  .join('\n')}
<script>
window.canvases=[];
// (a moment of the night, or one with the game systems on: 'game', and the worked example with a puncture and a broken engine: 'clock')
const kept={};
// (and early in the evening: 19:12, no group has finished a stage)
const early=()=>{const m=RallySample.hall('19:12:00');return {frame:RallyFrame.create(RallySample.source(m.hall)).frame(m.nowUs),nowUs:m.nowUs}};
const frameOf=m=>m==='early'?kept.early||=early():m==='game'||m==='clock'?kept[m]||=gameNight(m):RallySample.frame(m);
function gameNight(m){
  const e=RallySample.gameEvent(m==='game'?'show':'clock');
  if(m==='game')return RallySample.gameFrame('now',e);
  const t=e.overrides.game;t.luck={random:true};t.fuel.useLPerScaleKm=3;t.tyres.punctureBasePct=60;
  const o=e.damage[0];e.damage=[...e.damage,{...o,entryId:'e13',stage:3,part:'engine',levels:3,reason:'Marshal'}];
  e.service={...e.service,'e12@1':{...e.service['e12@1'],tyres:'tarmacDry',fuelL:2}};
  return RallySample.gameFrame('now',e);
}
// one widget on a canvas of its own size
function put(host,type,w,h,o){
  o=o||{};const W=Widgets.newWidget(type,null,0,0);Object.assign(W,{w:1000,h:Math.round(1000*h/w)},o.w||{});W.opt=o.opt||{};if(o.theme)W.theme=o.theme;
  const l={ratioW:w,ratioH:h,widgets:[W],guides:{v:[],h:[]},laneColors:[]},box=document.createElement('div');box.style.width=w+'px';const c=document.createElement('div');
  c.className='canvas live';box.appendChild(c);const p=document.createElement('p');p.textContent=(o.name||'')+(o.theme?' · '+o.theme:'');box.appendChild(p);host.appendChild(box);
  const f=frameOf(o.at||'now');
  show(c,l,{rally:f.frame,nowUs:f.nowUs+(o.plus||0)*1e6,rallyScreen:{...StageBinding.screen(o.stage===undefined?4:o.stage),classId:null},layout:l,commands:true});
}
function show(c,l,S){const nodes=LiveCanvas.build(c,l,8,{maxH:-4000});c.style.width='100%';nodes.S={eng:{},...S};nodes.name=l.name||l.widgets[0].type;nodes.canvas=c;canvases.push(nodes);nodes.update(nodes.S);}
function repaint(){canvases.forEach(n=>{n.forEach(x=>{x.last=null});n.update(n.S)})}
</script></body></html>`
);

type Opt = Record<string, unknown>;
type Case = [string, number, number, Opt?]; // type, width, height, { name, at, stage, opt, theme, plus }
const T = ['endurance', 'nightrace', 'heritage', 'grandprix', 'stageboard'];
const states: [string, string, number][] = [
  ['idle', 'now', 2], ['called', 'called', 4], ['practice', 'practice', 1], ['ready', 'ready', 3], ['countdown', 'countdown', 5], ['jump start', 'jump', 5],
  ['running', 'now', 4], ['split passed', 'split', 2], ['finished', 'finish', 2], ['last 20 s', 'warning', 4], ['last 10 s', 'lastSeconds', 4],
  ['max time', 'maxTime', 3], ['DNF', 'dnf', 4], ['re-run', 'void', 4], ['closed', 'closed', 2]
]; // prettier-ignore
const every = (type: string, w: number, h: number, opt: Opt = {}): Case[] =>
  states.map(([name, at, stage]) => [type, w, h, { name, at, stage, opt }]);
const looks = (type: string, w: number, h: number, more: Opt = {}): Case[] => T.map(theme => [type, w, h, { theme, ...more }]);
const LIGHTS = ['classic', 'gantry', 'led', 'bar', 'neon', 'bulbs', 'enamel', 'scoreboard', 'tower', 'ledbeam', 'neongate'];
const PLAY: Case[] = [
  ['rafuel', 420, 122, { name: 'show only', at: 'game' }],
  ['rafuel', 420, 122, { name: 'low, on the clock', at: 'clock' }],
  ['rafuel', 420, 150, { name: 'service card', at: 'game', opt: { look: 'service' } }],
  ['ratyres', 420, 170, { name: 'show only', at: 'game' }],
  ['ratyres', 420, 170, { name: 'on the clock', at: 'clock' }],
  ['ratyres', 420, 170, { name: 'puncture', at: 'clock', opt: { carNo: 2 } }],
  ['radamage', 520, 190, { name: 'repaired', at: 'game' }],
  ['radamage', 520, 190, { name: 'broken gearbox', at: 'game', opt: { carNo: 15 } }],
  ['radamage', 520, 190, { name: 'out', at: 'clock', opt: { carNo: 13 } }],
  ['raweather', 640, 130, { name: 'now', at: 'game' }],
  ['raweather', 640, 230, { name: 'through the night', at: 'game', opt: { show: 'slots' } }],
  ['raweather', 420, 130, { name: 'one stage', at: 'clock', stage: 5, opt: { show: 'one' } }]
];
const SHEETS: Record<string, Case[]> = {
  game: PLAY,
  gamelooks: T.flatMap(theme =>
    PLAY.filter((_, i) => i !== 0 && i !== 4 && i !== 7).map(([t, w, h, o]): Case => [t, w, h, { ...o, theme }])
  ),
  gameresults: [['ramatrix', 1300, 700, { name: 'effects in the matrix', at: 'clock' }], ['ramatrix', 1300, 700, { name: 'show only', at: 'game' }], ['raresult', 640, 118, { name: 'with an effect', at: 'clock', opt: { when: 'always' } }], ['raresult', 640, 118, { name: 'show only', at: 'game', opt: { when: 'always' } }]], // prettier-ignore
  clock: [...every('raclock', 420, 128), ['raclock', 420, 150, { name: 'LED board', opt: { style: 'led' } }], ['raclock', 420, 150, { name: 'LED, red while running', opt: { style: 'led', ledRun: 'red' } }], ['raclock', 420, 128, { name: 'time to max', opt: { what: 'left' } }], ['raclock', 420, 128, { name: 'lap', opt: { what: 'lap' } }], ['raclock', 420, 128, { name: 'time of day', opt: { what: 'day' } }], ...looks('raclock', 420, 128), ...looks('raclock', 420, 128, { at: 'finish', stage: 2 }), ['raclock', 420, 128, { name: 'no stage', stage: null }]], // prettier-ignore
  maxt: [...every('ramaxtime', 320, 122), ...looks('ramaxtime', 320, 122, { at: 'lastSeconds' })],
  lights: [...every('ralights', 420, 150), ...LIGHTS.map((s): Case => ['ralights', s === 'tower' ? 160 : 420, s === 'tower' ? 340 : 150, { name: s, stage: 5, opt: { lightStyle: s } }]), ...looks('ralights', 420, 150, { stage: 5 })], // prettier-ignore
  time: [...every('ratime', 320, 122), ['ratime', 320, 122, { name: 'manual', at: 'now', stage: 2 }], ...looks('ratime', 320, 122)],
  splits: [['rasplitboard', 640, 262, { name: 'after the run', at: 'finish', stage: 2 }], ['rasplitboard', 640, 262, { name: 'laps', stage: 4 }], ...looks('rasplitboard', 640, 262, { at: 'finish', stage: 2 }), ...every('rasplitbar', 420, 92), ...looks('rasplitbar', 420, 92)], // prettier-ignore
  prov: [...every('raprov', 420, 132), ['raprov', 420, 370, { name: 'big', at: 'finish', stage: 2, opt: { look: 'big' } }], ['raprov', 420, 370, { name: 'big, running', opt: { look: 'big' } }], ...looks('raprov', 420, 132, { at: 'finish', stage: 2 })], // prettier-ignore
  info: [...[1, 2, 3, 4, 5].map((stage): Case => ['rastageinfo', 420, 300, { name: 'stage ' + stage, stage }]), ['rastageinfo', 420, 60, { name: 'line', opt: { look: 'line' } }], ...looks('rastageinfo', 420, 300, { stage: 1 })], // prettier-ignore
  result: [['raresult', 640, 118, { name: 'reference run', at: 'finish', stage: 2, opt: { when: 'finish' } }], ['raresult', 640, 118, { name: 'final', at: 'final', stage: 3, opt: { when: 'always' } }], ['raresult', 640, 118, { name: 'max time', at: 'maxTime', stage: 3, opt: { when: 'finish' } }], ['raresult', 640, 118, { name: 'over (hidden)', at: 'finish', stage: 2, plus: 20, opt: { when: 'finish' } }], ...looks('raresult', 640, 118, { at: 'finish', stage: 2, opt: { when: 'always' } })], // prettier-ignore
  onstage: [['raonstage', 1200, 200, { name: 'now' }], ['raonstage', 1200, 200, { name: 'max time', at: 'maxTime' }], ['raonstage', 1200, 110, { name: 'strip', theme: 'grandprix', opt: { look: 'strip' } }], ...looks('raonstage', 1200, 200), ...every('raonstage', 300, 280, { show: 'one' })], // prettier-ignore
  rotation: [['rarotation', 640, 272, { name: 'slot 4' }], ['rarotation', 640, 210, { name: 'the call', at: 'change' }], ['rarotation', 640, 210, { name: 'the call', at: 'change', theme: 'endurance' }], ['rarotation', 1100, 340, { name: 'by stage', opt: { look: 'stages' } }], ...looks('rarotation', 640, 272), ['raslot', 420, 90, { name: 'slot' }], ...[1, 2, 3, 4, 5].map((stage): Case => ['rarunorder', 320, 240, { name: 'run order', stage }])], // prettier-ignore
  progress: [['raprogress', 420, 160, { name: 'night' }], ['raprogress', 420, 140, { name: 'car', opt: { what: 'car', stageFrom: 'follow' } }], ['raprogress', 420, 140, { name: 'words', opt: { what: 'words' } }], ...looks('raprogress', 420, 160), ['rabanner', 520, 80, {}], ['rabanner', 520, 80, { name: 'final', at: 'final' }], ['rastagebest', 480, 80, {}], ['rastamp', 480, 80, { opt: { beside: 'classes' } }], ['rastamp', 480, 80, { at: 'final', opt: { beside: 'words' } }], ['racar', 520, 80, {}], ['racar', 520, 80, { opt: { state: true } }], ['rastate', 480, 80, { at: 'finish', stage: 2 }], ['ranext', 480, 110, {}], ['ranext', 900, 60, { opt: { look: 'line' } }], ['rabuttons', 640, 130, {}], ...[1, 2, 3, 4, 5].map((stage): Case => ['rarow', 720, 66, { stage }]), ['rahallbuttons', 640, 170, {}]], // prettier-ignore
  matrix: [['ramatrix', 1300, 700, { name: 'overall' }], ['ramatrix', 1300, 700, { name: 'page 2', plus: 7 }], ['ramatrix', 1300, 520, { name: 'one class', opt: { cls: 'Classic' }, theme: 'heritage' }], ['ramatrix', 1300, 700, { name: 'final', at: 'final' }], ...looks('ramatrix', 1300, 700)], // prettier-ignore
  standings: [['rastandings', 640, 420, { name: 'overall' }], ['rastandings', 640, 420, { name: 'one class', opt: { cls: 'Modern' } }], ...looks('rastandings', 640, 420), ['raclasses', 760, 280, { name: 'side by side' }], ['raclasses', 420, 230, { name: 'cycling', theme: 'nightrace', opt: { look: 'cycle' } }], ...looks('raclasses', 760, 280), ['raleaders', 380, 460, {}], ['rafeed', 420, 460, { opt: { rows: 12 } }], ['rafeed', 1200, 60, { opt: { look: 'line' } }], ['rastageresults', 1100, 110, {}]], // prettier-ignore
  early: [['rastandings', 640, 420, { at: 'early' }], ['raclasses', 760, 280, { at: 'early' }], ['raclasses', 420, 230, { at: 'early', opt: { look: 'cycle' } }], ['raleaders', 380, 460, { at: 'early' }], ['raoverview', 400, 200, { at: 'early' }], ['raline', 960, 130, { at: 'early' }], ['rabattle', 480, 170, { at: 'early' }], ['rapodium', 600, 300, { at: 'early' }], ['ratimecard', 600, 370, { at: 'early', opt: { carNo: 7 } }], ['rawall', 960, 540, { at: 'early' }], ['ramatrix', 1300, 700, { at: 'early' }], ...looks('rastandings', 640, 420, { at: 'early' })], // prettier-ignore
  rows: ([[180, 85], [245, 195], [420, 230], [640, 640], [300, 640]] as [number, number][]).map(([w, h]): Case => ['leaderboard', w, h, { name: `${w} x ${h}` }]).concat([['leaderboard', 300, 200, { name: 'by class', opt: { classView: 'grouped' } }], ['leaderboard', 300, 200, { name: 'half size', opt: { scale: 50 } }], ['leaderboard', 300, 200, { name: 'fills the frame', opt: { fill: 'rows' } }], ['leaderboard', 300, 200, { name: 'one class', opt: { classId: 'Modern' } }], ['leaderboard', 300, 200, { name: 'early', at: 'early' }]]), // prettier-ignore
  timecard: [['ratimecard', 600, 370, { name: 'car 7', opt: { carNo: 7 } }], ['ratimecard', 600, 370, { name: 'car 2', theme: 'heritage', opt: { carNo: 2 } }], ['ratimecard', 600, 370, { name: 'car 9', opt: { carNo: 9 } }], ...looks('ratimecard', 600, 370, { opt: { carNo: 14 } })], // prettier-ignore
  podium: [['rapodium', 600, 300, { name: 'overall' }], ['rapodium', 600, 300, { name: 'class, final', at: 'final', opt: { what: 'class', cls: 'Classic' } }], ['rapodium', 600, 250, { name: 'winners', at: 'final', theme: 'grandprix', opt: { what: 'winners' } }], ...looks('rapodium', 600, 300, { at: 'final' })], // prettier-ignore
  awards: [
    ['raawards', 640, 330, { name: 'all' }],
    ['raawards', 640, 170, { name: 'one', theme: 'endurance', opt: { award: 1 } }],
    ...looks('raawards', 640, 330)
  ],
  champ: [
    ['rachamp', 640, 330, { name: 'after the final check', at: 'final' }],
    ['rachamp', 640, 330, { name: 'now' }],
    ...looks('rachamp', 640, 330, { at: 'final' })
  ],
  hardware: [
    ['rahardware', 900, 330, { name: 'the hall' }],
    ['rahardware', 420, 150, { name: 'one stage', stage: 5, opt: { show: 'one' } }],
    ...looks('rahardware', 900, 330)
  ],
  added: [...every('rastagecard', 360, 210), ['raline', 960, 130, {}], ['raline', 960, 130, { name: 'final', at: 'final', theme: 'grandprix' }], ['rabattle', 480, 170, {}], ['rabattle', 480, 170, { theme: 'heritage' }], ['raoverview', 400, 200, {}], ['racontrol', 480, 70, {}], ['racontrol', 480, 70, { at: 'maxTime' }], ['rawall', 960, 540, { name: 'between groups' }], ['rawall', 960, 540, { name: 'final', at: 'final' }]], // prettier-ignore
  practice: [['rapbests', 640, 80, { at: 'split', stage: 2 }], ['raruns', 420, 270, { at: 'split', stage: 2 }], ['raghost', 900, 90, { at: 'split', stage: 2 }], ['rasplitbar', 900, 100, { at: 'split', stage: 2, opt: { against: 'pb' } }]] // prettier-ignore
};
/** layout → [moment, the stage of the screen, the mockup's picture, texts that must be there] */
const PAGES: Record<string, [string, number | null, string, string[]]> = {
  'rally-stage-run': ['now', 4, 'layouts-n3', ['34.17', '12.10', '11.86', '47.66', '1:25.83', 'Pieter Jansen']],
  'rally-hall-control': ['now', null, 'layouts-n4', ['34.17', '12:04', '1:59.79', '+0.71', '74 of 110']],
  'rally-hall-overview': ['now', null, 'layouts-f-hall', ['34.17', '12:04', '1:59.79', '+0.71', '74 of 110', '49.12', '47.66']],
  'rally-stage-side': ['finish', 2, 'layouts-f-side', ['26.31', '8.42', '17.95', '+0.48', 'P2', 'Jeroen Bakker']],
  'rally-standings': ['now', null, 'layouts-f-classes', ['1:59.79', '+1:11.73', '+1:09.81', '3/5']],
  'rally-matrix': ['now', null, 'layouts-n5', ['41.86', '51.88', '34.17', '2:03.33', '+3.54']],
  'rally-rotation': ['now', null, 'layouts-n6', ['12:04', 'NOW · late 4 min', '21:00']],
  'rally-podium': ['final', null, 'layouts-n7', ['3:08.12', '+0.16', 'Mila Bos', 'Noor Peters']],
  'rally-practice': ['split', 2, 'layouts-n8', ['26.12', '26.40', '25.61', '+0.28']]
};

const timer = setTimeout(() => app.exit(2), 280000);
app.whenReady().then(async () => {
  const errors: string[] = [],
    win = new BrowserWindow({ width: 1600, height: 1000, show: false, webPreferences: { offscreen: true, backgroundThrottling: false } });
  win.webContents.on('console-message', (e: Electron.Event & { level?: string; message?: string }) => {
    if (e.level === 'error') errors.push(String(e.message));
  });
  const run = (code: string) => win.webContents.executeJavaScript(`(async()=>{${code}})()`);
  const shot = async (name: string) => {
    const [w, h] = await run('await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));return [innerWidth,Math.ceil(document.querySelector("main").getBoundingClientRect().bottom+18)]'); // prettier-ignore
    const s = await win.webContents.debugger.sendCommand('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: w, height: h, scale: 1 } }); // prettier-ignore
    fs.writeFileSync(path.join(out, name + '.png'), Buffer.from(s.data, 'base64'));
  };
  // what is wrong with a page: a widget that does not fit, a text that runs out of its widget
  const CHECK = `const bad=[];for(const n of canvases)for(const x of n){const b=x.val.firstElementChild;if(x.el.classList.contains('wf-crowded')||x.error)bad.push(n.name+'/'+x.w.type+' '+JSON.stringify(x.w.opt)+' does not fit');
    if(b&&(b.scrollHeight>b.clientHeight+1||b.scrollWidth>b.clientWidth+1))bad.push(n.name+'/'+x.w.type+' '+JSON.stringify(x.w.opt)+(x.w.theme||'')+' runs out '+[b.scrollWidth,b.clientWidth,b.scrollHeight,b.clientHeight])}
    if(document.documentElement.scrollWidth>innerWidth+1)bad.push('the page is wider than the window');return bad;`;
  try {
    await win.loadFile(page);
    win.webContents.debugger.attach('1.3');
    await run('await document.fonts.ready;');
    assert.deepEqual(errors, [], 'the scripts load');
    const problems: string[] = [];
    // how long each widget of a ready-made layout is measured for its letter size when the layout appears on a screen of 1920 x 1080 (three looks, the best)
    if (!only || only === 'measure') {
      win.setContentSize(1920, 1080);
      const slow: { id: string; type: string; ms: number; tries: number }[] = await run(`const all=[];
        for(const [id,at,stage] of ${JSON.stringify(Object.entries(PAGES).map(([id, p]) => [id, p[0], p[1]]))}){
          const f=frameOf(at),l=RallyLayouts.get(id),best=new Map();
          for(let look=0;look<4;look++){
            canvases.forEach(n=>n.dispose());canvases=[];const m=document.querySelector('main');m.innerHTML='<div class="canvas live" style="width:'+(1880-look*8)+'px"></div>';
            const fit=RallyWidgets.fit;RallyWidgets.fit=()=>true;
            show(m.firstChild,l,{rally:f.frame,nowUs:f.nowUs,rallyScreen:{...StageBinding.screen(stage),classId:null},layout:l});await document.fonts.ready;
            m.firstChild.style.width=(1880-look*8)+'px';void m.offsetHeight;RallyWidgets.fit=fit;
            for(const [i,x] of canvases[0].entries()){const host=x.val,box=host.querySelector(':scope > .rw');if(!box)continue;
              const obs=new MutationObserver(()=>{});obs.observe(box,{attributes:true,attributeFilter:['style']});
              const t0=performance.now();RallyWidgets.fit(host,x.w);const ms=performance.now()-t0,tries=obs.takeRecords().length;obs.disconnect();
              const k=i+' '+x.w.type,b=best.get(k);if(!b||ms<b.ms)best.set(k,{id,type:x.w.type,ms:Math.round(ms*10)/10,tries});}
            await new Promise(r=>setTimeout(r,30));}
          all.push(...best.values());}
        return all.sort((a,b)=>b.ms-a.ms);`);
      console.log('MEASURE', slow.slice(0, 12).map(x => `${x.id} ${x.type} ${x.ms} ms (${x.tries})`).join(' | ')); // prettier-ignore
      assert.ok(slow[0].ms < 50, 'no widget of a ready-made layout is measured for 50 ms');
    }
    for (const width of [1600, 900])
      for (const theme of ['dark', 'light']) {
        win.setContentSize(width, 1000);
        await run(`document.documentElement.dataset.theme='${theme}';`);
        for (const [name, cases] of Object.entries(SHEETS)) {
          if (only && !name.includes(only)) continue;
          await run(`canvases.forEach(n=>n.dispose());canvases=[];const m=document.querySelector('main');m.innerHTML='<h2>${name}</h2><div class="g"></div>';
            for(const [t,w,h,o] of ${JSON.stringify(cases)}){put(m.lastChild,t,w,h,o)}await document.fonts.ready;repaint();`); // prettier-ignore
          await wait(150);
          problems.push(...(await run(CHECK)).map((x: string) => `${name} ${width} ${theme}: ${x}`));
          await shot(`w-${name}-${width}-${theme}`);
        }
        for (const [id, [at, stage, , texts]] of Object.entries(PAGES)) {
          if (only && !id.includes(only)) continue;
          await run(`canvases.forEach(n=>n.dispose());canvases=[];const m=document.querySelector('main');m.innerHTML='<div class="canvas live"></div>';
            const f=frameOf('${at}'),l=RallyLayouts.get('${id}');
            show(m.firstChild,l,{rally:f.frame,nowUs:f.nowUs+${id === 'rally-standings' ? 15000000 : 0},rallyScreen:{...StageBinding.screen(${stage}),classId:null},layout:l,commands:true});await document.fonts.ready;repaint();`); // prettier-ignore
          await wait(150);
          problems.push(...(await run(CHECK)).map((x: string) => `${id} ${width} ${theme}: ${x}`));
          const text: string = await run('return document.querySelector("main").textContent;');
          for (const t of texts) if (!text.includes(t)) problems.push(`${id}: "${t}" is not on the screen`);
          await shot(`l-${id}-${width}-${theme}`);
        }
      }
    if (problems.length || errors.length) {
      console.error([...new Set(problems)].join('\n'), [...new Set(errors)].join('\n'));
      throw new Error(`${problems.length} problems, ${errors.length} errors`);
    }
    // a driving clock: only its text is patched (0.58 s: the third red light of Stage 5, a new drawing, comes at 0.6 s)
    const moved = await run(`canvases.forEach(n=>n.dispose());canvases=[];const m=document.querySelector('main');m.innerHTML='<div class="canvas live"></div>';
      const f=frameOf('now'),l=RallyLayouts.get('rally-hall-overview'),S={rally:f.frame,nowUs:f.nowUs,rallyScreen:{...StageBinding.screen(null),classId:null},layout:l};show(m.firstChild,l,S);
      const n=canvases[0],seen=[];new MutationObserver(r=>r.forEach(x=>seen.push([x.type,x.addedNodes.length&&x.addedNodes[0].nodeType,x.attributeName,x.target.className]))).observe(m.firstChild,{childList:true,subtree:true,attributes:true,characterData:true});
      const t0=performance.now();for(let i=1;i<=35;i++){n.S.nowUs=f.nowUs+i*16667;n.update(n.S)}const ms=(performance.now()-t0)/35;await new Promise(r=>setTimeout(r,50));
      return {ms,elements:seen.filter(x=>x[0]==='childList'&&x[1]===1).length,attrs:[...new Set(seen.map(x=>x[2]).filter(Boolean))],who:[...new Set(seen.filter(x=>x[2]==='class').map(x=>x[3]))],text:m.textContent.includes('34.75')};`); // prettier-ignore
    if (!only) {
      console.log('one paint of the Hall Overview while a car drives: ' + moved.ms.toFixed(2) + ' ms');
      assert.deepEqual([moved.elements, moved.text], [0, true], 'no element is built while a car drives');
      assert.deepEqual([moved.attrs, moved.who], [['style'], []], 'only the bar moves');
      assert.ok(moved.ms < 4, 'a paint is quick');
    }
    // the mockups beside them
    const pics = fs.readdirSync(path.join(out, 'mockups')).filter((f: string) => f.endsWith('.png'));
    const WITH: Record<string, string[]> = { clock: ['clock'], maxt: ['maxt'], lights: ['lights'], time: ['rst'], splits: ['splits'], prov: ['prov'], info: ['info'], result: ['rr'], onstage: ['osn'], rotation: ['rot'], progress: ['prog'], matrix: ['mx'], standings: ['cs'], timecard: ['tc'], podium: ['pod'], awards: ['aw'], champ: ['ch'], hardware: ['hw'] }; // prettier-ignore
    const pair = (title: string, app: string, m: string[]) => `<h2>${title}</h2><div class="p"><div>${['1600-dark', '1600-light', '900-dark', '900-light'].map(v => `<a href="${app}-${v}.png"><img src="${app}-${v}.png"></a>`).join('')}</div><div>${m.filter(x => pics.includes(x + '.png')).map(x => `<img src="mockups/${x}.png">`).join('')}</div></div>`; // prettier-ignore
    fs.writeFileSync(path.join(out, 'index.html'), `<!DOCTYPE html><meta charset="utf-8"><title>WP5: Rally widgets and layouts beside the mockups</title><style>body{background:#14171c;color:#eee;font:14px sans-serif;margin:20px}.p{display:grid;grid-template-columns:1fr 1fr;gap:16px}img{max-width:100%;display:block;margin-bottom:8px}</style><h1>App (left) and mockup (right)</h1>${Object.entries(PAGES).map(([id, p]) => pair(id, 'l-' + id, [p[2]])).join('')}${Object.keys(SHEETS).map(n => pair(n, 'w-' + n, (WITH[n] || []).map(x => 'widgets-' + x))).join('')}`); // prettier-ignore
    void mock;
    console.log('RALLY WIDGETS PASS: ' + out);
    clearTimeout(timer);
    app.exit(0);
  } catch (error) {
    console.error(error, errors.slice(0, 5));
    app.exit(1);
  }
});
