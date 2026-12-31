const test=require('node:test'),assert=require('node:assert/strict')
const distance=require('../xr/approach-distance.js')
const q={end:'Roll complete',lastX_m:200}
const point=(h_m,x_m,phase='Approach')=>({h_m,x_m,phase})
test('includes approach and rollout, independent of origin',()=>{
 for(let i=0;i<64;i++){
  const a=[point(12,30+i),point(9,60+i),point(.1,150+i,'Rollout')]
  assert.equal(distance(a,{...q,lastX_m:q.lastX_m+i}),150)
 }
})
test('no credit without a descending crossing and a valid stop',()=>{
 for(const r of [[],[point(11,5)],[point(9,5),point(4,18)],[point(11,5),point(9,3)],[point(11,1),point(9,205)],[point(11,3),point(NaN,6)],[point(8,0,'Level'),point(11,5),point(9,8)]])assert.equal(distance(r,q),null)
 assert.equal(distance([point(12,1),point(10,2)],{...q,end:'Timeout'}),null)
})
