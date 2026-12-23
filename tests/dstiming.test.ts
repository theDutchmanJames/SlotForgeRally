const {test}=require('node:test'),assert=require('node:assert/strict');
const DS=require('../renderer/dstiming'),P=require('../renderer/dsprotocol');
/** What a test DS packet is made of (packet() below builds the bytes of one). */
interface DsTestPacket { lane?: number; n?: number; ticks?: number; marker?: boolean; model?: string; control?: number }
function packet({lane=1,n=1,ticks=50000,marker=false,model='ds300',control}: DsTestPacket={}) {
  const b=Buffer.alloc(21);b[0]=224;b[1]=n%256;b[2]=21;b[20]=235;
  b[7]=control===undefined?27:0;b[8]=control||0;b[10]=model==='ds200'?lane:128>>(lane-1);
  const bcd=(n: number)=>(Math.floor(n/10)<<4)|(n%10);
  b[11]=bcd(Math.floor(n/100));b[12]=bcd(n%100);
  if(marker)b.set([0,170,171,170,170],13);
  else {let seconds=Math.floor(ticks/10000);b[13]=bcd(Math.floor(seconds/3600));b[14]=bcd(Math.floor(seconds/60)%60);b[15]=bcd(seconds%60);b[16]=bcd(Math.floor(ticks%10000/100));b[17]=bcd(ticks%100);}
  b[18]=P.checksum(b);return b;
}
function harness(model='ds300'){
  const link=DS.createLink({now:()=>7}),got: Record<string,unknown>[]=[];link.setConnected(true,model);link.on((e: Record<string,unknown>)=>got.push(e));return {link,got};
}
test('noise, malformed packets and unsupported types never reach a listener; a good packet does, with the moment it came',()=>{
 const h=harness(),bad=packet();bad[18]^=255;h.link.feed(bad);h.link.feed(Buffer.from([1,2,3]));assert.equal(h.got.length,0);
 h.link.feed(packet({n:2,ticks:52345}));assert.deepEqual([h.got.length,h.got[0].kind,h.got[0].lane,h.got[0].counter,h.got[0].timeTicks,h.got[0].at,h.link.packets],[1,'lap',1,2,52345,7,1]);
 for(const model of ['ds0045','unknown']){h.link.setConnected(true,model);assert(!h.link.connected);assert.equal(h.link.feed(packet()).length,0);}
});
test('a packet that comes in two parts is one packet; a new connection throws a half one away',()=>{
 const h=harness(),b=packet({n:2});h.link.feed(b.subarray(0,12));h.link.feed(b.subarray(12));assert.equal(h.got.length,1);
 h.link.feed(b.subarray(0,12));h.link.setConnected(true,'ds300');h.link.feed(b.subarray(12));assert.equal(h.got.length,1);
});
test('one failed status observer cannot prevent remaining observers or disconnect cleanup',()=>{
 const errors: string[]=[],link=DS.createLink({onError:(e: Error)=>errors.push(e.message)}),changes: boolean[]=[];
 link.onStatus(()=>{throw Error('display failed');});link.onStatus((on: boolean)=>changes.push(on));
 assert.doesNotThrow(()=>link.setConnected(true,'ds200'));assert.doesNotThrow(()=>link.setConnected(false));
 assert.deepEqual(changes,[true,false]);assert.deepEqual(errors,['display failed','display failed']);
});
test('DS-030, DS-200b and DS-300 RC are supported with their lane counts',()=>{
 assert.deepEqual(['ds030','ds200','ds200b','ds300','ds300rc','ds0045'].map(m=>[DS.supported(m),DS.lanes(m)]),[[true,4],[true,2],[true,2],[true,8],[true,8],[false,0]]);
});
test('DS-030 laps reach the listeners with the box time',()=>{
 const Sim=require('../renderer/dssim.js');
 const link=DS.createLink({now:()=>t});let t=0;link.setConnected(true,'ds030');
 const e:any[]=[];link.on((x:any)=>e.push(x));
 link.feed(Sim.ds030({model:'ds030',lane:2,marker:true}));
 link.feed(Sim.ds030({model:'ds030',lane:2,ms:5234.5}));
 link.feed(Uint8Array.from([0xa3]));
 assert.deepEqual(e.map(x=>[x.kind,x.lane,x.timeTicks,x.counter??null,x.action]),[['first-crossing-marker',2,null,null,undefined],['lap',2,52345,null,undefined],['control',undefined,undefined,null,'pause']]);
});
