const vm=require('node:vm'), fs=require('fs'), assert=require('assert/strict')
const load=p=>fs.readFileSync(p,'utf8')
const F=require('./engine.js'),R=require('./analysis.js')
let seen
const ctx=vm.createContext({TextDecoder,onmessage:null,importScripts:p=>vm.runInContext(load(p.split('?')[0]),ctx),postMessage:(obj,transfer)=>{seen=structuredClone(obj,{transfer})}})
vm.runInContext(load('reader.js'),ctx)
;(async()=>{
for(const path of ['example.csv',...process.argv.slice(2)]){
  const binary=path.endsWith('.ulg'),file=new Blob([fs.readFileSync(path)])
  await ctx.onmessage({data:{binary,file}})
  const direct=binary?F.ulog(await file.arrayBuffer()):F.csv(await file.text())
  assert.deepEqual(seen,direct)
  console.log('Worker harness matched',path)
}
const big=F.csv('time_ms,x,y\n'+Array.from({length:500000},(_,i)=>[i,i,-i].join(',')).join('\n'))
assert.equal(big.duration,499.999)
assert.equal(R.measure(big.signals['CSV · x'],0,499.999).mean,249999.5)
console.log('500k rows passed')
const s={t:Array.from({length:1000},(_,i)=>Math.floor(i/3)),v:Array.from({length:1000},(_,i)=>i%71),gap:5}
for(let i=0;i<1000;i++){
 const a=i%334,b=a+(i*57)%200
 const w=s.v.filter((v,j)=>s.t[j]>=a&&s.t[j]<=b),r=R.measure(s,a,b)
 assert.equal(r.count,w.length);assert.equal(r.max,Math.max(...w));assert.equal(r.min,Math.min(...w));assert.equal(r.mean,w.reduce((x,y)=>x+y,0)/w.length)
}
console.log('1000 interval comparisons passed')
})()
