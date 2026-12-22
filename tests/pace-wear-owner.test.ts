'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Tw=require('../renderer/tyrewear'),Engine=require('../renderer/engine');
const close=(a: number,b: number)=>assert(Math.abs(a-b)<.00001,`${a} != ${b}`);
function race({thermal=false}={}){
 const record={paceWear:'on',paceStrength:'strong',effect:'off',zero:'none',setsMode:'none',tempOn:thermal?'on':'off',tyres:{M:{wear:2}}};
 const tyre=Tw.clean(record,{laneLen:[20]});
 assert.equal(record.paceWear,'on','cleaning leaves saved setups untouched');
 const e=Engine.createRace({type:'race',laps:100,skipFirst:false,entries:[{lane:0,driverName:'A',tyre:'M'}],tyrewear:tyre});e.start(0);e.cars[0].started=true;return e;
}
test('a lap wears the tyre by its base wear, whatever its time and whatever the obsolete pace settings say',()=>{
 for(const ms of [8000,12000]){const e=race(),c=e.cars[0],base=Tw.wearPerLap(e.cfg.tyrewear,c.tyre,'dry',20);e.cross(0,ms);close(100-c.twLife,base);assert.equal(c.laps[0],ms);}
});
test('the temperature penalty is multiplied once',()=>{
 const e=race({thermal:true}),c=e.cars[0],base=Tw.wearPerLap(e.cfg.tyrewear,c.tyre,'dry',20);e.cross(0,8000);
 assert(c.twTempWear>=1);close(100-c.twLife,base*c.twTempWear);
});
test('schema offers no pace control',()=>{
 const s=require('../schema').tyrewearsystems;
 assert(s);assert(!s.fields.some((f: SF.SchemaFieldDef)=>['paceWear','paceStrength'].includes(f.key)));assert(!s.groups.some((g: { id: string })=>g.id==='pace'));
});
