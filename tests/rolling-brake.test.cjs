const test=require('node:test')
const assert=require('node:assert/strict')
const {rollingBrake}=require('../xr/rolling-brake.js')
const force=(v,n,t,mu=.32,torque=.12)=>rollingBrake(v,n,.05,2,.02,torque,mu,t,.25,.5)
test('contact and deployment gates',()=>{
  for(const t of [-1,0,.25]) assert.equal(force(3,20,t),0)
  for(const n of [-1,0]) assert.equal(force(3,n,5),0)
  assert.equal(force(3,20,3,.01),0)
  assert.equal(force(3,20,3,.4,0),0)
  assert.equal(force(0,20,3),0)
})
test('ramp, grip and torque saturation',()=>{
  assert.equal(force(3,20,.5),2.4)
  assert.equal(force(3,20,.75),4.8)
  assert.equal(force(3,10,1),3)
  assert.equal(force(.2,10,1),1.5)
})
test('opposes motion and stays inside contact budget',()=>{
  for(let i=-50;i<=50;i++) for(let j=0;j<100;j++) {
    const v=i*.1,n=j*.8,b=force(v,n,.01*j)
    assert.ok(v*b>=0)
    assert.ok(Math.abs(b)<=Math.min(.3*n,4.8)+1e-12)
    assert.ok(Math.abs(b+force(-v,n,.01*j))<1e-12)
  }
})
