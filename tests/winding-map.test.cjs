const test=require('node:test')
const assert=require('node:assert/strict')
const {windingMap}=require('../xr/winding-map.js')
const points=[[8,3],[10,4],[12,5]]
test('inverse and knot powers including the axial-load branch',()=>{
  for(let temp of [0,20,55,85,125]){
    const m=windingMap(points,.075,.05,temp,12)
    for(let i=0;i<=1000;i++)assert.ok(Math.abs(m.fraction(m.watts(i/1000))-i/1000)<1e-12)
    assert.equal(m.fraction(-1),0)
    assert.equal(m.fraction(200),1)
    assert.ok(Math.abs(m.watts(.75)-40-16*(m.dc-.075))<1e-12)
  }
})
test('reserve the priority load at the shifted terminal voltage',()=>{
  const m=windingMap(points,.075,.05,50,12)
  const i=m.ceiling(12,.2,7,7)
  const v=12-.2*i,[,[v1,i1],[v2,i2]]=m.curve
  assert.ok(v>v1&&v<v2)
  assert.ok(Math.abs((i-i1-(i2-i1)*(v-v1)/(v2-v1))*v-7)<1e-11)
  assert.deepEqual(points,[[8,3],[10,4],[12,5]])
})
test('reject inconsistent map or temperature',()=>{
  for(let v of [[],[[8,1],[7,2],[9,3]],[[8,2],[9,1],[10,3]]])assert.throws(()=>windingMap(v,.05,.04,25,12))
  assert.throws(()=>windingMap(points,.05,.04,-300,12))
  assert.throws(()=>windingMap(points,.05,.04,20,12).watts(1.1))
})
