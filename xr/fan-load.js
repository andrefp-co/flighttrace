'use strict'
// Optional constant-speed density sensitivity for measured or assumed DC equivalent fan curves.
// At a common equivalent speed, preserve idle current and scale only the load-dependent current.
// The back EMF is fitted on the reference current. Recompute the loaded winding voltage separately.
function fanLoad(knots, densityRatio, idleFraction, referenceOhm, equivalentOhm) {
  if (!Array.isArray(knots) || knots.length < 2 || ![densityRatio,idleFraction,referenceOhm,equivalentOhm].every(Number.isFinite) ||
      densityRatio<=0 || idleFraction<0 || idleFraction>1 || referenceOhm<0 || equivalentOhm<0) throw RangeError('Invalid fan parameters')
  let previousV=0, previousI=0
  return knots.map(([voltage,current])=>{
    const emf=voltage-current*referenceOhm
    const amps=current*(idleFraction+(1-idleFraction)*densityRatio)
    const volts=emf+equivalentOhm*amps
    if (![voltage,current,amps,volts].every(Number.isFinite) || emf<=0 || amps<=previousI || volts<=previousV) throw RangeError('Invalid fan knot')
    previousV=volts;previousI=amps
    return [volts,amps]
  })
}
if(typeof module!=='undefined')module.exports=fanLoad
