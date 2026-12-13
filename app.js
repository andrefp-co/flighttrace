'use strict'
const $=id=>document.getElementById(id)
const colors=['#55e7c4','#73adff','#ffb477']
const fmt=n=>Number.isFinite(n)?Number(n.toFixed(3)).toString():'—'
const clamp=(n,a,b)=>Math.max(a,Math.min(n,b))
function stamp(t){
  const ds=Math.round(t*10)
  return String(Math.floor(ds/600)).padStart(2,'0')+':'+((ds%600)/10).toFixed(1).padStart(4,'0')
}
function node(tag,text,parent,cls){
  const el=document.createElement(tag)
  el.textContent=text
  if(cls)el.className=cls
  parent.append(el)
  return el
}
function demoCSV(){
  const rows=['time_s,east_m,north_m,height_m,speed_m_s,battery_v,current_a,roll_deg,pitch_deg,satellites,event']
  const events={120:'Takeoff',610:'Survey begins',1230:'Turn into headwind',1860:'Voltage dip',2550:'Return leg',3060:'Touchdown'}
  let east=0,north=0
  for(let i=0;i<=3180;i++){
    const t=i/10,f=clamp((t-12)/294,0,1),a=2*Math.PI*f
    const e=390*Math.sin(a)+80*Math.sin(3*a),n=340*(1-Math.cos(a))+65*Math.sin(4*a)
    const speed=Math.hypot(e-east,n-north)*10
    const air=Math.min(1,f*14,(1-f)*14),dip=Math.exp(-(((t-186)/4)**2))
    const h=air*(66+13*Math.sin(a*2)+4*Math.sin(a*7)+.6*Math.sin(2*t))
    const current=1+air*(6+.7*speed+11*dip+.8*Math.sin(t))
    const volts=16.72-t*.006-current*.026-.65*dip+.035*Math.sin(5*t)
    rows.push([t,e,n,h,speed,volts,current,air*21*Math.sin(4*a),air*6*Math.cos(a*6),16+Math.round(Math.sin(a*3))]
      .map(x=>x.toFixed(4)).join(',')+','+(events[i]||''))
    east=e;north=n
  }
  return rows.join('\n')
}
let data,keys,lanes,stats,start,end,cursor,playing=false,drag=null,route,job=0,worker
function lower(times,t,right=false){
  let l=0,r=times.length
  while(l<r){
    const m=(l+r)>>>1
    if(times[m]<t||(right&&times[m]===t))l=m+1
    else r=m
  }
  return l
}
function nearest(times,t){
  const i=lower(times,t)
  if(!i)return 0
  return i===times.length||t-times[i-1]<times[i]-t?i-1:i
}
function measure(s){
  const lo=lower(s.t,start),hi=lower(s.t,end,true)
  let min=Infinity,max=-Infinity,sum=0,peak
  for(let i=lo;i<hi;i++){
    const v=s.v[i]
    if(v>max){max=v;peak=s.t[i]}
    min=Math.min(min,v);sum+=v
  }
  const count=hi-lo
  return {lo,hi,count,min:count?min:null,max:count?max:null,mean:count?sum/count:null,peak}
}
function show(log,name,demo=false){
  pause();data=log;drag=null
  $('name').textContent=name
  $('type').textContent=(demo?'Synthetic demo':'Local file')+'  /  '+data.source+'  /  '+Object.keys(data.signals).length+' channels'
  $('notice').textContent=data.notes.join(' · ')
  keys=Object.keys(data.signals)
  const priority=['Local height · m','Height · m','Altitude · m','MSL altitude · m','Ground speed · m/s','Battery · V','Roll · °','Pitch · °','Climb · m/s']
  const order=[...new Set([...priority.filter(k=>keys.includes(k)),...keys])]
  $('lanes').replaceChildren()
  lanes=order.slice(0,3).map((key,i)=>{
    const section=node('div','',$('lanes'),'lane'),head=node('div','',section,'lanehead')
    node('span','',head,'dot').style.background=colors[i]
    const select=node('select','',head)
    select.setAttribute('aria-label','Chart '+(i+1))
    for(const k of keys)select.add(new Option(k,k))
    select.value=key
    node('span','',head,'flex')
    const range=node('span','',head,'range'),value=node('strong','',head)
    value.style.color=colors[i]
    const canvas=node('canvas','',section)
    select.onchange=()=>{renderCharts();paint()}
    const at=e=>start+(end-start)*clamp((e.clientX-canvas.getBoundingClientRect().left-52)/Math.max(1,canvas.clientWidth-66),0,1)
    canvas.onpointerdown=e=>{
      pause();canvas.setPointerCapture(e.pointerId)
      cursor=at(e);drag={from:cursor,x:e.clientX};paint()
    }
    canvas.onpointermove=e=>{if(drag){cursor=at(e);paint()}}
    canvas.onpointercancel=()=>{drag=null;paint()}
    canvas.onpointerup=e=>{
      if(!drag)return
      const {from,x}=drag;drag=null;cursor=at(e)
      if(Math.abs(e.clientX-x)>6&&Math.abs(from-cursor)>.01){
        windowTo(Math.min(from,cursor),Math.max(from,cursor))
      }else paint()
    }
    return {canvas,select,value,range,color:colors[i]}
  })
  route=data.path.map(p=>p.t)
  $('events').replaceChildren()
  if(!data.events.length)node('div','No events recorded.',$('events'),'empty')
  for(const ev of data.events.slice(0,500)){
    const btn=node('button','',$('events'))
    node('span',stamp(ev.t),btn);btn.append(document.createTextNode(ev.label))
    btn.onclick=()=>{seek(ev.t);$('events').querySelector('.active')?.classList.remove('active');btn.classList.add('active')}
  }
  $('count').textContent=data.events.length>500?'First 500 of '+data.events.length:data.events.length
  cursor=demo?186:0
  windowTo(0,data.duration)
}
function seek(t){
  pause();cursor=t
  if(t<start||t>end)windowTo(0,data.duration)
  else paint()
}
function windowTo(a,b){
  pause();start=a;end=b;cursor=clamp(cursor,a,b)
  $('scrub').min=start;$('scrub').max=end
  $('interval').textContent=stamp(start)+' – '+stamp(end)
  stats=Object.fromEntries(keys.map(k=>[k,measure(data.signals[k])]))
  $('rows').replaceChildren()
  for(const k of keys){
    const s=stats[k],row=node('tr','',$('rows'))
    for(const v of [k,s.count.toLocaleString(),fmt(s.min),fmt(s.mean),fmt(s.max)])node('td',v,row)
    const cell=node('td','',row)
    if(s.count)node('button',stamp(s.peak),cell).onclick=()=>seek(s.peak)
  }
  const metrics=$('metrics');metrics.replaceChildren()
  function metric(label,value,unit=''){
    const box=node('div','',metrics,'metric')
    node('label',label,box)
    node('small',' '+unit,node('div',value,box))
  }
  metric('Interval',stamp(end-start))
  function best(label,options,prop='max'){
    const k=options.find(k=>stats[k]?.count)
    if(!k)return false
    metric(label,stats[k][prop].toFixed(2),k.split(' · ')[1]);return true
  }
  if(!best('Peak height',['Local height · m','Height · m'])&&!best('Peak altitude',['Altitude · m','MSL altitude · m']))metric('Channels',keys.length)
  if(!best('Top speed',['Ground speed · m/s'])&&!best('Peak roll',['Roll · °']))metric('Samples',Object.values(stats).reduce((n,s)=>n+s.count,0).toLocaleString())
  if(!best('Min battery',['Battery · V'],'min'))metric('Events',data.events.filter(e=>e.t>=start&&e.t<=end).length)
  renderCharts();renderMap();paint()
}
function layer(canvas){
  const w=canvas.clientWidth,h=canvas.clientHeight,dpr=Math.min(2,window.devicePixelRatio||1)
  canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr)
  const cache=document.createElement('canvas')
  cache.width=canvas.width;cache.height=canvas.height
  const c=cache.getContext('2d')
  c.scale(dpr,dpr);c.font='11px monospace';c.lineJoin='round'
  const ctx=canvas.getContext('2d')
  function restore(){
    ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,canvas.width,canvas.height);ctx.drawImage(cache,0,0)
    ctx.scale(dpr,dpr);return ctx
  }
  return {w,h,c,restore}
}
function line(c,x,y,X,Y,color,width=1){
  c.beginPath();c.moveTo(x,y);c.lineTo(X,Y);c.strokeStyle=color;c.lineWidth=width;c.stroke()
}
function dot(c,x,y,r,color){
  c.beginPath();c.arc(x,y,r,0,2*Math.PI);c.fillStyle=color;c.fill()
}
function renderCharts(){
  for(const lane of lanes){
    const {canvas,select,color}=lane,k=select.value,s=data.signals[k]
    const {w,h,c,restore}=layer(canvas),bottom=h-24
    const {lo,hi,min,max,count}=stats[k],pad=(max-min)*.09||1
    const X=t=>52+(t-start)/(end-start)*(w-66),Y=v=>10+(max+pad-v)/(max-min+2*pad)*(bottom-10)
    Object.assign(lane,{restore,X,Y,s,bottom})
    lane.range.textContent=count?fmt(min)+' to '+fmt(max):''
    c.fillStyle='#91a5bb'
    if(!count){c.fillText('No samples in interval',52,40);continue}
    for(let i=0;i<=2;i++){
      const v=min-pad+(max-min+2*pad)*i/2,y=Y(v)
      line(c,50,y,w-14,y,'#263447')
      c.textAlign='right';c.fillText(Number(v.toPrecision(4)).toString(),45,y+4,43)
    }
    const ticks=w<430?3:6
    for(let i=0;i<=ticks;i++){
      const t=start+i*(end-start)/ticks,x=X(t)
      line(c,x,10,x,bottom,'#203042')
      c.textAlign=i===ticks?'right':i?'center':'left'
      c.fillText(end-start<3?t.toFixed(2):stamp(t),x,h-6)
    }
    c.fillStyle='#ffbd8155'
    for(const ev of data.events)if(ev.t>=start&&ev.t<=end)c.fillRect(X(ev.t),10,1,bottom-10)
    // Preserve each pixel's extreme samples in chronological order.
    c.beginPath()
    for(let i=lo;i<hi;){
      let j=i+1,low=i,high=i
      const x=Math.floor(X(s.t[i]))
      while(j<hi&&Math.floor(X(s.t[j]))===x&&s.t[j]-s.t[j-1]<=s.gap){
        if(s.v[j]<s.v[low])low=j
        if(s.v[j]>s.v[high])high=j
        j++
      }
      if(i===lo||s.t[i]-s.t[i-1]>s.gap)c.moveTo(X(s.t[i]),Y(s.v[i]))
      for(const n of [i,Math.min(low,high),Math.max(low,high),j-1])c.lineTo(X(s.t[n]),Y(s.v[n]))
      i=j
    }
    c.strokeStyle=color;c.lineWidth=1.65;c.stroke()
    if(count<120)for(let i=lo;i<hi;i++)dot(c,X(s.t[i]),Y(s.v[i]),2,color)
  }
}
let drawRoute
function renderMap(){
  const {w,h,c,restore}=layer($('map')),pts=data.path
  $('scale').textContent='N ↑'
  for(let x=w/2%28;x<w;x+=28)line(c,x,0,x,h,'#192939')
  for(let y=h/2%28;y<h;y+=28)line(c,0,y,w,y,'#192939')
  if(!pts.length){
    c.fillStyle='#a4b6cd';c.textAlign='center';c.fillText('No valid horizontal positions',w/2,h/2)
    $('coords').textContent='Track unavailable';drawRoute=restore;return
  }
  let left=Infinity,right=-Infinity,top=-Infinity,low=Infinity
  for(const p of pts){left=Math.min(left,p.e);right=Math.max(right,p.e);top=Math.max(top,p.n);low=Math.min(low,p.n)}
  const scale=Math.min((w-62)/Math.max(right-left,1),(h-62)/Math.max(top-low,1))
  const X=p=>w/2+(p.e-(left+right)/2)*scale,Y=p=>h/2-(p.n-(top+low)/2)*scale
  const gap=Math.max(2,5*(route.at(-1)-route[0])/route.length)
  for(const active of [false,true]){
    c.beginPath()
    for(let i=0;i<pts.length;i++){
      const p=pts[i]
      if(active&&(p.t<start||p.t>end))continue
      if(!i||p.t-pts[i-1].t>gap||(active&&pts[i-1].t<start))c.moveTo(X(p),Y(p))
      else c.lineTo(X(p),Y(p))
    }
    c.strokeStyle=active?colors[0]:'#3e5369';c.lineWidth=2;c.stroke()
  }
  dot(c,X(pts[0]),Y(pts[0]),5,'white')
  const meters=10**Math.floor(Math.log10(85/scale)),dist=meters*([5,2,1].find(a=>a*meters*scale<=86)||1)
  line(c,14,h-14,14+dist*scale,h-14,'#b3becd',2);c.fillStyle='#b3becd';c.fillText(fmt(dist)+' m',14,h-20)
  drawRoute=()=>{
    const ctx=restore(),p=pts[nearest(route,cursor)]
    if(Math.abs(p.t-cursor)>gap){$('coords').textContent='No position near cursor';return}
    dot(ctx,X(p),Y(p),15,'#ffb47733');dot(ctx,X(p),Y(p),7,'#101a27');dot(ctx,X(p),Y(p),5,colors[2])
    $('coords').textContent='E '+p.e.toFixed(1)+' m   ·   N '+p.n.toFixed(1)+' m'
  }
}
function paint(){
  $('scrub').value=cursor;$('time').textContent=stamp(cursor)
  for(const {restore,s,value,color,X,Y,bottom,select} of lanes){
    const c=restore(),x=X(cursor),i=nearest(s.t,cursor)
    line(c,x,5,x,bottom,'#bcd0e2')
    if(drag)c.fillStyle='#7bb7ff32',c.fillRect(X(drag.from),5,x-X(drag.from),bottom-5)
    const valid=stats[select.value].count&&s.t[i]>=start&&s.t[i]<=end&&Math.abs(s.t[i]-cursor)<=s.gap
    value.textContent=valid?fmt(s.v[i]):'—'
    if(valid)dot(c,X(s.t[i]),Y(s.v[i]),4,color)
  }
  drawRoute()
}
let frame
function pause(){
  cancelAnimationFrame(frame);playing=false;$('play').textContent='▶';$('play').setAttribute('aria-label','Play')
}
$('play').onclick=()=>{
  if(playing)return pause()
  if(cursor>=end)cursor=start
  playing=true;$('play').textContent='Ⅱ';$('play').setAttribute('aria-label','Pause')
  let then=performance.now()
  function step(now){
    cursor=Math.min(end,cursor+Math.max(0,now-then)*parseFloat($('speed').value)/1000)
    then=now;paint()
    if(cursor>=end)pause()
    else frame=requestAnimationFrame(step)
  }
  frame=requestAnimationFrame(step)
}
$('scrub').oninput=e=>seek(+e.target.value)
$('reset').onclick=()=>windowTo(0,data.duration)
function zoom(f){
  const width=Math.min(data.duration,Math.max(.05,(end-start)*f))
  const a=clamp(cursor-width/2,0,data.duration-width)
  windowTo(a,Math.min(data.duration,a+width))
}
$('plus').onclick=()=>zoom(.5)
$('minus').onclick=()=>zoom(2)
window.onkeydown=e=>{
  if(e.target!==document.body)return
  if(e.code==='Space'){e.preventDefault();$('play').click()}
  if(e.key==='ArrowLeft'||e.key==='ArrowRight')seek(clamp(cursor+(e.key==='ArrowRight'?1:-1)*(end-start)/100,start,end))
}
window.onresize=()=>{if(data){renderCharts();renderMap();paint()}}
function download(parts,ext,type){
  const url=URL.createObjectURL(new Blob(parts,{type})),a=document.createElement('a')
  a.href=url;a.download='flighttrace-'+start.toFixed(2)+'-'+end.toFixed(2)+'.'+ext
  a.click();setTimeout(()=>URL.revokeObjectURL(url),30000)
}
$('save').onclick=()=>{
  const parts=['time_s,channel,value\r\n']
  let chunk=''
  for(const {select} of lanes){
    const key=select.value,{lo,hi}=stats[key],s=data.signals[key]
    if(lanes.find(l=>l.select.value===key).select!==select)continue
    for(let i=lo;i<hi;i++){
      chunk+=s.t[i].toFixed(6)+',"'+key+'",'+s.v[i]+'\r\n'
      if(chunk.length>1000000){parts.push(chunk);chunk=''}
    }
  }
  download([...parts,chunk],'csv','text/csv')
}
$('report').onclick=()=>download([JSON.stringify({
  source:$('type').textContent,interval_seconds:[start,end],notes:data.notes,
  statistics:stats,events:data.events.filter(e=>e.t>=start&&e.t<=end)
},(key,v)=>key==='lo'||key==='hi'?undefined:v,2)],'json','application/json')
function demo(){
  worker?.terminate();job++
  show(Flight.csv(demoCSV()),'Ridgeline survey',true)
}
function loadFile(file){
  if(!file)return
  const id=++job
  worker?.terminate();pause()
  const binary=/\.(ulg|ulog)$/i.test(file.name)
  const fail=msg=>{if(id===job)$('notice').textContent='Log not loaded. '+msg+' Previous view retained.'}
  if(!binary&&!/\.(csv|tsv)$/i.test(file.name))return fail('Choose a PX4 ULog or CSV file.')
  if(file.size>(binary?128:24)*1024*1024)return fail('Limit is 128 MiB for ULog or 24 MiB for CSV.')
  $('notice').textContent='Reading locally…'
  function done(result){
    if(id!==job)return
    worker?.terminate()
    if(result.error)fail(result.error)
    else show(result,file.name)
  }
  if(location.protocol==='file:'||!window.Worker){
    file.arrayBuffer().then(buf=>done(binary?Flight.ulog(buf):Flight.csv(new TextDecoder().decode(buf)))).catch(e=>fail(e.message))
  }else{
    worker=new Worker('reader.js')
    worker.onmessage=e=>done(e.data)
    worker.onerror=()=>fail('Reader unavailable. Try reloading the page.')
    worker.postMessage({file,binary})
  }
}
$('demo').onclick=demo
$('open').onclick=()=>$('file').click()
$('file').onchange=e=>{loadFile(e.target.files[0]);e.target.value=''}
window.ondragover=e=>{e.preventDefault();document.body.classList.add('drop')}
window.ondragleave=()=>document.body.classList.remove('drop')
window.ondrop=e=>{e.preventDefault();window.ondragleave();loadFile(e.dataTransfer.files[0])}
demo()
