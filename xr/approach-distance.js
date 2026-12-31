// A runway roll covers only the last part of a landing. Interpolate the first
// descending datum crossing and count the entire path to a confirmed stop.
function approachDistance(rows,result,height=10) {
 if (!Array.isArray(rows) || result?.end!=='Roll complete' ||
     !Number.isFinite(result.lastX_m) || !Number.isFinite(height) || height<=0) return null
 let prev=null,crossing=null
 for(const point of rows) {
  if(!point)return null
  if(!['Approach','Flare','Rollout'].includes(point.phase)){
   if(point.phase==='Level'&&(!Number.isFinite(point.h_m)||point.h_m<=height))return null
   prev=null
   continue
  }
  const {h_m:h,x_m:x}=point
  if(!Number.isFinite(h)||!Number.isFinite(x)||x>result.lastX_m+1e-5||prev&&x<prev.x_m)return null
  if(prev&&prev.h_m>height&&h<=height&&crossing===null)
   crossing=prev.x_m+(x-prev.x_m)*(prev.h_m-height)/(prev.h_m-h)
  prev=point
 }
 return crossing===null?null:result.lastX_m-crossing
}
if(typeof module!=='undefined')module.exports=approachDistance
