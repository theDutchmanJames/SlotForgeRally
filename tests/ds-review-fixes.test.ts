'use strict';
// DS-300 test-rig findings: connected-but-unused timing hardware is warned about, captures name the port, and closing does not flood the log.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const H=require('../renderer/hardware');
const src=(f: string)=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
test('connected timing hardware that is not in use is named',()=>{
  const app=src('renderer/app.js'),start=app.indexOf('const TIMING_NAMES'),end=app.indexOf('function renderHardwareArea');
  const ctx: any={Hardware:H,state:{settings:{timingHw:'trackmate'}},DsTiming:{link:{connected:true}},Trackmate:{link:{connected:false}}}; // any: sandbox value (the context of the page's code: the script puts u and t on it)
  vm.createContext(ctx);vm.runInContext(app.slice(start,end)+';this.u=unusedTimingConnected;this.t=unusedTimingText;',ctx);
  assert.deepEqual(JSON.parse(JSON.stringify(ctx.u())),['ds']);assert(/DS Electronics is connected but not the timing hardware in use \(Trackmate Interface\), so its laps are not counted/.test(ctx.t()));
  ctx.state.settings.stageSources={a:{device:'ds',roles:[]}};assert.equal(ctx.u().length,0,'(SlotForge Rally) not one that times a stage');delete ctx.state.settings.stageSources;
  ctx.state.settings.timingHw='ds';assert.equal(ctx.u().length,0);assert.equal(ctx.t(),'');
});

test('saved DS captures name the port that was picked, and DS control lines are polled slowly when nobody looks',()=>{
  assert.equal(H.describe('serial',{portName:'COM10 · Port CNCA0'}),'COM10 · Port CNCA0');
  assert.equal(H.describe('serial',{}),'COM port');
  assert(/Port: COM10/.test(H.dsCapture({type:'ds300',info:{portName:'COM10'},when:new Date(0)},[])));
  assert(src('renderer/dsui.js').includes("setTimeout(tick, document.getElementById('ds-log') ? 100 : 1000)"));
});

test('requests after closing has begun are refused quietly, with the same error for the caller',async()=>{
  assert(require('./source.cjs').has(src('main.js'),'if(appWork.closing)return{__sfAppClosing:true};')&&require('./source.cjs').has(src('main.js'),'return appWork.run(()=>handler(...args));')); // (2.3.1: the same check, with an optional trace of how long a request takes)
  // (audit 2026-11: the write counter that call keeps is lifted with it)
  const pre=src('preload.js'),from=pre.indexOf('const WRITES'),line=pre.slice(from,pre.indexOf('\n};',pre.indexOf('const call = '))+3); // the whole declaration, however many lines
  const invoke: { value: unknown }={value:null};const call=new Function('ipcRenderer',line+'\nreturn call;')({invoke:async()=>invoke.value});
  invoke.value={__sfAppClosing:true};await assert.rejects(call('db:list'),(e: NodeJS.ErrnoException)=>e.code==='APP_CLOSING'&&/SlotForge Rally is closing/.test(e.message));
  invoke.value=[1,2];assert.deepEqual(await call('db:list'),[1,2]);
});
