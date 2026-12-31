'use strict'
// Diagnostics after the power solver has already established that demand is unmet.
// Supply upper bounds refer to simultaneous bus current, in amperes.
// A declining thermal envelope can still be higher than the system ceiling.
function sourceLimit(systemA, deratedA) {
 if(![systemA,deratedA].every(v=>Number.isFinite(v)&&v>=0))return 'Limit unavailable'
 if(systemA===deratedA)return 'Coincident limits'
 return deratedA<systemA?'Thermal limit':'Current limit'
}
if(typeof module!=='undefined')module.exports=sourceLimit
