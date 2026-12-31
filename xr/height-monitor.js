'use strict'
// Diagnostic only. Inputs are two height estimates in metres on one datum.
// A stale or invalid source is evidence in itself, even if it closes a residual gate.
// Agreement never certifies exclusion of a shared offset.
function heightMonitor(state, pair, now, maxAge, limit, recover) {
 if (!Number.isFinite(now) || !Number.isFinite(maxAge) || maxAge<0 ||
     !Number.isFinite(limit) || limit<=0 || !Number.isSafeInteger(recover) || recover<1)
   throw RangeError('invalid monitor settings')
 if (!Array.isArray(pair)||pair.length!==2) throw RangeError('two slots required')
 const desc=pair.map(a=>{
   if(!a||a.valid!==true||!Number.isFinite(a.m)||!Number.isFinite(a.time))return 'missing'
   if(a.time>now||now-a.time>maxAge)return 'stale'
   return null
 })
 const timing=state!=null && (now<=state.time || now-state.time>maxAge)
 const active=!timing&&!desc.some(Boolean)
 const gap=active?Math.abs(pair[0].m-pair[1].m):null
 const dependency=pair.some(a=>!a||!Array.isArray(a.domains)||!a.domains.length||a.domains.some(v=>typeof v!=='string'||!v.trim()))
    ?'unknown':pair[0].domains.some(v=>pair[1].domains.includes(v))?'shared':'distinct as declared'
 const fault=timing?'clock or gap':!active?'support lost':!Number.isFinite(gap)||gap>limit?'disagreement':null
 const fresh=active&&(!state||pair.every((a,i)=>state.times[i]==null||a.time>state.times[i]))
 const streak=fault?0:Math.min(recover,(state?.streak||0)+Number(fresh))
 const held=!!fault||streak<recover
 return {time:now,times:pair.map(a=>Number.isFinite(a?.time)?a.time:null),active,gap,desc,dependency,
    alarm:fault||(held?'recovering':null),streak,held,absoluteVerified:false,
    peakGap:Math.max(state?.peakGap||0,gap||0),losses:(state?.losses||0)+Number(!active),
    conflicts:(state?.conflicts||0)+Number(fault==='disagreement')}
}
if(typeof module!=='undefined')module.exports=heightMonitor
