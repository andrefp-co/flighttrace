'use strict'
// Integrate solver steps rather than counting decimated display frames.
// A lost power rail anywhere, including on the ground, vetoes tracking.
function trackDuration({targetSpeed,targetHeight,speedBand,heightBand,requested,fraction}) {
 if(![targetSpeed,targetHeight,speedBand,heightBand,requested,fraction].every(Number.isFinite)||
    Math.min(targetSpeed,speedBand,heightBand,requested,fraction)<=0||fraction>1)throw RangeError('Tracking settings')
 let seconds=0,inBand=0,lostPower=0,minHeight=null
 return {
  step(dt,velocity,height,tracking,unservedW) {
   if(![dt,velocity,height,unservedW].every(Number.isFinite)||dt<=0||typeof tracking!=='boolean'||unservedW<0)throw RangeError('Tracking sample')
   if(unservedW>1e-6)lostPower+=dt
   if(!tracking)return
   seconds+=dt
   if(minHeight===null||height<minHeight)minHeight=height
   if(Math.abs(velocity-targetSpeed)<=speedBand&&Math.abs(height-targetHeight)<=heightBand)inBand+=dt
  },
  result() {
   const complete=Math.abs(seconds-requested)<=1e-6
   return {seconds,inBand,lostPower,minHeight,complete,tracked:complete&&lostPower===0&&inBand+1e-7>=requested*fraction}
  }
 }
}
if(typeof module!=='undefined')module.exports=trackDuration
