'use strict'
const {test}=require('node:test'),assert=require('node:assert/strict')
const limit=require('../xr/source-limit.js')
test('Compare binding bounds after derating, including the crossover',()=>{
 assert.equal(limit(45,96*.5),'Current limit')
 assert.equal(limit(45,96*.46875),'Coincident limits')
 assert.equal(limit(45,96*.4),'Thermal limit')
 assert.equal(limit(60,96*.5),'Thermal limit')
})
test('Ambiguous and invalid readings do not imply a thermal cause',()=>{
 for(const a of [NaN,null,-1,Infinity,undefined,'25']){
  assert.equal(limit(45,a),'Limit unavailable')
  assert.equal(limit(a,34),'Limit unavailable')
 }
})
