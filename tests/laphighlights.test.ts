// The settings of the Stage highlights: defaults, the older names, the layout's own, and what a file may bring. (What makes them pulse: rallyadapt.test)
const assert=require('node:assert/strict');
const H=require('../renderer/laphighlights'),F=require('../renderer/frame');
assert.equal(H.settings().lapEnabled,true);assert.equal(H.settings().lapPbColor,'#38d27a');
assert.equal(H.settings({opt:{pbColor:'#abc'}}).lapPbColor,'#aabbcc');assert.equal(H.settings({opt:{pbColor:'#abc'}},{widgetAppearance:{lapPbColor:'#123456'}}).lapPbColor,'#123456');
assert.equal(H.settings({appearance:{lapEnabled:false}},{widgetAppearance:{lapEnabled:true}}).lapEnabled,false);
assert.equal(F.modern({appearance:{lapEnabled:false,lapDuration:800}},{}),false,'Highlight controls do not migrate legacy surfaces');
const clean=F.cleanAppearance({lapEnabled:false,lapDuration:9000,lapIntensity:-1,lapSource:'evil',lapRecordColor:'url(x)'});assert.deepEqual(clean,{lapIntensity:5,lapDuration:1500,lapEnabled:false});
assert.deepEqual(F.pickLayout({widgetAppearance:clean}).widgetAppearance,clean);
console.log('Stage highlights: inheritance, saved colours and cleaning passed.');
