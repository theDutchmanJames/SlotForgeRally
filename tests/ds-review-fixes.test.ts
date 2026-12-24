'use strict';
// DS-300 test-rig findings: captures name the port, and closing does not flood the log.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const H=require('../renderer/hardware');
const src=(f: string)=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
test('saved DS captures name the port that was picked, and DS control lines are polled slowly when nobody looks',()=>{
  assert.equal(H.describe('serial',{portName:'COM10 · Port CNCA0'}),'COM10 · Port CNCA0');
  assert.equal(H.describe('serial',{}),'COM port');
  assert(/Port: COM10/.test(H.dsCapture({type:'ds300',info:{portName:'COM10'},when:new Date(0)},[])));
  assert(src('renderer/dsui.js').includes("setTimeout(tick, document.getElementById('ds-log') ? 100 : 1000)"));
});

test('requests after closing has begun are refused quietly, with the same error for the caller',async()=>{
  assert(require('./source.cjs').has(src('main/main.js'),'if(appWork.closing)return{__sfAppClosing:true};')&&require('./source.cjs').has(src('main/main.js'),'return appWork.run(()=>handler(...args));')); // (2.3.1: the same check, with an optional trace of how long a request takes)
  // (audit 2026-11: the write counter that call keeps is lifted with it)
  const pre=src('main/preload.js'),from=pre.indexOf('const WRITES'),line=pre.slice(from,pre.indexOf('\n};',pre.indexOf('const call = '))+3); // the whole declaration, however many lines
  const invoke: { value: unknown }={value:null};const call=new Function('ipcRenderer',line+'\nreturn call;')({invoke:async()=>invoke.value});
  invoke.value={__sfAppClosing:true};await assert.rejects(call('db:list'),(e: NodeJS.ErrnoException)=>e.code==='APP_CLOSING'&&/SlotForge Rally is closing/.test(e.message));
  invoke.value=[1,2];assert.deepEqual(await call('db:list'),[1,2]);
});
