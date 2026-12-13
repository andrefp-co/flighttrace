const assert=require('node:assert/strict')
const fs=require('node:fs')
const Flight=require('./engine')
const input='time_ms,alt_m,battery_v,lat,lon,event\n500,8,,40,-74,"a,b"\n1500,15,12,40.001,-74,'
const d=Flight.csv(input)
assert.equal(d.duration,1)
assert.equal(d.events[0].label,'a,b')
assert.equal(d.signals['Battery · V'].v.length,1)
assert.equal(d.signals['Altitude · m'].v[1],15)
assert.ok(Math.abs(d.path[1].n-111.195)<.001)
assert.equal(Flight.csv('timestamp;v\n1000000;1\n3000000;2').duration,2)
assert.equal(Flight.csv('time_s,x\n0,1\n4,0').events.length,1)
assert.throws(()=>Flight.csv('time_s,x\n2,3\n1,1'),/backwards/)
assert.throws(()=>Flight.csv('t,x,x\n1,1,1'),/unique/)
assert.throws(()=>Flight.ulog(new ArrayBuffer(50)),/Invalid/)

// Construct a self-contained version 1 ULog with two attitude messages.
const rec=(tag,payload)=>{
  const h=Buffer.alloc(3)
  h.writeUInt16LE(payload.length)
  h[2]=tag.charCodeAt()
  return Buffer.concat([h,Buffer.from(payload)])
}
function attitude(us,q){
  const b=Buffer.alloc(26)
  b.writeBigUInt64LE(BigInt(us),2)
  q.forEach((n,i)=>b.writeFloatLE(n,10+i*4))
  return rec('D',b)
}
const fixture=Buffer.concat([Buffer.from([85,76,111,103,1,18,53,1]),Buffer.alloc(8),
  rec('F','vehicle_attitude:uint64_t timestamp;float[4] q;'),
  rec('A','\0\0\0vehicle_attitude'),attitude(1000000,[1,0,0,0]),rec('O',[25,0]),
  attitude(3000000,[1,0,0,1])])
const parse=b=>Flight.ulog(Uint8Array.from(b).buffer)
const log=parse(fixture)
assert.equal(log.duration,2)
assert.equal(log.dropouts,1)
assert.ok(Math.abs(log.signals['Yaw · °'].v[1]-90)<1e-5)
assert.throws(()=>parse(fixture.subarray(0,-1)),/Truncated/)
if(process.argv[2]){
  const real=parse(fs.readFileSync(process.argv[2]))
  assert.equal(real.dropouts,4)
  assert.equal(real.signals['Roll · °'].t.length,6461)
  assert.equal(real.signals['Local height · m'].t.length,678)
}
if(process.argv[3]){
  const real=parse(fs.readFileSync(process.argv[3]))
  assert.equal(real.path.length,215)
  assert.equal(Object.keys(real.signals).length,22)
}
console.log('FlightTrace tests passed')
