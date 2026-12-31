const test=require('node:test'),assert=require('node:assert/strict')
const {keys,compare}=require('../xr/paired-replay.js')
function row(i,ok){return {...Object.fromEntries(keys.map(k=>[k,1])),speedMS:i,result:ok?'Roll complete':'Timeout'}}
test('gains do not hide regressions and row order is irrelevant',()=>{
 const a=[row(1,true),row(2,false),row(3,true),row(4,false)]
 const b=[row(4,true),row(1,false),row(2,false),row(3,true)]
 assert.deepEqual(compare(a,b),{gained:1,lost:1,retained:1,neither:1})
})
test('reject changed conditions, dropped cases, duplicate cases and invalid outcomes',()=>{
 const a=[row(1,true),row(2,true)]
 for(const b of [a.slice(1),[a[0],a[0]],...keys.map(k=>[{...a[0],[k]:2.5},a[1]]),[{...a[0],result:''},a[1]],[row(Infinity,false),a[1]]]){
  assert.throws(()=>compare(a,b))
 }
})
