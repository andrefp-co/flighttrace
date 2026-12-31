'use strict'
// Analysis only. Each source must carry a separate error domain, timestamp and uncertainty.
// Pairwise residuals survive a bad majority. With three sources and a common offset,
// disagreement alone CANNOT identify the bad group. Never vote it through.
function heightConsistency(readings, now, maxAge, gate=3) {
 if(!Array.isArray(readings)||readings.length!==3||!Number.isFinite(now)||!(Number.isFinite(gate)&&gate>0)||!(Number.isFinite(maxAge)&&maxAge>=0)) throw RangeError('Invalid epoch')
 const invalid=reason=>({qualified:false,reason})
 if(readings.some(r=>!r||typeof r.id!=='string'||!r.id||!Array.isArray(r.domains)||!r.domains.length||r.domains.some(d=>typeof d!=='string'||!d)||![r.time,r.height,r.sigma].every(Number.isFinite)||r.sigma<=0))return invalid('invalid channel')
 if(readings.some(r=>r.time>now||now-r.time>maxAge))return invalid('stale or future')
 if(new Set(readings.map(r=>r.id)).size!==3)return invalid('duplicate channel')
 const overlap=readings.some((a,i)=>readings.slice(i+1).some(b=>a.domains.some(d=>b.domains.includes(d))))
 const checks=readings.map((r,i)=>{
  const [a,b]=readings.filter((_,j)=>i!==j)
  const wa=1/(a.sigma*a.sigma),wb=1/(b.sigma*b.sigma)
  const estimate=(a.height*wa+b.height*wb)/(wa+wb)
  const residual=r.height-estimate
  return {omitted:r.id,estimate,residual,z:Math.abs(residual)/Math.hypot(r.sigma,1/Math.sqrt(wa+wb)),pairZ:Math.abs(a.height-b.height)/Math.hypot(a.sigma,b.sigma)}
 })
 const mismatch=checks.some(q=>![q.estimate,q.residual,q.z,q.pairZ].every(Number.isFinite)||Math.max(q.z,q.pairZ)>gate)
 return {qualified:!(mismatch||overlap),reason:overlap?'common dependency':mismatch?'inconsistent heights':null,checks}
}
if(typeof module!=='undefined')module.exports=heightConsistency
