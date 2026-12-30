'use strict'
const {loadedBus}=require('./loaded-bus.js')

// Constant-speed, constant-torque comparison at the 1/2, 3/4 and full
// thrust knots. Each [V,I] point represents DC input at a common shaft
// state. This screen assumes all non-copper losses are unchanged.
// Supply measured reference resistance at the actual reference temperature.
// windingC must be estimated independently or measured.
function windingMap(points,referenceOhm,r20,windingC,topV,alpha=.00393) {
  if(!Array.isArray(points)||points.length!==3||
    ![referenceOhm,r20,windingC,topV,alpha].every(Number.isFinite)||
    !(referenceOhm>=0&&r20>0&&topV>0&&alpha>=0)) throw RangeError('invalid motor parameters')
  const dc=r20*(1+alpha*(windingC-20))
  if(!Number.isFinite(dc)||dc<=0)throw RangeError('resistance out of range')
  const curve=points.map((point,k)=>{
    if(!Array.isArray(point)||point.length!==2||!point.every(x=>Number.isFinite(x)&&x>0))
      throw RangeError('invalid knot')
    const [volts,current]=point
    if(k&&(volts<=points[k-1][0]||current<points[k-1][1]))throw RangeError('nonmonotone knots')
    const v=volts+current*(dc-referenceOhm)
    if(!(v>0&&Number.isFinite(v*current)))throw RangeError('invalid shifted knot')
    return [v,current]
  })
  const [a,b,c]=curve.map(([v,i])=>v*i)
  if(curve[2][0]<topV)curve.push([topV,curve[2][1]])
  const ceiling=loadedBus(curve)
  const mid=(b-a)*4,high=(c-b)*4
  return {dc,curve,ceiling,
    watts(q){
      if(!Number.isFinite(q)||q<0||q>1)throw RangeError('command out of range')
      return q<=.5?a*(2*q)**1.5:q<=.75?a+(q-.5)*mid:b+(q-.75)*high
    },
    fraction(w){
      if(!Number.isFinite(w))throw RangeError('invalid power')
      if(w<=0)return 0
      return w<=a?.5*(w/a)**(2/3):w<=b?.5+(w-a)/mid:Math.min(1,.75+(w-b)/high)
    }}
}
module.exports={windingMap}
