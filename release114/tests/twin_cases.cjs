'use strict'
const assert=require('node:assert/strict')
const path=require('node:path')
const fs=require('node:fs')
const folder=path.resolve(process.argv[2],'xr/r23')
const solver=require(path.join(folder,'twin115.js'))
const cases=fs.readFileSync(path.join(folder,'c113/paired114.csv'),'utf8').trim().split(/\r?\n/).slice(1).map(row=>row.split(','))
assert.equal(cases.length,5832)
assert.equal(new Set(cases.map(row=>row.slice(1,9).join(','))).size,5832)
for(const bad of [null,[],-1,[12],Array(9).fill(NaN),[0,25,25,20,21.7,.75,0,335,4]])assert.throws(()=>solver(bad))
for(const i of [0,21,111,164,165,176,343,632,1148,1850,2552,3919,4806,5007,5300,5349,5420,5655,5831]){
 const row=cases[i],sample=solver(row.slice(0,9).map(Number))
 assert.equal(sample.i,i)
 assert.ok(Math.abs(sample.kg-row[26]-.576)<1.e-9)
 if(sample.peak==null){
  assert.equal(sample.gate,0)
  assert.equal(sample.minV,null)
  assert.match(sample.end,/trim|current limited/i)
 }else{
  assert.ok(sample.peak<=45&&sample.minV>=17.75999&&sample.rpm<=13000)
  assert.ok(sample.maxUnserved<1e-6&&sample.mar>=0&&sample.motorA<=50)
 }
 if(sample.gate){
  assert.equal(sample.end,'Roll complete')
  assert.ok(sample.loss===0&&Math.abs(sample.residual)<.001&&sample.levelMin>10)
  assert.ok(sample.dist>0&&sample.dist<120&&sample.sink>0&&sample.sink<=.35&&sample.peakG<=3&&sample.elev>=3)
 }
}
console.log('Public input validation and 19 isolated simulation checks passed')
