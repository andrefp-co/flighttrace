'use strict'
const {test}=require('node:test'),assert=require('node:assert/strict')
const watch=require('../xr/flare-monitor.js')
const sample=(t,b=0)=>({stamp:t,range:3-t+b,datum:3-t+b,rate:-1,fused:3-t+b})
test('An abrupt height jump after the phase change latches at the first affected read',()=>{
 for(const sign of [-1,1]){
   let s=null
   for(let n=0;n<100;n++){
     const t=n*.01
     s=watch(s,t,n<20?'Approach':'Flare',sample(t,(n<50?.1:-.1)*sign),.01)
   }
   assert.equal(s.flareReads,80)
   assert.equal(s.steps,1)
   assert.equal(s.firstAlertS,.50)
   assert.equal(s.latched,true)
   assert.equal(s.commonObservable,false)
 }
})
test('Stationary and slowly changing common offsets remain unidentified',()=>{
 let s=null
 for(let n=0;n<150;n++)s=watch(s,.01*n,'Flare',sample(.01*n,.1+.0005*n),.01)
 assert.equal(s.latched,false);assert.equal(s.commonObservable,false)
})
test('No time or source credit for invalid records',()=>{
 for(const bad of [{stamp:0},{stamp:NaN},{stamp:.1},{range:null},{datum:Infinity},{fused:NaN},{rate:null}]){
   const q=watch(null,0,'Approach',sample(0),.01)
   watch(q,.01,'Flare',{...sample(.01),...bad},.01)
   assert.equal(q.lost,1)
   assert.equal(q.firstAlertS,.01)
   assert.equal(q.alert,'support lost')
 }
 assert.equal(watch(null,1,'Flare',undefined,.01).lost,1)
 const s=watch(null,0,'Flare',sample(0),.01)
 assert.equal(watch(s,.1,'Flare',sample(.1),.01).lost,1)
})
test('Rate transients and channel disagreement are separate observations',()=>{
 const s=watch(null,0,'Approach',sample(0),.01)
 watch(s,.01,'Flare',{...sample(.01),rate:-1.2,datum:3.06},.01)
 assert.equal(s.shocks,1)
 assert.equal(s.conflicts,1)
 assert.equal(s.steps,0)
 assert.equal(s.commonObservable,false)
 assert.ok(!('lead' in s)&&!('offset' in s))
})
