'use strict'
const {test}=require('node:test'),assert=require('node:assert/strict')
const {loadedBus}=require('../xr/loaded-bus.js')
test('agreement with independent current bisection including crossings and clipped priority power',()=>{
 const law=loadedBus([[8,2],[10,3],[12,7],[14,7]])
 let n=0
 for(const u of [9,10,10.1,11,12,12.99,14])
 for(const r of [0,1e-8,.01,.06,.21,.5])
 for(const w of [0,.5,10,25,99,200])
 for(let i=0;i<=100;++i){
   const cap=Math.min(i*.12,r?(u-8)/r:Infinity)
   let lo=0,hi=cap
   for(let j=0;j<60;++j){
     const mid=(lo+hi)/2,v=u-mid*r
     if((mid-(v<=10?.5*v-2:v<=12?2*v-17:7))*v>w)hi=mid
     else lo=mid
   }
   const a=law(u,r,w,cap)
   assert(a>=0&&a<=cap&&Math.abs(a-lo)<1e-8)
   ++n
 }
 assert.equal(n,25452)
})
test('reject invalid data and extrapolation',()=>{
 for(const x of [[],[[1,1],[1,2]],[[1,2],[2,1]],[[1,1],[NaN,1]]])
   assert.throws(()=>loadedBus(x),RangeError)
 const f=loadedBus([[1,0],[10,10]])
 for(const x of [[5,-1,0,4],[5,0,NaN,3],[5,1,1,3],[15,0,0,1],[5,0,0,-1]]) assert.throws(()=>f(...x),RangeError)
 assert.equal(f(.5,1,1,0),0)
})
