'use strict'
// Offline diagnostics only. Use one state per trace. Input timestamps and
// dt in seconds, range, datum and fused height in metres, upward rate in m/s.
// A null datum means single-source operation. This monitor cannot certify
// absolute height. Thresholds describe a simulation, not sensor specifications.
function monitor(old, now, phase, sample, dt) {
 const s=old??{last:null,reads:0,flareReads:0,lost:0,steps:0,conflicts:0,
   shocks:0,latched:false,alert:null,firstAlertS:null,commonObservable:false}
 const r=sample??{},q=s.last,age=now-r.stamp,gap=q?now-q.time:dt
 const finite=Number.isFinite
 s.reads++
 if(phase==='Flare')s.flareReads++
 function alarm(kind){
   s.latched=true;s.alert=kind
   if(finite(now)&&s.firstAlertS===null)s.firstAlertS=now
 }
 if(!finite(now)||!finite(r.stamp)||age<0||age>.035||
    !(gap>0&&gap<=.035)||(q&&r.stamp<=q.stamp)||
    !finite(r.range)||!finite(r.rate)||!finite(r.fused)||
    (r.datum!==null&&!finite(r.datum))){
   s.lost++
   alarm('support lost')
   return s
 }
 if(r.datum!==null&&Math.abs(r.range-r.datum)>.065)s.conflicts++
 if(q){
   const travel=.5*(q.rate+r.rate)*(r.stamp-q.stamp)
   const a=r.range-q.range-travel
   const b=r.datum===null||q.datum===null?null:r.datum-q.datum-travel
   if(!finite(a)||Math.abs(a)>.085||(b!==null&&(!finite(b)||Math.abs(b)>.085))){
     s.steps++
     alarm('height discontinuity')
   }
   if(phase==='Flare'&&q.rate-r.rate>.075)s.shocks++
 }
 s.last={stamp:r.stamp,range:r.range,datum:r.datum,rate:r.rate,time:now}
 return s
}
if(typeof module!=='undefined')module.exports=monitor
