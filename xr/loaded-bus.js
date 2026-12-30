'use strict'
// Solve a DC source feeding a voltage-dependent load and priority constant power.
// Supply an ascending piecewise linear [volts, amps] table covering the bus.
// The caller sets the external cap including all current, voltage and energy limits.
function loadedBus(table) {
  if (!Array.isArray(table) || table.length < 2) throw RangeError('missing load curve')
  const segments = []
  for (let i=0; i<table.length; ++i) {
    const [v,a]=table[i]
    if (!Number.isFinite(v) || v<=0 || !Number.isFinite(a) || a<0) throw RangeError('invalid knot')
    if (i===0) continue
    const [v0,a0]=table[i-1]
    if (v<=v0 || a<a0) throw RangeError('nonmonotone load curve')
    const slope=(a-a0)/(v-v0)
    segments.push({lo:v0,hi:v,slope,intercept:a0-v0*slope})
  }
  const first=segments[0].lo, last=segments.at(-1).hi
  return function current(open, ohms, priorityW, cap) {
    if (!(Number.isFinite(open) && Number.isFinite(ohms) && Number.isFinite(priorityW) &&
          Number.isFinite(cap) && open>0 && ohms>=0 && priorityW>=0 && cap>=0))
      throw RangeError('invalid source or demand')
    if (!cap) return 0
    const floor=open-ohms*cap
    if (floor<first-1e-8 || open>last+1e-8 || floor<open/2) throw RangeError('outside high-voltage curve')
    for (let i=0;i<segments.length;i++) {
      const s=segments[i]
      if (s.hi < floor-1e-8) continue
      if (floor>=s.lo-1e-8 && (cap-(s.slope*floor+s.intercept))*floor<=priorityW) return cap
      // (1+R slope) V^2 - (Voc-R intercept) V + R priorityW = 0
      const a=1+ohms*s.slope, b=open-ohms*s.intercept
      const v=(b+Math.sqrt(Math.max(0,b*b-4*a*ohms*priorityW)))/(2*a)
      if (v<=s.hi+1e-8 && v>=s.lo-1e-8)
        return Math.max(0,Math.min(cap,s.slope*v+s.intercept+priorityW/v))
    }
    throw RangeError('no admissible operating point')
  }
}
module.exports={loadedBus}
