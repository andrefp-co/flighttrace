const assert=require('node:assert/strict'),test=require('node:test'),solve=require('../xr/level-speed.js')
test('recovers disjoint intervals conservatively',()=>{
 const inside=v=>v>=4.183&&v<9.871||v>12.41&&v<=15.99
 const w=solve(1,19,.4,inside)
 assert.equal(w.length,2)
 for(const [i,k]of w.entries()) {
  assert(inside(k.min)&&inside(k.max))
  assert(Math.abs(k.min-[4.183,12.41][i])<1e-4)
  assert(Math.abs(k.max-[9.871,15.99][i])<1e-4)
 }
})
test('retains flags for censored ranges and missing feasibility',()=>{
 assert.deepEqual(solve(2,7,1,()=>true),[{min:2,max:7,leftLimited:true,rightLimited:true}])
 assert.deepEqual(solve(2,7,1,()=>false),[])
 assert.throws(()=>solve(1,3,1,()=>NaN))
 for(const bad of [0,-1,NaN,Infinity,1e-10])assert.throws(()=>solve(1,9,bad,()=>true))
})
