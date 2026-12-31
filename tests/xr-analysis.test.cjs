'use strict'
const {test}=require('node:test')
const A=require('node:assert/strict')
const fan=require('../xr/fan-load.js')
const check=require('../xr/source-integrity.js')
const knots=[[10,10],[18,20],[24,30]]
test('preserve at reference, retain idle component and equivalent back EMF',()=>{
 A.deepEqual(fan(knots,1,.1,.01,.01),knots)
 for(const [i,[v,a]] of fan(knots,.8,.1,.01,.02).entries()){
  A.ok(Math.abs(a-knots[i][1]*.82)<1e-9)
  A.ok(Math.abs((v-.02*a)-(knots[i][0]-.01*knots[i][1]))<1e-9)
 }
})
test('reject broken inputs',()=>{
 for(const a of [NaN,0,-1,Infinity])A.throws(()=>fan(knots,a,.1,0,0))
 A.throws(()=>fan(knots,1,1.1,0,0))
 A.throws(()=>fan([[2,3],[4,2]],1,.2,0,0))
 A.throws(()=>fan(knots,1,.2,1,0))
})
const sample=(z=[1,1,1])=>z.map((height,i)=>({height,time:1,sigma:.01,domains:['d'+i],id:'s'+i}))
test('shared 10 cm bias cannot win a vote',()=>{
 for(const err of [-.1,.1]){
  const a=check(sample([1+err,1+err,1]),1,.1)
  A.equal(a.qualified,false)
  A.ok(Math.abs(a.checks[2].residual+err)<1e-8)
 }
 A.equal(check(sample(),1,.1).qualified,true)
 // Unobservable common offset
 A.equal(check(sample([1.1,1.1,1.1]),1,.1).qualified,true)
})
test('reject corrupt, dependent and stale streams',()=>{
 const s=sample()
 A.equal(check(s,2,.1).qualified,false)
 s[2].domains.push('d1')
 A.equal(check(s,1,.1).qualified,false)
 s[2].height=NaN
 A.equal(check(s,1,.1).qualified,false)
})
