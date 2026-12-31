'use strict'
// Dry air with prescribed pressure altitude and ambient temperature.
// Capacity, current and temperature limits are inputs from the reviewed configuration.
// This module performs calculations only and cannot issue vehicle commands.
function finite(v){if(!Number.isFinite(v))throw new TypeError('A finite number is required.');return v}
function positive(v){if(finite(v)<=0)throw new RangeError('A positive value is required.');return v}
function density(pressureHeightM,airC){
 if(finite(pressureHeightM)<-500||pressureHeightM>11000||finite(airC)<-80||airC>85)throw new RangeError('Outside tropospheric study.')
 return 1.225*288.15/(273.15+airC)*(1-.0065*pressureHeightM/288.15)**5.25588
}
function dischargeBudget({openV,floorV,ohm,packC,limitC,bandC,maxA,priorityW}){
 positive(openV);positive(floorV);positive(bandC);positive(maxA)
 if(finite(ohm)<0||finite(priorityW)<0)throw new RangeError('Negative load or resistance.')
 const thermalA=maxA*Math.min(1,Math.max(0,(finite(limitC)-finite(packC))/bandC))
 const floorA=openV<=floorV?0:ohm?(openV-floorV)/ohm:Infinity
 const A=Math.min(thermalA,floorA,ohm?openV/(2*ohm):Infinity)
 const busV=openV-A*ohm,W=A*busV
 return {thermalA,A,busV,unservedW:Math.max(0,priorityW-W),remainingW:Math.max(0,W-priorityW)}
}
// Piecewise-linear enthalpy. The transition interval contributes sensible and latent heat.
function reservoir({grams,cp,latentJg,loC,hiC}){
 const C=positive(grams)*positive(cp),L=grams*finite(latentJg),span=finite(hiC)-finite(loC)
 if(L<0||span<=0)throw new RangeError('Invalid transition.')
 return Object.freeze({
  joules(t){const x=finite(t)-loC;return C*x+L*Math.max(0,Math.min(1,x/span))},
  temperature(j){finite(j);return loC+(j<0?j/C:j>C*span+L?(j-L)/C:j/(C+L/span))}
 })
}
function balance({jouleHeatingJ,heatRejectedJ,packRiseK,heatCapacityJK,bufferChangeJ}){
 return finite(jouleHeatingJ)-finite(heatRejectedJ)-finite(packRiseK)*positive(heatCapacityJK)-finite(bufferChangeJ)
}
module.exports={density,dischargeBudget,reservoir,balance}

// Upper speed for a dynamic-pressure constraint. Only reduce the ceiling when
// density increases. Minimum speed, trim and contact checks are independent.
function pressureSpeedCeiling(referenceSpeed,referenceDensity,currentDensity){
 return positive(referenceSpeed)*Math.min(1,Math.sqrt(positive(referenceDensity)/positive(currentDensity)))
}
module.exports.pressureSpeedCeiling=pressureSpeedCeiling
