const root = 'https://cdn.jsdelivr.net/npm/@0x62/jsbsim-wasm@1.2.4-beta.4/dist/'
const manifest = [
  ['index.js', 'd54a8be7dcdaec9f4f70aed2580797d67e6e18aff60b1bf5bbfd2df915ac5bc7'],
  ['wasm/jsbsim_wasm.mjs', '1652f81718a69bb6ec22a786be5495ee3f9b5f6ca5c5c67487948f918495d55a'],
  ['wasm/jsbsim_wasm.wasm', '2c79b90ff12c7cd94b36a9af8db07e0bde19ffe4e2716816dc6cea8ad4f8de92'],
]
async function checked([name, hash]) {
  const r = await fetch(root + name, { credentials: 'omit', signal: AbortSignal.timeout(40000) })
  if (!r.ok) throw Error('JSBSim download failed')
  const data = await r.arrayBuffer()
  const digest = await crypto.subtle.digest('SHA-256', data)
  if (Array.from(new Uint8Array(digest), (v) => v.toString(16).padStart(2, '0')).join('') !== hash)
    throw Error('JSBSim integrity check failed')
  return data
}
export async function runtime() {
  const [sdk, glue, wasmBinary] = await Promise.all(manifest.map(checked))
  async function load(data) {
    const url = URL.createObjectURL(new Blob([data], { type: 'text/javascript' }))
    try {
      return await import(url)
    } finally {
      URL.revokeObjectURL(url)
    }
  }
  const [{ JSBSimSdk }, { default: factory }] = await Promise.all([
    load(sdk),
    load(staticGlue(glue)),
  ])
  return () =>
    JSBSimSdk.create({
      moduleFactory: (options) => factory({ ...options, wasmBinary }),
      log: { console: false },
    })
}
// The pinned Embind glue emits two dynamic JS invokers. Supply equivalent
// synchronous closures instead so the deck never needs CSP unsafe-eval.
// Only transform bytes after the SHA-256 check. Reject unreviewed revisions.
export function staticGlue(bytes) {
  const source = new TextDecoder().decode(bytes)
  const start = source.indexOf('function createJsInvoker(')
  const end = source.indexOf('function craftInvokerFunction(', start)
  const startEm = source.indexOf('var captures={toValue:Emval.toValue};', end)
  const endEm = source.indexOf('var functionName=`methodCaller<', startEm)
  if (start < 0 || end < 0 || startEm < 0 || endEm < 0) throw Error('Unrecognized JSBSim bindings')
  const fixed =
    source.slice(0, start) +
    `
 function createJsInvoker(types,method,returns,asyncCall) {
   if(asyncCall)throw Error('Asynchronous flight bindings are unavailable')
   const stack=usesDestructorStack(types), size=types.length-2
   return function(name,fail,invoke,fn,dispose,decode,instance,...convert){
     return function(...args) {
       const pending=stack?[]:null
       const wire=method?[instance(pending,this)]:[]
       for(let i=0;i<size;i++)wire.push(convert[i](pending,args[i]))
       const result=invoke(fn,...wire)
       if(stack)dispose(pending)
       else {
         let d=size,w=0
         for(let i=method?1:2;i<types.length;i++,w++){
           if(types[i].destructorFunction!==null)convert[d++](wire[w])
         }
       }
       if(returns)return decode(result)
     }
   }
 }
 ` +
    source.slice(end, startEm) +
    `
 const invokerFunction=function(handle,key,destructorsRef,args){
   const params=argFromPtr.map((read,i)=>read(args+i*GenericWireTypeSize))
   const ref=kind===3?null:Emval.toValue(handle)
   let result
   if(kind===0)result=ref(...params)
   else if(kind===1)result=ref[getStringOrSymbol(key)](...params)
   else if(kind===2)result=new ref(...params)
   else if(kind===3)result=params.at(-1)
   else throw Error('Unsupported binding')
   if(!retType.isVoid)return emval_returnValue(toReturnWire,destructorsRef,result)
 };
 ` +
    source.slice(endEm)
  if (/\b(?:new Function|eval)\s*\(/.test(fixed)) throw Error('Unreviewed JSBSim generator')
  return fixed
}
