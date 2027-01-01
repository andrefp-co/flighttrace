// Run the exact hosted save logic with a fake network, including a permanent failure and restart.
const assert=require('node:assert/strict')
const vm=require('node:vm')
const fs=require('node:fs')
const path=require('node:path')
const script=fs.readFileSync(path.join(process.argv[2],'desktop-worker.js'),'utf8')
async function test(permanent){
 let parallel=0,peak=0,tripped=0
 const calls=new Map(),data=new Map(),bucket={
  keys:async()=>[...data.keys()].map(url=>({url})),
  addAll:async()=>{throw new Error('batch interrupted')},
  put:async(req,response)=>data.set(req.url,response),
  match:async(url)=>data.get(url)
 }
 const env={
  caches:{open:async()=>bucket,has:async()=>true},self:{registration:{scope:'https://swort.org/'},addEventListener(){}},
  Request,URL,setTimeout:(f)=>setImmediate(f),console:{warn(){}},
  fetch:async (req,opt)=>{
   if(opt.method==='HEAD')return {type:'opaqueredirect'}
   parallel++;peak=Math.max(peak,parallel)
   await new Promise(r=>setImmediate(r));parallel--
   const u=req.url;calls.set(u,(calls.get(u)||0)+1)
   if(u.endsWith('/mason')&&(permanent||calls.get(u)===1)){tripped++;throw Error('temporary error')}
   return {ok:true,status:200,redirected:false}
  }
 }
 vm.runInNewContext(script,env)
 if(permanent){
  await assert.rejects(env.prepare(),/Incomplete offline/)
  assert.equal(tripped,3)
  assert.equal(await env.cached(['hub']),undefined)
 }else{
  await env.prepare()
  assert.equal(tripped,1)
  assert.equal((await env.cached(['mason'])).status,200)
  assert.equal(data.size,202)
 }
 assert.ok(peak<=6)
 console.log('PASS',permanent?'persistent failure isolated':'interruption recovered',tripped,'failed downloads, peak concurrency',peak)
}
test(true).then(()=>test(false))
