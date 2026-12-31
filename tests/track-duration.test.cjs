const test=require('node:test'),assert=require('node:assert/strict'),track=require('../xr/track-duration.js')
const settings={targetSpeed:10,targetHeight:12,speedBand:.5,heightBand:.5,requested:300,fraction:.95}
test('actual time inside both bands including endpoints',()=>{
 const t=track(settings)
 t.step(5,10,12,false,0);t.step(285,9.5,12.5,true,0)
 assert(!t.result().tracked)
 t.step(15,10.2,11,true,0)
 assert.deepEqual(t.result(),{seconds:300,inBand:285,lostPower:0,minHeight:11,complete:true,tracked:true})
 t.step(.001,0,0,false,.1);assert(!t.result().tracked)
})
test('out of band and invalid observations fail',()=>{
 const t=track(settings)
 t.step(15.001,10.501,12,true,0);t.step(284.999,10,12,true,0)
 assert(!t.result().tracked)
 assert.throws(()=>t.step(.1,NaN,12,true,0))
 assert.throws(()=>track({...settings,fraction:1.1}))
 t.step(30,10,12,true,0);assert(!t.result().complete)
})
