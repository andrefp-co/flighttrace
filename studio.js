'use strict'
const $=id=>document.getElementById(id)
const {rad,clamp}=Aero
const presets=[Aero.defaults,{mass:520,span:9.1,root:1.51,taper:.75,power:80,speed:45},{mass:670,span:17.6,root:1.34,taper:.35,power:70,cd0:.019,e:.9,speed:39}]
const inputs={},levers={},held=new Set()
const channels={h:'Altitude · m',v:'Airspeed · m/s',climb:'Climb · m/s',n:'Load · g',q:'Dynamic pressure · Pa',lift:'Lift · N',drag:'Drag · N',cl:'Lift coefficient',cd:'Drag coefficient',thrust:'Thrust · N',alpha:'Angle of attack · °',bank:'Bank · °',agl:'Clearance · m'}
let p,rows=[],pin=null,index=0,s,commands={},faces,preview,view=0,running=false,ready=false,dirty=true,hud=true
let replay=false,orbit=.49,elev=.24,zoom=1,drag=null,tick=0,last=0,elapsed=0
const cad={hidden:new Set(),explode:false,ortho:false,cad:true}
const fields=[
  ['Airframe',['mass','Mass · kg'],['span','Span · m'],['root','Root chord · m'],['taper','Taper ratio'],['sweep','LE sweep · °']],
  ['Surface geometry',['dihedral','Dihedral · °'],['thickness','Thickness · %'],['tailSpan','Tail span · m']],
  ['Initial conditions',['height','Altitude MSL · m'],['speed','Airspeed · m/s'],['heading','Heading · °'],['east','East wind · m/s'],['north','North wind · m/s']],
  ['Aerodynamics & power',['power','Shaft power · kW'],['cd0','Zero-lift drag'],['e','Oswald factor'],['clmax','Peak lift coefficient']]
]
function add(parent,tag,text){
  const el=document.createElement(tag)
  if(text!=null)el.textContent=text
  parent.append(el)
  return el
}
for(const [title,...list] of fields){
  const box=add($('settings'),'details')
  box.open=title==='Airframe'||title==='Initial conditions'
  add(box,'summary',title)
  for(const [k,name] of list){
    const input=inputs[k]=add(add(box,'label',name),'input')
    input.type='number';input.step=['cd0'].includes(k)?.001:['e','root','taper','tailSpan'].includes(k)?.01:1
    ;[input.min,input.max]=Aero.limits[k]
    input.oninput=()=>{$('preset').selectedIndex=3;previewSettings();dirty=true}
  }
}
for(const [k,name,min,max,unit] of [['throttle','Power',0,100,'%'],['alpha','AoA',-7,23,'°'],['bank','Bank',-65,65,'°']]){
  const label=add($('levers'),'label')
  add(label,'span',name)
  const range=add(label,'input'),out=add(label,'output')
  Object.assign(range,{type:'range',min,max,step:.1})
  levers[k]={range,out,unit}
  range.oninput=()=>{commands[k]=+range.value/(k==='throttle'?100:1);sync();dirty=true}
}
function sync(){
  for(const [k,{range,out,unit}] of Object.entries(levers)){
    range.value=commands[k]*(k==='throttle'?100:1)
    out.value=(+range.value).toFixed(k==='throttle'?0:1)+unit
  }
}
for(const [key,label] of Object.entries(channels))$('channel').add(new Option(label,key))
function canvas(id){
  const el=$(id),w=el.clientWidth,h=el.clientHeight,d=Math.min(2,devicePixelRatio||1)
  if(el.width!==Math.round(w*d)||el.height!==Math.round(h*d)){
    el.width=Math.round(w*d);el.height=Math.round(h*d)
  }
  const ctx=el.getContext('2d')
  ctx.setTransform(d,0,0,d,0,0);ctx.clearRect(0,0,w,h)
  return [ctx,w,h]
}
function read(){return Aero.check(Object.fromEntries(Object.keys(inputs).map(k=>[k,inputs[k].valueAsNumber])))}
function populate(a){
  for(const k in inputs)inputs[k].value=a[k]
  previewSettings()
}
function previewSettings(){
  try{
    const a=read(),d=Aero.design(a),t=Aero.trim(a);$('preset').value=Object.keys(inputs).every(k=>a[k]===Aero.defaults[k])?$('preset').options[0].value:$('preset').value
    preview=Airframe.mesh(a);$('dimensions').textContent='Span '+a.span.toFixed(2)+' m   /   Root '+a.root.toFixed(2)+' m   /   Tip '+(a.root*a.taper).toFixed(2)+' m   /   Wing loading '+d.loading.toFixed(1)+' N/m²'
    const [ctx,w,h]=canvas('blueprint')
    Airframe.draw(ctx,preview,w/2,h*.54,Math.min(w*.86/a.span,h/8),0,Math.PI/2)
    $('spec').replaceChildren()
    for(const [label,value] of [['Area · m²',d.area],['Aspect',d.ar],['Peak L/D',d.ld]])add(add($('spec'),'span',label),'b',value.toFixed(2))
    $('error').textContent=t.ok?'':'Level trim unavailable. Check speed, mass and power.'
  }catch(e){$('error').textContent=e.message}
}
function setRunning(value){
  replay=false;running=value;elapsed=0;held.clear()
  $('play').textContent=running?'Ⅱ Pause':'▷ Fly'
  dirty=true
}
function capture(state){
  const a=Aero.loads(p,state),ground=Scenery.ground(state)
  return {...state,...a,agl:state.h-ground}
}
function seek(i){
  boundary=false
  setRunning(false);index=clamp(i,0,rows.length-1);s=rows[index]
  commands={alpha:s.alpha,bank:s.bank,throttle:s.throttle};sync()
}
function launch(a,record){
  const initial=Aero.start(a)
  if(Scenery.ground(initial)>=initial.h)throw Error('Initial altitude is below terrain.')
  p={...a};faces=Airframe.mesh(p);rows=record||[capture(initial)]
  seek(record?record.length-1:0);$('error').textContent=''
}
function apply(){
  try{launch(read());if(view===3||view===4)setView(0)}
  catch(e){$('error').textContent=e.message}
}
function start(){
  if(!ready)return false
  const reason=Aero.stop(s,Scenery.ground(s))
  if(reason||s.t>=1800){$('alert').textContent='Restart or scrub to an earlier time';return false}
  boundary=false
  rows.length=index+1
  if(view>=3)setView(0)
  setRunning(true)
  return true
}
function advance(){
  for(const [k,a,b,rate,min,max] of [['bank','ArrowRight','ArrowLeft',30,-65,65],['alpha','ArrowUp','ArrowDown',4,-7,23],['throttle','KeyW','KeyS',.35,0,1]]){
    commands[k]=clamp(commands[k]+(Number(held.has(a))-Number(held.has(b)))*rate*Aero.dt,min,max)
  }
  s=Aero.step(p,s,commands)
  const reason=Aero.stop(s,Scenery.ground(s))
  if(reason==='Terrain boundary'){
    s=rows[index];setRunning(false);$('alert').textContent=reason;boundary=true;return
  }
  if(reason||s.t>=1800||s.t-rows[index].t>=.09999){
    rows.push(capture(s));index++
    if(reason||s.t>=1800)setRunning(false)
  }
}
let boundary=false
function trim(){
  const t=Aero.trim(p,s.h,s.v)
  if(!t.ok){$('alert').textContent='No level trim at this speed';return}
  commands={bank:0,alpha:t.alpha,throttle:t.throttle};sync()
}
function setView(i){
  if(typeof desk==='function')desk(i===3?'model':'fly')
  cad.ortho=false
  if(i>=3)setRunning(false)
  view=i;orbit=i===3?2.48:i===0?.49:0;elev=i===3?.58:.24;zoom=1;dirty=true
  Array.from($('views').children).forEach((b,j)=>b.setAttribute('aria-pressed',i===j))
}
Array.from($('views').children).forEach((b,i)=>b.onclick=()=>setView(i))
$('apply').onclick=apply
$('restore').onclick=()=>{$('preset').selectedIndex=0;populate(Aero.defaults);apply()}
$('preset').onchange=()=>{populate({...Aero.defaults,...presets[$('preset').selectedIndex]});apply()}
$('restart').onclick=()=>launch(p)
$('play').onclick=()=>running?setRunning(false):start()
$('trim').onclick=trim
$('turn').onclick=()=>{
  const t=Aero.trim(p,s.h,s.v,commands.bank)
  if(!t.ok||t.alpha>23){$('alert').textContent='No trim at requested bank';return}
  commands.alpha=t.alpha;commands.throttle=t.throttle;sync()
}
$('batch').onclick=()=>{
  if(start()){
    for(let i=0;i<3000&&running;i++)advance()
    if(running&&s.t>rows[index].t+.0001){rows.push(capture(s));index++}
    setRunning(false);sync()
  }
}
$('pin').onclick=()=>{
  pin=pin?null:{p:{...p},rows:rows.slice()}
  dirty=true
}
$('time').oninput=e=>seek(+e.target.value)
$('channel').onchange=()=>dirty=true
$('plot').onclick=e=>seek(Math.round(clamp((e.offsetX-49)/($('plot').clientWidth-60),0,1)*Math.max(rows.length-1,(pin?.rows.length||0)-1)))
$('help').onclick=()=>{setRunning(false);$('guide').showModal()}
$('export').onclick=()=>{setRunning(false);$('files').showModal()}
$('hud').onclick=()=>{hud=!hud;$('hud').setAttribute('aria-pressed',hud);dirty=true}
$('full').onclick=()=>document.fullscreenElement?document.exitFullscreen():$('stage').requestFullscreen()
const display=$('display')
display.onpointerdown=e=>{drag=[e.clientX,e.clientY,orbit,elev];display.setPointerCapture(e.pointerId)}
display.onpointermove=e=>{
  if(!drag||![0,3].includes(view))return
  orbit=drag[2]+(e.clientX-drag[0])*.009;elev=clamp(drag[3]+(e.clientY-drag[1])*.005,.02,view===3?1.57:.67);dirty=true
}
display.onlostpointercapture=()=>drag=null
display.ondblclick=()=>setView(view)
display.onwheel=e=>{
  if(view===4)return
  e.preventDefault();zoom=clamp(zoom*Math.exp(-e.deltaY*.001),.55,view===2?18:1.85);dirty=true
}
window.onkeydown=e=>{
  if($('sim').hidden||document.querySelector('dialog[open]')||e.ctrlKey||e.metaKey||e.altKey||e.target.matches('input[type=number],input[type=text],#projectName,select,textarea'))return
  if(['Space','ArrowRight','ArrowLeft','ArrowUp','ArrowDown','KeyW','KeyS','KeyT'].includes(e.code)){
    e.preventDefault()
    if(e.code==='Space'){if(!e.repeat)(replay?setRunning(false):$('play').click())}
    else if(e.code==='KeyT')trim()
    else held.add(e.code)
  }
}
window.onkeyup=e=>held.delete(e.code)
window.onblur=()=>{held.clear();if(running||replay)setRunning(false)}
window.onresize=()=>{dirty=true;previewSettings()}
function time(t){const n=Math.floor(t*10+.00001);return String(Math.floor(n/600)).padStart(2,'0')+':'+(n%600/10).toFixed(1).padStart(4,'0')}
function heading(a){return ((a/rad%360)+360)%360}
function instrument(c,w,h){
  c.save();c.shadowColor='#000';c.shadowBlur=4;c.strokeStyle='white';c.fillStyle='white';c.textAlign='center';c.lineWidth=1
  const cx=w/2,cy=h*.45,hdg=heading(s.psi+orbit)
  c.font='12px monospace'
  c.beginPath()
  for(let i=Math.floor(hdg)-30;i<hdg+30;i++){
    if(i%5)continue
    const x=cx+(i-hdg)*Math.min(7,w/90)
    c.moveTo(x,56);c.lineTo(x,i%10===0?46:51)
    if(i%10===0)c.fillText(String((360+i)%360).padStart(3,'0'),x,40)
  }
  c.stroke()
  c.fillText('▼',cx,70)
  for(const [left,value,unit,gap] of [[true,s.v,'TAS m/s',5],[false,s.h,'MSL m',100]]){
    const x=left?49:w-49
    c.font='11px monospace';c.fillText(unit,x,cy-79)
    for(let i=-2;i<=2;i++){
      const v=(Math.floor(value/gap)+i)*gap,y=cy+(value-v)*29/gap
      if(Math.abs(y-cy)<17||Math.abs(y-cy)>68)continue
      c.fillText(v,x,y+4);c.fillRect(x+(left?20:-29),y,9,1)
    }
    c.fillStyle='#111e';c.fillRect(x-34,cy-14,68,28);c.strokeRect(x-34,cy-14,68,28)
    c.fillStyle='white';c.font='bold 16px monospace';c.fillText(value.toFixed(left?1:0),x,cy+6)
  }
  if(view===1){
    c.translate(cx,h/2);c.rotate(-s.bank*rad)
    c.beginPath();c.arc(0,0,7,0,Math.PI*2);c.moveTo(-28,0);c.lineTo(-7,0);c.moveTo(7,0);c.lineTo(28,0);c.stroke()
  }
  c.restore()
}
function graph(c,w,h,lines,x,y,minX,maxX,mark){
  const all=lines.flat().map(r=>r[y])
  let lo=Infinity,hi=-Infinity
  for(const v of all){lo=Math.min(lo,v);hi=Math.max(hi,v)}
  const pad=Math.max(.01,(hi-lo)*.13,Math.abs(hi)*.001)
  lo-=pad;hi+=pad
  const X=t=>49+(w-60)*(t-minX)/(maxX-minX||1),Y=v=>h-22-(h-36)*(v-lo)/(hi-lo)
  c.font='10px monospace';c.fillStyle='#aaa';c.textAlign='right'
  for(let j=0;j<=3;j++){
    const v=lo+(hi-lo)*j/3
    c.fillText(v.toFixed(hi-lo<5?2:1),45,Y(v)+3)
    const bg=c.createRadialGradient(w*.5,h*.42,0,w*.5,h*.4,w*.69)
    bg.addColorStop(0,'#3e3e3e');bg.addColorStop(1,'#131313');c.fillStyle=bg;c.fillRect(0,0,w,h)
    c.fillStyle='#ffffff19';c.fillRect(49,Y(v),w-60,1);c.fillStyle='#aaa'
    const t=minX+(maxX-minX)*j/3
    c.fillText(t.toFixed(1)+(x==='t'?'s':' m/s'),X(t)+7,h-3)
  }
  lines.forEach((line,i)=>{
    c.beginPath();c.strokeStyle=i?'#aaa':'#fff';c.lineWidth=1.6;c.setLineDash(i?[5,4]:[])
    for(const r of line)c.lineTo(X(r[x]),Y(r[y]))
    c.stroke()
  })
  c.setLineDash([])
  if(mark!=null){c.fillStyle='#eee';c.fillRect(X(mark),9,1,h-28)}
}
$('replay').onclick=()=>{
  if(replay){setRunning(false);return}
  if(rows.length<2)return
  if(view>=3)setView(0)
  seek(index===rows.length-1?0:index)
  replay=true
}
function render(){
  $('replay').disabled=rows.length<2
  $('replay').textContent=replay?'Stop':'Replay'
  const [c,w,h]=canvas('display'),a=Aero.loads(p,s)
  const [lon,lat]=Scenery.geo(s)
  $('coords').textContent=view>=3?'':lat.toFixed(4)+'° N   '+Math.abs(lon).toFixed(4)+'° W'
  $('tag').textContent=['TETON RANGE  /  WY','FLIGHT PATH','GROUND TRACK','CONCEPT SURFACE','LEVEL FLIGHT  /  LIFT TO DRAG'][view]
  $('hint').textContent=['Drag to orbit  ·  Scroll to zoom','T  Level trim   /   W S  Power','North up  ·  Scroll to zoom','Preview  /  Drag to orbit  ·  Scroll to zoom',''][view]
  if(view===3){
    const bg=c.createRadialGradient(w*.5,h*.42,0,w*.5,h*.4,w*.69)
    bg.addColorStop(0,'#3e3e3e');bg.addColorStop(1,'#131313');c.fillStyle=bg;c.fillRect(0,0,w,h)
    c.fillStyle='#ffffff19'
    for(let i=0;i<w;i+=24)for(let j=0;j<h;j+=24)c.fillRect(i,j,1.3,1.3)
    const span=clamp(+inputs.span.value||11,7,19)
    const scale=zoom*Math.min(w*.8/span,h/11)*(cad.explode?.74:1)
    Airframe.draw(c,preview,w/2,h*.5,scale,orbit,elev,0,0,cad)
    if(cad.ortho&&orbit===0&&elev===Math.PI/2&&!cad.explode&&!cad.hidden.has(2)){
      const y=h/2-3.24*scale,l=w/2-span*scale/2,r=w-l
      const tipY=h/2-(1.05-span/2*Math.tan(+inputs.sweep.value*rad))*scale
      c.strokeStyle='#bbb';c.lineWidth=1;c.fillStyle='#eee';c.font='12px monospace';c.textAlign='center'
      c.beginPath();c.moveTo(l,y);c.lineTo(r,y)
      for(const x of [l,r]){
        c.moveTo(x,y-7);c.lineTo(x,tipY-5);c.moveTo(x-4,y+4);c.lineTo(x+4,y-4)
      }
      c.stroke();c.fillText((span*1000).toFixed(1)+' mm',w/2,y-8)
    }
  }else if(view===4){
    const curve=Aero.polar(p),best=curve.reduce((a,b)=>a.ld>b.ld?a:b)
    const lines=[curve]
    if(pin)lines.push(Aero.polar(pin.p))
    c.save();c.translate(10,50);graph(c,w-20,h-115,lines,'v','ld',15,110,best.v);c.restore()
    $('hint').textContent='Peak L/D '+best.ld.toFixed(2)+' at '+best.v+' m/s · '+p.height+' m MSL'+(pin?' · Dashed reference':'')
  }else if(view===2)Scenery.plan(c,w,h,s,rows.slice(0,index+1),zoom)
  else{
    Scenery.landscape(c,w,h,s,s.psi+orbit,view===1?Math.tan(s.gamma):-elev*.76)
    if(view===0)Airframe.draw(c,faces,w/2,h*.59,Math.min(w*.55/p.span,h*.128)*zoom,orbit,elev,s.bank*rad,s.gamma+s.alpha*rad,{phase:s.t*44})
    if(hud)instrument(c,w,h)
  }
  $('alert').textContent=boundary?'Terrain boundary':Aero.stop(s,Scenery.ground(s))||(s.t>=1800?'30 minute limit':a.stall?'Beyond peak lift':'')
  $('clock').value=time(s.t);$('time').max=rows.length-1;$('time').value=index
  $('pin').textContent=pin?'Unpin':'Pin run';$('ref').textContent=pin?'-- Reference':''
  const nums=[['TAS · m/s',s.v],['MSL · m',s.h],['AGL · m',s.h-Scenery.ground(s)],['Climb · m/s',a.climb],['Heading · °',heading(s.psi)],['Load · g',a.n]]
  nums.forEach(([label,v],i)=>{
    const el=$('numbers')
    if(!el.children[i])add(add(el,'span',label),'b')
    el.children[i].lastChild.textContent=v.toFixed(i===3||i===5?2:1)
  })
  const [ctx,pw,ph]=canvas('plot')
  graph(ctx,pw,ph,pin?[rows,pin.rows]:[rows],'t',$('channel').value,0,Math.max(1,rows.at(-1).t,pin?.rows.at(-1).t||0),s.t)
}
function loop(now){
  if(replay){
    elapsed+=Math.min(.2,(now-last)/1000)*parseFloat($('rate').value)
    while(index<rows.length-1&&elapsed>=rows[index+1].t-s.t){
      elapsed-=rows[index+1].t-s.t
      s=rows[++index];commands={alpha:s.alpha,bank:s.bank,throttle:s.throttle};sync()
    }
    if(index===rows.length-1)setRunning(false)
    dirty=true
  }else if(running){
    elapsed+=Math.min(.2,(now-last)/1000)*parseFloat($('rate').value)
    while(running&&elapsed>=Aero.dt){elapsed-=Aero.dt;advance()}
    sync();dirty=true
  }
  if(dirty&&ready&&!$('sim').hidden&&now-tick>=32){render();dirty=false;tick=now}
  last=now;requestAnimationFrame(loop)
}
function pack(run){
  return {p:run.p,rows:run.rows.map(r=>Object.fromEntries(['x','y','h','v','gamma','psi','alpha','bank','throttle','t'].map(k=>[k,r[k]])))}
}
function unpack(run){
  const params={...Aero.defaults,...Object.fromEntries(Object.keys(inputs).filter(k=>Object.hasOwn(run.p,k)).map(k=>[k,run.p[k]]))}
  Aero.start(params)
  if(!Array.isArray(run.rows)||!run.rows.length||run.rows.length>20000)throw Error('Invalid run length')
  const clean=pack(run).rows
  let prior=-1
  for(const r of clean){
    if(Object.keys(r).length!==10||!Object.values(r).every(Number.isFinite)||r.t<=prior||r.t<0||r.t>1801||
      Math.abs(r.bank)>65||r.throttle<0||r.throttle>1||Math.abs(r.alpha)>25||Math.abs(r.gamma)>1.4||
      Math.abs(r.psi)>2000||r.v<10||r.v>125||r.h>9600||r.h<0||!Number.isFinite(Scenery.ground(r)))throw Error('Invalid project data')
    prior=r.t;Object.assign(r,Aero.loads(params,r),{agl:r.h-Scenery.ground(r)})
  }
  return {p:params,rows:clean}
}
$('open').onclick=()=>{setRunning(false);$('file').click()}
$('file').onchange=async e=>{
  const file=e.target.files[0]
  if(!file)return
  e.target.value=''
  try{
    if(file.size>16000000)throw Error('Project too large')
    const data=JSON.parse(await file.text())
    if(data.version!=='SWORT-1')throw Error('Expected a FlightTrace project')
    const run=unpack(data),base=data.pin?unpack(data.pin):null
    const saved=validateProject(data.workspace)
    launch(run.p,run.rows);pin=base;$('preset').selectedIndex=3;populate(saved.draft||p);setView(0);restoreProject(saved)
  }catch(err){alert(err.message)}
}
function option(label,name,type,make){
  add($('formats'),'button',label).onclick=()=>{
    const url=URL.createObjectURL(new Blob([make()],{type}))
    const link=document.createElement('a');link.href=url;link.download='swort-'+name;link.click()
    setTimeout(()=>URL.revokeObjectURL(url),30000)
  }
}
function saveProject(){return JSON.stringify({version:'SWORT-1',workspace:projectState(),...pack({p,rows}),pin:pin&&pack(pin)})}
option('Project   /   Settings, replay and reference','project.json','application/json',saveProject)
function telemetryText(){return [
 'time_s,lat,lon,altitude_m,agl_m,airspeed_mps,speed_mps,climb_m_s,roll_deg,pitch_deg,yaw_deg,alpha_deg,throttle,load_g,rho_kg_m3,q_pa,cl,cd,lift_n,drag_n,thrust_n',
 ...rows.map(r=>{const [lon,lat]=Scenery.geo(r),u=r.v*Math.cos(r.gamma)
 return [r.t,lat,lon,r.h,r.agl,r.v,Math.hypot(u*Math.sin(r.psi)+p.east,u*Math.cos(r.psi)+p.north),r.climb,r.bank,r.gamma/rad+r.alpha,heading(r.psi),r.alpha,r.throttle,r.n,r.rho,r.q,r.cl,r.cd,r.lift,r.drag,r.thrust].map(n=>n.toFixed(7)).join(',')})].join('\n')}
option('Telemetry   /   CSV for MATLAB or Log analysis','flight.csv','text/csv',telemetryText)
option('Flight path   /   Google Earth KML','track.kml','application/vnd.google-earth.kml+xml',()=>'<kml xmlns="http://www.opengis.net/kml/2.2"><Placemark><name>SWORT simulation</name>'+(rows.length===1?'<Point>':'<LineString>')+'<altitudeMode>absolute</altitudeMode><coordinates>'+rows.map(r=>Scenery.geo(r).join(',')).join(' ')+'</coordinates>'+(rows.length===1?'</Point>':'</LineString>')+'</Placemark></kml>')
option('Aircraft surface   /   Wavefront OBJ','concept.obj','text/plain',()=>Airframe.obj(faces))
option('Performance   /   Speed sweep CSV','performance.csv','text/csv',()=>['tas_mps,drag_n,lift_drag,required_propulsive_kw,excess_power_climb_mps,alpha_deg,area_m2',...Aero.polar(p).map(r=>Object.values(r).join(','))].join('\n'))
populate(Aero.defaults)
$('alert').textContent='Loading elevation grid'
Scenery.load().then(()=>{
  ready=true;launch(Aero.defaults);if(location.hash==='#bus-study')busStudy();requestAnimationFrame(loop)
}).catch(err=>{$('alert').textContent='Terrain unavailable. Reload the page.';console.error(err)})
