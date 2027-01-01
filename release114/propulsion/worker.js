// Isolated comparison worker. The catalog installation has a separate solver.
// No telemetry inputs, control outputs, or changes to the open CAD project.
;(()=>{
const D=11,diameter=D*.0254
// Derived paired sea-level map in m/s, N and shaft W at each RPM.
// Normalize before performing the same J and RPM interpolation as the batch model.
const knots=__CURVE__
const prop={point(rpm,J){
 const a=knots[rpm],n=rpm/60,ax=J*n*diameter
 if(ax>a.at(-1)[0])return null
 let i=0,h=a.length-1
 while(h-i>1){const j=(h+i)>>1;if(a[j][0]>ax)h=j;else i=j}
 const lo=a[i],hi=a[h],f=(ax-lo[0])/(hi[0]-lo[0])
 return [(lo[1]+f*(hi[1]-lo[1]))/(2*1.225*n*n*diameter**4),
         (lo[2]+f*(hi[2]-lo[2]))/(2*1.225*n**3*diameter**5)]
}}
const cache=new Map()
function tables(curve,opt){
 const {nMotor,D,kv,R,I0,escEff,maxI,maxW,ambient,fanFactor}=opt,id=JSON.stringify(opt)
 if(cache.has(id))return cache.get(id)
 const rho=1.225*288.15/(273.15+ambient)*(1-.0065*14/288.15)**5.25588
 const d=D*.0254,lim=Math.min(Math.floor(150000/D),13000),wm=R*(1+.00393*(85-20))
 // 0.25 m/s axial spacing. For each speed map monotonically increasing thrust to the shaft operating point.
 const nv=128,nt=256,w=new Float64Array((nv+1)*nt),v=new Float64Array(w.length),a=new Float64Array(w.length),rpm=new Float64Array(w.length)
 for(let iv=0;iv<=nv;iv++){
  let last=null,ip=0
  for(let r=1000;r<=lim;r+=100){
   const ax=iv/4,n=r/60,J=ax/(n*d),lo=Math.floor(r/1000)*1000,l=curve.point(lo,J),h=curve.point(lo+1000,J)
   if(!h||!l)continue
   const mix=(x,y)=>x+(y-x)*(r-lo)/1000
   const T=mix(l[0],h[0])*rho*n*n*d**4*nMotor*fanFactor
   const P=mix(l[1],h[1])*rho*n**3*d**5
   const E=r/kv,I=P/E+I0,V=E+I*wm
   if(I<=0||P<0||T<=0)continue
   if(I>maxI||I*V>maxW)break
   let q=[T,P,I,V,r]
   if(!last)last=q
   while(ip<nt&&ip/10<=T){
    const z=iv*nt+ip
    // At the first positive tabulated point, charge its full power even for lower requests.
    const f=T===last[0]?1:(ip/10-last[0])/(T-last[0])
    a[z]=last[2]+f*(I-last[2]);v[z]=last[3]+f*(V-last[3]);rpm[z]=last[4]+f*(r-last[4])
    w[z]=nMotor*a[z]*v[z]/escEff
    ip++
   }
   last=q
  }
  if(!ip)throw Error('Missing prop data at '+iv/4)
  while(ip<nt){const z=iv*nt+ip++;w[z]=v[z]=a[z]=rpm[z]=1e6}
 }
 const t={w,v,a,rpm};cache.set(id,t);return t
}
function drive(curve,opt,p,heat,trace){
 const {w,v,a,rpm}=tables(curve,opt)
 const ohm0=p.mohm/1000,usable=p.wh*(1-p.reserve/100),floorV=.8*p.volts
 if(p.amps!==45||p.volts!==22.2||Math.abs(usable-63.936)>1e-6)throw Error('Wrong model')
 return function supply(request,axial,usedWh,tempC,fraction,buf=null,off=0){
  const depth=Math.max(0,Math.min(1,usedWh/p.wh)),openV=p.volts*(1-.12*depth-.1*depth**5)
  const R=.002+ohm0*(1+.015*Math.max(0,25-tempC))
  const curLimit=Math.min(45,96*Math.max(0,Math.min(1,(p.limit-tempC)/10)))
  const avail=Math.max(0,usable-usedWh),headA=Math.max(0,(openV-floorV)/R),energyA=avail<1e-9?0:avail*3600/(openV*.005)
  const cap=Math.min(curLimit,headA,energyA),allowed=cap*(openV-cap*R),d=Math.max(axial,0)*4
  if(d>=128||!Number.isFinite(request))throw Error('Outside prop map')
  const i=d|0,ix=i*256,x=d-i
  const sample=(t,j)=>t[ix+j]+x*(t[ix+j+256]-t[ix+j])
  let j=Math.ceil(10*Math.max(0,request))
  if(j>255)throw Error('Thrust request out of bounds')
  function allowedAt(k){
   const watts=p.aux+sample(w,k)
   if(watts>allowed)return false
   const bus=.5*(openV+Math.sqrt(Math.max(0,openV*openV-4*R*watts)))
   return sample(v,k)<=.97*bus
  }
  const full=allowedAt(j)
  let thrust=request
  if(!full){
   let low=-1,high=j
   while(high-low>1){const mid=(high+low)>>1;if(allowedAt(mid))low=mid;else high=mid}
   j=low;thrust=Math.max(0,j/10)
  }
  const demand=p.aux+(j<0||request<=0?0:sample(w,j)),watts=Math.min(demand,allowed)
  const amps=Math.min(cap,2*watts/(openV+Math.sqrt(Math.max(0,openV**2-4*R*watts)))),busV=openV-amps*R
  const lossW=amps*amps*R,H=buf||heat.init(tempC,p.ambient),z=heat.exchange(p.ambient,axial,tempC,H[off],H[off+1],H[off+2],lossW-.002*amps*amps)
  const unservedW=Math.max(0,p.aux-watts)
  if(buf){
   trace.peak=Math.max(trace.peak,amps);trace.minV=Math.min(trace.minV,busV);trace.maxUnserved=Math.max(trace.maxUnserved,unservedW)
   if(j>=0){trace.motorA=Math.max(trace.motorA,sample(a,j));trace.rpm=Math.max(trace.rpm,sample(rpm,j));trace.mar=Math.min(trace.mar,.97*busV-sample(v,j))}
  }
  const status=energyA===0?'Reserve':tempC>=p.limit?'Thermal cutoff':headA===0?'Undervoltage':full?'Estimated':'Drive limited'
  return {openV,ohm:R,lossW,busV,dWh:openV*amps/3600,dTemp:z[0],heat107:z,status,usedWh,tempC,remainingPct:100*(1-usedWh/p.wh),amps,marginA:cap-amps,requestN:request,thrust,demand,watts,unservedW}
 }
}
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
const nMotor=2
const axis=40,station=580
const parts=[{id:'E40 removed',x:650.85,y:0,z:22,kg:-.154},{id:'Duct closeout',x:690,y:0,z:22,kg:.03}]
for(const side of [-1,1]){
 const y=side*660
 parts.push({id:'AT3520 '+side,x:station,y,z:axis,kg:.218},{id:'adapter, prop and mount '+side,x:600,y,z:axis,kg:.092})
}
parts.push({id:'second ESC and routing',x:390,y:0,z:22,kg:.08})
const trace={}
const kit={...api,build(q){
 const b=api.build({...q,deltaParts:[...q.deltaParts,...parts],shape:{dx:-155,dy:0,w:4,r:0},gearCdA:.0037+.003})
 const m={...b.m,staticThrust:25*q.fanFactor,jetSpeed:110,motor:[(b.a.cgMm[0]-station)/1000,-b.a.cgMm[1]/1000,(b.a.cgMm[2]-axis)/1000]}
 const spec={nMotor,D,kv:550,R:.031,I0:1.1,escEff:.95,maxI:50,maxW:1100,ambient:q.ambient,fanFactor:q.fanFactor}
 const supply=drive(prop,spec,b.pack,__heat107,trace)
 return {...b,m,supply}
}}

const deltas=__DELTAS__
function simulatePair(key){
 if(!Array.isArray(key)||key.length!==9||!key.every(Number.isFinite))throw Error('Invalid scenario.')
 const [i,speed,ambient,mohm,aux,fanFactor,g,x,climb]=key
 if(!Number.isInteger(i)||i<0||i>=5832||!Number.isInteger(speed)||speed<13||speed>21||
    ![0,25,45,55].includes(ambient)||![20,45,80].includes(mohm)||![21.7,60.25,86.8].includes(aux)||
    ![.75,.9,1].includes(fanFactor)||!([0,125].includes(g))||!(g?[200,710]:[335]).includes(x)||
    ![2,4].includes(climb))throw Error('Inputs outside the frozen scenario grid.')
 const cfg={...baseDesign(),upgrade:true,ambient,mohm,aux,fault:'none',deltas}
 cfg.board.massG=7
 cfg.block={x:100,y:100,z:g/10,rho:1000,station:x}
 const opts={v109:14.1,clearance:1.40,speed,rotate:Math.min(18.5,speed-.5),climb,fanFactor,short108:true,correction:0,fixed:false}
 Object.assign(trace,{peak:0,minV:99,maxUnserved:0,rpm:0,motorA:0,mar:99})
 const {result:r,rows,power:p,kg,cgMm,events}=runCase(kit,'R23',opts,cfg,true)
 const stop=r.end==='Roll complete',dist=stop?approachDistance(rows,r):null
 const gate=stop&&dist>0&&dist<120&&r.mainSink_mps>0&&r.mainSink_mps<=.35&&r.peakNormal_g<=3&&r.elevonReserve_deg>=3&&trace.maxUnserved<1e-6&&trace.minV>=17.75999&&trace.peak<=45&&r.peakTemp_C<60&&r.Wh<=63.936001
 // A rejected trim has no transient electrical history.
 if(trace.minV===99)for(const k of Object.keys(trace))trace[k]=null
 return {i,auxW:p.inputW,reads:r.guard113?.reads,flare:r.guard113?.flareReads,loss:r.guard113?.lost,startC:r.startTemp_C,levelMin:stop?Math.min(...rows.filter(r=>r.phase==='Level').map(r=>r.h_m)):null,end:r.end,kg,cg:cgMm[0],head:r.climbHeadroom_N,lv:events?.Level?.t_s,dist,peakG:r.peakNormal_g,sink:r.mainSink_mps,elev:r.elevonReserve_deg,Wh:r.Wh,peakC:r.peakTemp_C,residual:r.heatResidual_J,peakV:r.maxSpeed_mps,alpha:r.maxAlpha_deg,gear:r.liftoffX_m,gate:+gate,...trace}
}

if(typeof module!=='undefined')module.exports=simulatePair
else self.onmessage=({data})=>{
 try{postMessage({sample:simulatePair(data)})}
 catch(e){postMessage({error:e.message})}
}
})()
