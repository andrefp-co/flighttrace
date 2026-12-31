'use strict'
// Simulation observer only. A shared range bias cannot be inferred from agreement.
// The caller supplies the independent reference and the elapsed-time integral.
function landingReference(measuredM, independentM) {
 if(!Number.isFinite(measuredM) || !Number.isFinite(independentM))
   return {valid:false,heightM:null,reason:'missing reference'}
 const innovationM=measuredM-independentM
 if(Math.abs(innovationM)>.16)
   return {valid:false,heightM:null,innovationM,reason:'disagreement'}
 const heightM=independentM+.05*Math.min(.12,Math.max(-.12,innovationM))
 return {valid:true,heightM,innovationM,reason:null}
}
// Independent screens. A short rollout is not the full distance from the datum.
function landingAssessment({complete,fromDatumM,sinkMS,normalG,travelDeg,tracking}) {
 const withinDistance=complete===true&&Number.isFinite(fromDatumM)&&fromDatumM>0&&fromDatumM<120
 const terminal=complete===true&&[sinkMS,normalG,travelDeg].every(Number.isFinite)
  &&sinkMS>0&&sinkMS<=.35&&normalG>0&&normalG<=3&&travelDeg>=3
 return {withinDistance,terminal,trackedShortTerminal:tracking===true&&terminal&&withinDistance}
}
if(typeof module!=='undefined')module.exports={landingReference,landingAssessment}
