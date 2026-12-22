const assert=require('node:assert/strict');
/** A line of the Recent Events widget as P.recent returns it (renderer/eventwidgets.ts; SF.EventWidgetRow is a renderer type). */
interface EventRow {
 lane: number;
 name: string;
 category: string;
 title: string;
 detail: string;
 raceMs?: number | null;
}
const P=require('../renderer/eventwidgets'),W=require('../renderer/widgets'),T=require('../renderer/timing'),E=require('../renderer/engine'),D=require('../renderer/damage'),Tw=require('../renderer/tyrewear'),Share=require('../renderer/liveshare'),Preview=require('../renderer/widgetpreview');
let groups=0;const test=(name: string,fn: () => void)=>{fn();groups++;console.log('ok '+name);};
const entries=[{lane:0,driverId:'a',driverName:'Alex'},{lane:1,driverId:'b',driverName:'Sam'}];
const fuel={on:true,tank:100,perLap:10,rate:20,pitHold:1000,empty:'warn'};
const create=(extra?: Record<string, unknown>)=>{const e=E.createRace({type:'timed',duration:60,firstLap:'count',minLap:100,entries,fuel,damage:D.clean(D.defaults()),penalty:{on:true,perPoint:5},tyrewear:Tw.clean({}),...extra});e.start(0);return e;};
const context=(eng: SF.Race,now=20000)=>({raceId:'pit-widget-test',eng,now,phase:eng.status,setup:{sessionType:'timed'},layout:{widgets:[],laneColors:[]},track:{},lanes:2,base:{personal:new Map(),track:Infinity},flash:new Map(),bestBy:new Map(),bestAll:Infinity});
const shared=(e: SF.Race,now?: number)=>Share.makeShared(context(e,now));
const read=(e: SF.Race,opt={},now=20000)=>P.content(shared(e,now),opt).html;
test('the widget is race-wide, sits in the Race folder and has a production preview',()=>{
 assert.deepEqual([...P.TYPES],['recentevents']);
 for(const type of P.TYPES){const d=W.def(type);assert.equal(d.group,'Race');assert.equal(d.perLane,false);assert.equal(d.layout,'events');assert(Preview.content({type}).html.includes('pcw-row'));assert(d.options.some((o: SF.WidgetOptionSpec)=>o.key==='lanes'));}
});
test('refuelling, new tyres and a served penalty are in the history',()=>{
 const e=create();e.cars[0].fuel=12;e.cars[0].twLife=5;e.cars[0].pending.push({kind:'stopgo',name:'Stop & go',seconds:1});e.tick(1000);
 e.block(0,2000);e.tick(3000);e.tick(12000);e.unblock(0,13000);
 const h=P.recent(shared(e,13000)).rows;assert(h.some((r: EventRow)=>r.category==='fuel'));assert(h.some((r: EventRow)=>r.title==='New tyres fitted'));assert(h.some((r: EventRow)=>r.title==='Penalty served'));
});
test('a completed repair is in the history',()=>{
 const e=create();e.addDamage(0,3,1000);
 e.block(0,2000);e.tick(3000);e.tick(20000);assert.equal(e.cars[0].dmg,0);
 assert(read(e).includes('Damage repaired'));
});
test('fuel warnings are recorded once per transition with audio and widgets absent',()=>{
 const e=create({damage:undefined,tyrewear:undefined});for(let n=1;n<=8;n++)e.cross(0,n*1000);
 assert.equal(e.events.filter((x: SF.RaceEvent)=>x.type==='fuelwarning').length,1);for(let n=0;n<40;n++)e.tick(8000+n);
 assert.equal(e.events.filter((x: SF.RaceEvent)=>x.type==='fuelwarning').length,1);e.cross(0,9000);assert.equal(e.events.filter((x: SF.RaceEvent)=>x.type==='fuelwarning').length,2);
 const restored=E.createRace(e.cfg);assert(restored.restore(e.snapshot(9000)));restored.tick(9000);assert.equal(restored.events.filter((x: SF.RaceEvent)=>x.type==='fuelwarning').length,2);
 e.block(0,10000);e.tick(11000);e.tick(15000);assert(e.events.some((x: SF.RaceEvent)=>x.type==='fuelrecovered'));
 assert.equal(P.describe({type:'fuelrecovered',level:1,percent:15})[1],'Fuel level improving');assert.equal(P.describe({type:'fuelrecovered',level:0,percent:50})[1],'Fuel warning cleared');
});
test('flag records and timestamps remain accurate across yellow, red, resume, snapshots and driver changes',()=>{
 const e=create();e.setFlag('yellow',10000);e.setFlag('yellow',11000);e.setFlag('red',12000);e.resume(62000);e.addDamage(0,3,65000);
 const flags=e.events.filter((x: SF.RaceEvent)=>x.type==='raceflag');assert.deepEqual(flags.map((x: SF.RaceEvent)=>x.flag),['yellow','','red','']);assert.deepEqual(flags.map((x: SF.RaceEvent)=>x.raceMs),[10000,11000,12000,12000]);
 const damage=e.events.find((x: SF.RaceEvent)=>x.type==='damage');assert.equal(damage.raceMs,15000);e.cars[0].driverName='Replacement';assert(P.recent(shared(e,65000)).rows.some((x: EventRow)=>x.name==='Alex'&&x.category==='damage'));
 const restored=E.createRace(e.cfg);assert(restored.restore(e.snapshot(65000)));assert.deepEqual(P.recent(shared(restored,65000)).rows,P.recent(shared(e,65000)).rows);
});
test('track calls create one flag edge, also when the lane calls again',()=>{
 const e=create();e.call(0,1000);e.call(0,1100);assert.equal(e.events.filter((x: SF.RaceEvent)=>x.type==='raceflag').length,1);
 e.resolveCall(e.calls[0].id,'dismiss',2000);assert.equal(e.calls[0].open,false);
});
test('recent filters are independent; global flags remain visible with a lane selected',()=>{
 const e=create();e.addDamage(0,3,1000);e.addDamage(1,3,2000);e.setFlag('yellow',3000);const S=shared(e);
 const lane=P.recent(S,{lanes:'0'}).rows;assert(lane.some((x: EventRow)=>x.lane===-1));assert(!lane.some((x: EventRow)=>x.lane===1));assert(!P.recent(S,{showflags:false}).rows.some((x: EventRow)=>x.category==='flags'));
 assert(!P.recent(S,{showdamage:false}).rows.some((x: EventRow)=>x.category==='damage'));assert(P.recent(S).rows.some((x: EventRow)=>x.category==='damage'));
});
test('main and serialized second-screen widgets match without mutating race state',()=>{
 const e=create();e.cars[0].fuel=12;e.addDamage(1,3,1000);e.tick(2000);e.setFlag('yellow',3000);const ctx=context(e,4000),v=Share.viewer();
 v.feedStatic(JSON.parse(JSON.stringify(Share.packStatic(ctx))));v.feedDynamic(JSON.parse(JSON.stringify(Share.packDynamic(ctx))),9000);
 const before=JSON.stringify(e.snapshot(4000));for(const type of P.TYPES)for(const opt of [{},{lanes:'0',showdamage:false},{timestamps:false,details:false,laneLabels:false}])assert.equal(T.content({type,opt},Share.makeShared(ctx)).html,T.content({type,opt},v.shared(9000)).html);
 assert.equal(JSON.stringify(e.snapshot(4000)),before);
});
test('history is bounded, ordered newest first and resets when an engine or restored journal changes',()=>{
 const e=create();for(let i=0;i<12000;i++)e.events.push({type:'penalty',car:0,raceMs:i,points:i,driverName:'Alex',lane:0});
 assert.equal(P.recent(shared(e),{maxItems:20}).rows.length,20);assert.equal(P.recent(shared(e)).total,50);assert.equal(P.recent(shared(e)).rows[0].raceMs,11999);
 e.events.push({type:'pitstart',car:1,raceMs:12000});assert.equal(P.recent(shared(e)).rows[0].title,'Entered the pits');e.events=[];assert.equal(P.recent(shared(e)).rows.length,0);assert.equal(P.recent(shared(create())).rows.length,0);
});
test('untrusted labels are escaped; malformed limits are bounded and legacy times are explicitly unavailable',()=>{
 const e=create();e.events.push({type:'assigned',car:0,name:'<img src=x onerror=evil()>',driverName:'<script>',raceMs:0});
 const h=read(e,{maxItems:-5});assert(h.includes('&lt;script&gt;'));assert(!h.includes('<img'));assert(h.includes('00:00'));
 e.events.push({type:'pitstart',car:0,t:1234});assert(read(e).includes('<time>—</time>'));assert.equal(P.clock(3600000),'60:00');assert.equal(P.clock(NaN),'—');
 e.events.push(null,{type:'pitstart',car:0,raceMs:10000},{type:'pitend',car:0,raceMs:9000});assert.equal(P.recent(shared(e)).rows[0].raceMs,10000);
});
const Wx=require('../renderer/weather');
const parity=(e: SF.Race,now: number)=>{
 const ctx=context(e,now),v=Share.viewer(),before=JSON.stringify(e.snapshot(now));
 v.feedStatic(JSON.parse(JSON.stringify(Share.packStatic(ctx))));v.feedDynamic(JSON.parse(JSON.stringify(Share.packDynamic(ctx))),90000);
 for(const type of P.TYPES)assert.equal(T.content({type},Share.makeShared(ctx)).html,T.content({type},v.shared(90000)).html,type+' display parity');
 assert.equal(JSON.stringify(e.snapshot(now)),before,'rendering must be read-only');
};
test('a change of the weather and its tyres are in the history, also without a Tyre Wear System',()=>{
 const e=create({tyrewear:null,weather:Wx.clean({startMode:'manual'})});e.wxSet('wet',1000);parity(e,1000);
 e.block(0,2000);e.tick(3000);
 const rows=P.recent(shared(e,3000),{maxItems:20}).rows;assert(rows.some((r: EventRow)=>r.category==='weather'));assert(rows.some((r: EventRow)=>r.title==='Weather tyres fitted'));parity(e,3000);
});
test('yellow pace infractions use frozen journal metadata',()=>{
 const e=create({yellow:{target:2000,points:1}});e.setFlag('yellow',500);e.cross(0,1000);e.cross(0,2000);
 const event=e.events.find((x: SF.RaceEvent)=>x.type==='yellowfast');assert(event);assert.equal(event.raceMs,2000);assert.equal(event.driverName,'Alex');
 assert(P.recent(shared(e,2000)).rows.some((r: EventRow)=>r.title==='Too fast under yellow'));
 parity(e,3000);
});
test('refuelling between timer ticks clears the warning',()=>{
 const e=create({tyrewear:null,damage:null});e.cars[0].fuel=15;e.tick(1000);e.block(0,2000);e.tick(3000);
 e.unblock(0,8000);assert(e.events.some((x: SF.RaceEvent)=>x.type==='fuelrecovered'&&x.raceMs===8000));
});
test('Fuel Bar refuses invalid readings instead of emitting NaN or Infinity styles',()=>{
 for(const [fuel,tank]of [[NaN,100],[Infinity,100],[10,Infinity],[10,NaN],[10,0],[null,100]])assert.equal(W.fuelHtml(fuel,tank,{mode:'bar'}),'–');
});
test('a compound change with fresh life is one history row, and unavailable tyres name the requested set',()=>{
 const e=create();e.twQueue(0,'H',1000);e.block(0,2000);e.tick(3000);e.tick(20000);
 const rows=P.recent(shared(e,20000),{maxItems:20}).rows;
 assert.equal(rows.filter((r: EventRow)=>r.title==='New tyres fitted').length,1);assert(!rows.some((r: EventRow)=>r.title==='Weather tyres fitted'));
 assert.equal(P.describe({type:'tyrenone',tyre:'S',asked:'W'})[2],'W');
});
test('custom tyre names and every category remain readable, filterable and escaped',()=>{
 const code='C_1234567890ABCDEF',name='Club <slick>';
 const e=create({entries:[{...entries[0],tyre:code},entries[1]],tyrewear:Tw.clean({tyres:{[code]:{name,icon:'M',cls:'dry',wear:2}}})});
 e.cars[0].twLife=5;e.logEvent('tyrefresh',0,1000,{tyre:code});
 assert(P.recent(shared(e,1000)).rows.some((r: EventRow)=>r.detail.includes(name)));
 assert(read(e,{},1000).includes('Club &lt;slick&gt;'));parity(e,1000);
 const fixtures=[{type:'pitstart'},{type:'weather',state:'wet'}];
 for(const event of fixtures)e.logEvent(event.type,0,2000,event);
 for(const category of ['pits','weather']){assert(P.options().some((o: SF.WidgetOptionSpec)=>o.key==='show'+category));assert(P.recent(shared(e),{maxItems:20}).rows.some((r: EventRow)=>r.category===category));assert(!P.recent(shared(e),{['show'+category]:false}).rows.some((r: EventRow)=>r.category===category));}
});
console.log('RECENT EVENTS PASSED: '+groups+' groups');
