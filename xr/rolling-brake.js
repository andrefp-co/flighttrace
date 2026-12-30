'use strict'
// Pure dissipative wheel force. SI units. grip is the usable friction
// envelope including rolling resistance on the braked axle. Zero contact
// releases the brake force even if the actuator has already ramped up.
function rollingBrake(velocity,normal,radius,count,rolling,torque,grip,time,delay,rise) {
  if (!(normal > 0 && time > delay && grip > rolling && torque > 0)) return 0
  const u = Math.min(1,(time-delay)/rise)
  const mechanical = count*torque*u*u*(3-2*u)/radius
  return Math.max(-1,Math.min(1,velocity/0.4))*Math.min(mechanical,(grip-rolling)*normal)
}
module.exports={rollingBrake}
