'use strict';
(() => {
 const $=id=>document.getElementById(id);
 const board=XRT23.board, files=XRT23.files, api=XRTelemetry;
 const rows=api.demo(), last=rows.length-1;
 const config={
   SOURCE_TX:['#69bcff','Source UART','J1 carries a synthetic 3.3 V TX signal through R1. The source connector has no supply pin.'],
   RX_TAP:['#70edc5','Receiver input','Follow R1 to TP1 and J2 pin 1. The software models bytes sampled here by an external receiver.'],
   VIO_3V3:['#ffbe6d','Receiver supply','J2 pin 3 feeds C1 and the indicator branch through R2. The plotted rail is a synthetic packet field.'],
   LED_A:['#ff929d','Indicator anode','R2 feeds D1 from the receiver rail. The LED indicates supply presence, independent of packet status.'],
   GND:['#c0b3ff','Common return','J1 and J2 share a return through the back copper. TP2 is the reference beside TP1.']
 };
 const groups={}, pin={};
 for (const c of board.components) {
   for (const p of c.pads) {
     const ref=c.ref+'.'+p.pin;
     (groups[p.net]??=[]).push(ref);
     pin[ref]=p.net;
   }
 }
 const color=n=>config[n][0];
 let view='schematic', selected='RX_TAP', zoom=1, width, height, cx, cy;
 const drawing=$('drawing');
 const txt=(x,y,s,size=16,anchor='middle',style='')=>'<text x="'+x+'" y="'+y+'" font-size="'+size+'" text-anchor="'+anchor+'" class="'+style+'">'+s+'</text>';
 const pinNet=(ref,shape)=>net(pin[ref],shape,ref);
 function net(n,shape,ref=n){
   return '<g data-net="'+n+'" color="'+color(n)+'"><title>'+ref+(ref===n?'':' · '+n)+'</title>'+shape+'</g>';
 }
 const path=(d,s='#c4d6e7',w=2.2)=>'<path d="'+d+'" fill="none" stroke="'+s+'" stroke-width="'+w+'" stroke-linejoin="round"/>';
 const dot=(x,y,r,c)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+c+'"/>';
 function schematic(){
   width=800; height=382;
   const wire=(ref,d)=>pinNet(ref,path(d,'transparent',18)+path(d,'currentColor',3));
   const joint=(ref,x,y)=>pinNet(ref,dot(x,y,5,'currentColor'));
   const ring=(ref,x,y)=>pinNet(ref,dot(x,y,8,'currentColor')+dot(x,y,4,'#111821'));
   let a='<g fill="#192531" stroke="#51677a" stroke-width="2"><rect x="30" y="60" width="112" height="89" rx="5"/><rect x="658" y="60" width="112" height="129" rx="5"/></g>';
   a+=txt(86,43,'J1  SOURCE',17)+txt(714,43,'J2  RECEIVER',17);
   a+=txt(86,91,'TX    1')+txt(86,131,'GND   2')+txt(714,91,'1    RX')+txt(714,131,'2   GND')+txt(714,171,'3   VIO');
   a+=wire('J1.1','M142 85H275')+wire('R1.2','M365 85H658M483 85V33')+joint('TP1.1',483,85)+ring('TP1.1',483,33);
   a+=txt(501,39,'TP1',16,'start')+txt(208,72,'SOURCE_TX',15)+txt(565,72,'RX_TAP',15);
   a+=path('M275 73H365V97H275Z')+txt(320,57,'R1 · 1 kΩ',17);
   a+=wire('J1.2','M142 125H172V333H611V125H658M221 333V297M393 333V351');
   a+=path('M375 351H411M381 358H405M387 365H399')+txt(424,361,'GND',15,'start');
   a+=wire('C1.1','M300 253V333')+wire('D1.1','M468 296V333');
   a+=path('M599 165H623','#0e141b',10)+wire('J2.3','M658 165H300V233M468 165V187');
   a+=txt(375,150,'VIO_3V3',16);
   a+=wire('R2.1','M468 235V272')+path('M456 187H480V235H456Z')+txt(495,215,'R2 · 1 kΩ',16,'start');
   a+=txt(452,261,'LED_A',15,'end')+path('M451 272H485L468 296ZM451 296H485M489 279L503 265H495M503 265V273M495 288L509 274H501M509 274V282');
   a+=txt(519,293,'D1 · Red',16,'start')+path('M281 233H319M281 253H319')+txt(273,237,'C1',16,'end')+txt(273,258,'100 nF',15,'end','sub');
   for (const x of [221,300,393,468]) a+=joint('TP2.1',x,333);
   a+=joint('R2.2',468,165)+ring('TP2.1',221,297)+txt(204,302,'TP2',14,'end');
   for (const [ref,x,y] of [['J1.1',142,85],['J1.2',142,125],['J2.1',658,85],['J2.2',658,125],['J2.3',658,165]]) a+=joint(ref,x,y);
   return a;
 }
 function pcb(){
   width=46; height=25;
   const layer=$('layer').value, back=layer==='B.Cu';
   let a='<g transform="translate(5 1.5)"><rect width="'+board.width+'" height="'+board.height+'" stroke="#6eac9b" stroke-width=".09" fill="#123633"/>';
   a+=txt(1.3,2.3,'SWORT   /   T23',1.05,'start')+txt(34.7,2.3,'36 × 22 mm',.95,'end','sub');
   for (const t of [...board.tracks].sort((a,b)=>a.layer.localeCompare(b.layer))){
     if(layer!=='both'&&layer!==t.layer) continue;
     const d='M'+t.points.map(p=>p.join(' ')).join('L');
     a+=net(t.net,path(d,'transparent',1.2)+path(d,'currentColor',t.width),t.layer);
   }
   for (const c of board.components){
     const {ref,x,y,value,pads}=c;
     const header=ref.startsWith('J'),tp=ref.startsWith('TP');
     if(back&&!pads[0].drill)continue;
     if(header||!tp) {
       const w=header?2.6:3.6,h=header?2.54*pads.length:1.95;
       a+='<rect x="'+(x-w/2)+'" y="'+(y-(header?1.27:h/2))+'" width="'+w+'" height="'+h+'" fill="none" stroke="#98b5aa" stroke-width=".07"/>';
     }
     const label=ref==='TP2'?y+2.3:y-1.85;
     a+=txt(x,label,ref+(header||tp?'':'  '+value),.95);
     if(header)a+=txt(x,y+2.54*pads.length+1,value,.81);
     for(const p of pads){
       const r=tp||p.drill&&p.pin!=='1'?p.w/2:p.drill?0:.16;
       const pad='<rect x="'+(p.x-p.w/2)+'" y="'+(p.y-p.h/2)+'" width="'+p.w+'" height="'+p.h+'" rx="'+r+'" stroke="#ffda92" stroke-width=".1" fill="currentColor"/>';
       a+=pinNet(ref+'.'+p.pin,pad+(p.drill?dot(p.x,p.y,p.drill/2,'#0b1319'):''));
       if(header)a+=txt(x+(ref==='J1'?-1.95:1.95),p.y+.32,p.pin,.92);
     }
   }
   return a+'</g>';
 }
 function highlight(n){
   selected=n;
   const [,,description]=config[n]||[];
   for(const el of drawing.querySelectorAll('[data-net]')){
     el.classList.toggle('muted',!!n&&n!==el.dataset.net);
     el.classList.toggle('selected',n===el.dataset.net);
   }
   for(const el of $('nets').children)el.setAttribute('aria-pressed',el.dataset.net===n);
   $('focus').textContent=n?config[n][1]:'T23 board';
   const copper=board.tracks.filter(t=>t.net===n).reduce((sum,t)=>sum+t.points.slice(1).reduce((len,[x,y],i)=>len+Math.hypot(x-t.points[i][0],y-t.points[i][1]),0),0);
   $('pins').textContent=n?groups[n].join(' · ')+'  /  '+copper.toFixed(2)+' mm copper':board.components.length+' components · '+board.nets.length+' nets';
   $('purpose').textContent=description||'Select a net to inspect connected pins. The same selection follows you across views.';
 }
 for(const n of ['',...Object.keys(config)]){
   const b=document.createElement('button');
   b.dataset.net=n;
   b.innerHTML=n?'<svg width="9" height="9">'+dot(4.5,4.5,4,color(n))+'</svg>'+n:'All';
   b.onclick=()=>highlight(n);
   $('nets').append(b);
 }
 function escape(s){return s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')}
 function code(){
   const re=/\/\/.*|\/\*.*?\*\/|"(?:[^"\\]|\\.)*"|\b(?:const|char|int|int32_t|uint32_t|uint8_t|uint16_t|int16_t|unsigned|static|void|size_t|if|else|return|for|while|continue|struct|typedef|function|let|new)\b/g;
   $('source').innerHTML=files[$('file').value].split('\n').map((s,i)=>{
     const line=escape(s).replace(re,m=>'<span class="'+(m[0]==='/'?'comment':m[0]==='"'?'str':'kw')+'">'+m+'</span>');
     return '<div><i>'+(i+1)+'</i>'+line+'</div>';
   }).join('');
   $('source').scrollTo(0,0);
 }
 for(const name in files)$('file').add(new Option(name,name));
 $('file').onchange=code;
 function camera(level=zoom){
   zoom=Math.min(4,Math.max(1,level));
   const w=width/zoom,h=height/zoom;
   cx=Math.max(w/2,Math.min(width-w/2,cx));
   cy=Math.max(h/2,Math.min(height-h/2,cy));
   drawing.setAttribute('viewBox',[cx-w/2,cy-h/2,w,h].join(' '));
   drawing.classList.toggle('scroll',zoom>1);
   $('less').disabled=zoom===1;$('more').disabled=zoom===4;
 }
 let drag,changed=false;
 drawing.onpointerdown=e=>{
   changed=false;
   if(zoom>1)drag=[e.clientX,e.clientY,cx,cy,drawing.getScreenCTM().a];
 };
 drawing.onpointermove=e=>{
   if(!drag||!(e.buttons&1))return;
   const [x,y,x0,y0,scale]=drag,dx=e.clientX-x,dy=e.clientY-y;
   if(!changed&&Math.hypot(dx,dy)<4)return;
   changed=true;
   drawing.setPointerCapture(e.pointerId);
   cx=x0-dx/scale;cy=y0-dy/scale;camera();
 };
 drawing.onpointerup=drawing.onpointercancel=()=>{drag=null};
 drawing.onclick=e=>{const g=e.target.closest('[data-net]');if(!changed&&g)highlight(g.dataset.net)};
 $('more').onclick=()=>camera(zoom*1.5);
 $('less').onclick=()=>camera(zoom/1.5);
 $('fit').onclick=()=>camera(1);
 function render(next){
   view=next;
   const software=view==='code', boardMode=view==='pcb';
   for(const b of $('views').children)b.setAttribute('aria-pressed',b.dataset.view===view);
   $('sheet').textContent=software?'Receiver source':boardMode?'T23 · Top view':'T23 · UART / 3.3 V';
   $('layer').hidden=!boardMode;
   $('zoom').hidden=drawing.hidden=software;
   $('source').hidden=$('file').hidden=!software;
   $('stage').classList.toggle('software',software);
   if(software)code();
   else{
     drawing.innerHTML=boardMode?pcb():schematic();
     cx=width/2;cy=height/2;camera(1);
   }
   highlight(selected);
 }
 for(const button of $('views').children)button.onclick=()=>render(button.dataset.view);
 $('layer').onchange=()=>render('pcb');
 render('schematic');
 const hints={
   'CRC mismatch':'A changed payload byte fails its checksum. The last accepted reading stays on screen.',
   'Sequence gap':'Sequence 0 was lost. The next valid frame increments the missing-frame count.',
   'Duplicate rejected':'The sequence matches the previous packet. The receiver ignores the repeated reading.',
   'Truncated frame':'Only five of nine bytes arrived. The receiver waits for the rest.',
   'Partial frame expires':'The incomplete frame is discarded after 120 ms without another byte.',
   'Link silent':'The display holds its last sample. A full second of silence marks the reading stale.',
   'Low rail':'The decoded rail fell below 3.10 V. This packet models a fault in the bench supply.',
   'Warm threshold':'A temperature of 55 °C triggers the warm indication.',
   'Hot threshold':'At 70 °C the receiver reports a hot reading.',
   'Reacquired':'A valid packet clears the stale state and establishes a new sequence reference.',
   'Waiting for data':'The receiver has no valid sample yet. Start replay or step forward.',
   'Noise before frame':'The parser skips the extra bytes before the A5 5A frame header.'
 };
 const x=i=>6+318*i/last;
 const y=(r,k)=>k==='tempC'?50-(r.tempC-20)*.75:103-(r.busV-2.95)*100;
 function plot(i){
   let svg='';
   for(const pos of [9,30,51,65,85,105])svg+=path('M6 '+pos+'H324','#293846',.8);
   for(const [key,c] of [['tempC','#ffbc73'],['busV','#78eacb']]){
     const line=end=>rows.slice(1,end+1).map((r,j)=>(j?'L':'M')+x(j+1)+' '+y(r,key)).join('');
     svg+='<g opacity=".32">'+path(line(last),c,2)+'</g>';
     if(i)svg+=path(line(i),c,2)+dot(x(i),y(rows[i],key),3.8,c);
   }
   $('plot').innerHTML=svg+path('M'+x(i)+' 3V108','#a0b3c0',1)+txt(6,119,'0 s',11,'start')+txt(325,119,'5.8 s',11,'end');
 }
 let index=0,timer=null;
 function update(i){
   index=i;
   const r=rows[i],state=r.health;
   $('seek').value=i;$('clock').textContent=(r.ms/1000).toFixed(1)+' s';
   $('temp').textContent=(i?r.tempC.toFixed(2):'—')+' °C';
   $('volt').textContent=(i?r.busV.toFixed(3):'—')+' V';
   $('status').textContent=state;
   $('status').className=state==='OK'?'':['HOT','STALE'].includes(state)?'bad':'warn';
   for(const key of ['good','errors','dropped','timeouts'])$(key).textContent=r[key];
   $('event').textContent=r.scenario;
   $('age').textContent=i?'Age '+r.ageMs+' ms':'No sample';
   $('hex').textContent=r.hex||'No bytes received';
   $('hint').textContent=hints[r.scenario]||'Accepted sequence '+r.sequence+'. A5 5A marks the header. The last byte is the CRC-8 checksum.';
   if(view==='code')for(const el of $('source').querySelectorAll('.target'))el.classList.remove('target');
   $('inspect').textContent='See telemetry.c · line '+(branch(i)+1)+' →';
   plot(i);
   if(i===last)pause();
 }
 function pause(){clearInterval(timer);timer=null;$('play').textContent=index===last?'Replay':'Play'}
 function go(i){update(i);pause()}
 $('seek').max=last;
 $('seek').oninput=()=>go(+$('seek').value);
 $('play').onclick=()=>{
   if(timer)return pause();
   if(index===last)update(0);
   $('play').textContent='Pause';
   timer=setInterval(()=>update(index+1),200);
 };
 $('step').onclick=()=>go((index+1)%rows.length);
 for(const [i,label] of [[5,'CRC error'],[9,'Timeout'],[14,'Hot'],[17,'Low rail'],[23,'Stale'],[25,'Recovery']]){
   const b=document.createElement('button');
   b.textContent=label;
   b.onclick=()=>go(i);
   $('jumps').append(b);
 }
 // Educational cross-reference into the C equivalent. The running model is JS.
 function branch(i) {
   const r=rows[i];
   const event={
     'CRC mismatch':'checksum(f + 2)',
     'Sequence gap':'dropped +=',
     'Duplicate rejected':'delta == 0',
     'Truncated frame':'r->used < sizeof',
     'Partial frame expires':'last_byte_ms >=',
     'Reacquired':'r->valid = 1',
     'Noise before frame':'static void resync'
   };
   const pattern=event[r.scenario]||{STALE:'return "STALE"',HOT:'return "HOT"',WARM:'return r->temp_centi_c',STARTUP:'return "STARTUP"','LOW BUS':'return "LOW BUS"'}[r.health]||'r->sequence = f';
   return files['telemetry.c'].split('\n').findIndex(line=>line.includes(pattern));
 }
 $('inspect').onclick=()=>{
   pause();
   $('file').value='telemetry.c';
   render('code');
   const source=$('source'),line=source.children[branch(index)];
   if(line){
     line.classList.add('target');
     source.scrollTop=line.offsetTop-source.clientHeight*.38;
     source.focus({preventScroll:true});
     $('views').scrollIntoView({block:'nearest'});
   }
 };
 go(3);
})();
