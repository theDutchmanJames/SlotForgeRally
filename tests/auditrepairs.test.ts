// Behavioural regressions from the October code/integration audit.
const assert = require('assert/strict'), fs = require('fs'), os = require('os'), path = require('path');
const E = require('../renderer/engine'), Tw = require('../renderer/tyrewear');
const Results = require('../renderer/resultsview'), Review = require('../renderer/review'), DB = require('../db');
global.RaceEngine=E;global.Stats=require('../renderer/stats');(global as { Icons?: unknown }).Icons=require('../renderer/icons');
(global as { esc?: unknown }).esc=(s: string | null | undefined)=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'} as Record<string, string>)[c]);
let groups = 0;
const test = (name: string, fn: () => void) => { fn(); groups++; console.log('ok ' + name); };
const config = () => ({ type: 'race', laps: 100, entries: [{ lane: 0, driverName: 'Alex', tyre: 'S' }],
  fuel: { on: true, tank: 100, perLap: 1, rate: 5 }, tyrewear: Tw.clean({ effect: 'off' }), penalty: { on: true, everyPoints: 5, seconds: 5 } });
const make = () => { const r = E.createRace(config()); r.start(0); r.cars[0].started = true; return r; };
const drive = (r: SF.Race, times: number[]) => { let at = r.cars[0].last; times.forEach((dt: number) => r.cross(0, at += dt)); return at; };
const near = (a: number, b: number) => assert(Math.abs(a - b) < .00001, `${a} != ${b}`);

test('live corrections change future consumption, never rewrite consumed fuel or wear', () => {
  const r = make(), at = drive(r, [10000,10000,10000,6000,6000,6000]), c = r.cars[0], fuel = c.fuel, life = c.twLife;
  [0,1,2].forEach(n => r.setInvalid(0,n,true));
  assert.equal(c.fuel,fuel); assert.equal(c.twLife,life); assert.equal(c.best,6000);
  r.cross(0,at+6000); near(fuel-c.fuel,1); assert(life-c.twLife>0);
  const left=c.fuel, worn=c.twLife; r.setInvalid(0,0,false); r.removeLap(0,0,false); r.removeLap(0,0,true);
  assert.equal(c.laps.length,6); assert.equal(c.fuel,left); assert.equal(c.twLife,worn);
});
test('lifespan survives cleaning and database roundtrip', () => {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sf-audit-'));
  try { const db=new DB(path.join(dir,'db.json'));
    for(const unit of ['lap','distance']) for(const life of [unit==='distance'?100:60,600,800,1000]){
      const wear=Tw.wearForLife(unit,'m',life), tyres=Tw.cleanTyres({S:{wear}});
      const saved=db.add('tyrewearsystems',{name:'Life '+life,unit,tyres});
      const reopened=new DB(db.file).list('tyrewearsystems').find((x: { id: string })=>x.id===saved.id);
      const actual=Tw.lifeForWear(unit,'m',Tw.clean(reopened).tyres.S.wear);
      assert(Math.abs(actual-life)/life<.00001,`${unit} ${life} became ${actual}`);
    }
  } finally { fs.rmSync(dir,{recursive:true,force:true}); }
});
test('results count unique exclusions and keep unavailable points unavailable', () => {
  const r=make();drive(r,[10000]);r.setInvalid(0,0,true);r.removeLap(0,0,false);r.stop(10001);
  assert.equal(Results.value(r,r.cars[0],'invalid'),1);assert.match(Review.finishHtml(r,{}),/1 lap marked/);
  global.RaceEngine=E;global.Stats=require('../renderer/stats');
  const html=Results.html(r,{summary:['champpoints','none','none','none'],comparison:'none'});
  assert.match(html,/Championship points<\/span><strong>–<\/strong>/);
});
test('starting rules are immutable copies and survive checkpoint and session persistence', () => {
  const cfg=config(),r=E.createRace(cfg),original=r.rulesSnapshot();cfg.penalty.seconds=9;
  const first=r.rulesSnapshot();assert.equal(first.config.penalty.seconds,5);assert(!('entries' in first.config));
  first.config.penalty.seconds=1;assert.deepEqual(r.rulesSnapshot(),original);
  r.start(0);const restored=E.createRace(cfg);restored.restore(r.snapshot(100));assert.deepEqual(restored.rulesSnapshot(),original);
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sf-rules-'));
  try { const db=new DB(path.join(dir,'db.json'));db.saveSession({rulesSnapshot:original,heatResults:[{heat:1,rulesSnapshot:original}]},[]);
    const result=new DB(db.file).list('sessions')[0];assert.deepEqual(result.rulesSnapshot,original);assert.deepEqual(result.heatResults[0].rulesSnapshot,original);
  } finally {fs.rmSync(dir,{recursive:true,force:true});}
});
test('comparison bars preserve real proportions instead of exaggerating small differences',()=>{
  const r=E.createRace({type:'race',laps:10,entries:[{lane:0,driverName:'A'},{lane:1,driverName:'B'}]});r.start(0);r.cross(0,9644);r.cross(1,9851);r.stop(10000);
  const html=Results.html(r,{comparison:'average'}),bars=[...html.matchAll(/<b style="width:([\d.]+)%;margin-left:0%;background/g)].map(m=>Number(m[1]));
  assert.equal(bars.length,2);near(bars[0],9644/9851*100);assert.equal(bars[1],100);
});
console.log(`${groups} AUDIT REPAIR GROUPS PASSED`);
