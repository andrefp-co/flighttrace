'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const {landingReference:ref,landingAssessment:assess}=require('../xr/landing-reference.js')
test('the external datum is mandatory',()=>{
 for(const v of [undefined,null,NaN,Infinity,-Infinity,'0'])for(const a of [[v,0],[0,v]]) {
  assert.equal(ref(...a).valid,false);assert.equal(ref(...a).heightM,null)
 }
})
test('two bias signs, clipped influence and stop on disagreement',()=>{
 for(const sign of [1,-1]){
  assert.equal(ref(.10*sign,0).heightM,sign*.05*.1)
  assert.equal(ref(.16*sign,0).heightM,sign*.006)
  assert.equal(ref(.160001*sign,0).valid,false)
 }
})
test('no protection against identical offset of all sources',()=>{
 assert.equal(ref(.1,.1).heightM,.1)
})
const good={complete:true,fromDatumM:119.999,sinkMS:.35,normalG:3,travelDeg:3,tracking:true}
test('short stop does not grant other criteria',()=>{
 assert.equal(assess(good).trackedShortTerminal,true)
 for(const x of [{complete:1},{fromDatumM:null},{fromDatumM:0},{fromDatumM:120},{sinkMS:0},{sinkMS:.351},{normalG:3.01},{normalG:NaN},{travelDeg:2.99},{tracking:false}])
  assert.equal(assess({...good,...x}).trackedShortTerminal,false)
 assert.equal(assess({...good,normalG:3.1}).withinDistance,true)
 assert.equal(assess({...good,fromDatumM:121}).terminal,true)
})
