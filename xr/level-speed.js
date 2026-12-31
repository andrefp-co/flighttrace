'use strict'
// Find all sampled feasible intervals, refine both sides and report censored endpoints.
// No extrapolation beyond bounds. An island smaller than the sample step can be missed.
function speedIntervals(low, high, step, feasible, tolerance=1e-4) {
 if(![low,high,step,tolerance].every(Number.isFinite)||low<=0||high<=low||step<=0||tolerance<=0||tolerance>=step||Math.ceil((high-low)/step)>50000) throw RangeError('Invalid speed grid')
 const test=x=>{const q=feasible(x);if(typeof q!=='boolean')throw TypeError('Predicate must return a boolean');return q}
 const edge=(inside,outside)=>{
  for(let i=0;i<64 && Math.abs(inside-outside)>tolerance;i++){
   const mid=(inside+outside)/2
   if(test(mid))inside=mid;else outside=mid
  }
  return inside
 }
 const windows=[];let prior=low,ok=test(low),begin=ok?low:null
 const n=Math.ceil((high-low)/step)
 for(let i=1;i<=n;i++){
  const v=i===n?high:low+i*step;const next=test(v)
  if(next&&!ok)begin=edge(v,prior)
  if(!next&&ok)windows.push({min:begin,max:edge(prior,v),leftLimited:begin===low,rightLimited:false})
  prior=v;ok=next
 }
 if(ok)windows.push({min:begin,max:high,leftLimited:begin===low,rightLimited:true})
 return windows
}
if(typeof module!=='undefined')module.exports=speedIntervals
