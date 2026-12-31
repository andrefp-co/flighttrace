'use strict'
// Compare categorical mission results without changing the set of requested conditions.
const keys = ['speedMS','ambientC','packMilliOhms','outputW','fanFactor','ballastG','ballastX','climbDeg']
function key(r) {
 return JSON.stringify(keys.map(k=>{
  if(!Number.isFinite(r[k]))throw new TypeError('Missing or invalid '+k)
  return r[k]
 }))
}
function index(rows) {
 const map = new Map()
 for(const row of rows) {
  const id = key(row)
  if(map.has(id))throw new RangeError('Duplicate case '+id)
  if(typeof row.result!=='string'||!row.result.trim())throw new TypeError('Missing outcome')
  map.set(id,row)
 }
 return map
}
function compare(a,b,success='Roll complete') {
 const original=index(a), candidate=index(b)
 if(!original.size||original.size!==candidate.size)throw new RangeError('Mismatched or empty case lists')
 const counts={gained:0,lost:0,retained:0,neither:0}
 for(const [id,r] of original){
  const s=candidate.get(id)
  if(!s)throw new RangeError('Unmatched case '+id)
  const was=r.result===success,now=s.result===success
  counts[was?(now?'retained':'lost'):(now?'gained':'neither')]++
 }
 return counts
}
module.exports={keys,key,compare}
