const assert=require('node:assert/strict');
const F=require('../renderer/frame');
let size!: number,calls=0;
let result=F.fitSize(14,200,(n: number)=>{size=n;calls++;},()=>size<=61.45);
assert(result.fits&&size<=61.45&&size>=61.2);assert(calls<=16);
result=F.fitSize(14,200,(n: number)=>size=n,()=>size<10);
assert.equal(result.fits,false);assert.equal(size,14);
result=F.fitSize(14,512,(n: number)=>size=n,()=>size<=400);
assert(result.fits&&size>399&&size<=400);
// (with the size it had before: that one is put on again when one step more does not fit)
result=F.fitSize(14,200,(n: number)=>size=n,()=>size<=61.45,61.4);assert.deepEqual([result.size,result.fits,size],[61.4,true,61.4]);
result=F.fitSize(14,200,(n: number)=>size=n,()=>size<=61.45,80);assert(result.fits&&size===result.size&&size<=61.45&&size>=61.2);
console.log('Shared fitting search passed.');
