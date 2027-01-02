(()=>{const F=287.05307204706463,f=.0065,Z={massKg:[.001,1e6],areaM2:[1e-5,1e5],spanM:[.001,1e3],clMax:[.001,10],cd0:[1e-5,3],oswald:[.001,1],efficiency:[.001,1],auxW:[0,1e9],availableW:[.001,1e10],usableWh:[.001,1e10],altitudeM:[0,11e3],deltaC:[-60,60],headwindMps:[-200,200],stallMargin:[1,10],maxSpeedMps:[.1,400]},G=["altitudeM","deltaC","headwindMps"],k1=D=>({ok:!1,reason:D});function R(D,K){const z=288.15-f*D,h1=101325*(z/288.15)**(9.80665/(F*f)),i1=z+K;return{pressurePa:h1,temperatureK:i1,densityKgM3:h1/(F*i1)}}function n1(D,K){if(!D||typeof D!="object")return k1("Enter the aircraft and weather inputs.");for(const[Q,[K1,G1]]of Object.entries(Z))if(!Number.isFinite(D[Q])||D[Q]<K1||D[Q]>G1)return k1("Set "+Q+" between "+K1+" and "+G1+".");if(!K||typeof K!="object"||Array.isArray(K)||Object.keys(K).some(Q=>!G.includes(Q)))return k1("Only altitudeM, deltaC and headwindMps have weather ranges.");const z={};for(const Q of G){const K1=Object.hasOwn(K,Q)?K[Q]:[D[Q],D[Q]];if(!Array.isArray(K1)||K1.length!==2||!Number.isFinite(K1[0])||!Number.isFinite(K1[1])||K1[0]<Z[Q][0]||K1[1]>Z[Q][1]||K1[0]>D[Q]||K1[1]<D[Q])return k1("Use an ordered, supported "+Q+" interval containing its nominal value.");z[Q]=K1}const{altitudeM:h1,deltaC:i1,headwindMps:g1}=z,o1=R(D.altitudeM,D.deltaC),A=R(h1[1],i1[1]).densityKgM3,i=R(h1[0],i1[0]).densityKgM3,u=.3*Math.sqrt(1.4*F*R(h1[1],i1[0]).temperatureK),m=D.massKg*9.80665,l=Math.sqrt(2*m/(A*D.areaM2*D.clMax)),t=l*D.stallMargin,g=g1[1],C=Math.max(t,g+.1),W=Math.min(u,D.maxSpeedMps),o={...o1,densityRangeKgM3:[A,i],machCapMps:u,stallMps:l,minimumMps:t};if(t>W)return{...o,...k1("The stall margin exceeds the speed or Mach limit.")};if(C>W)return{...o,...k1("Headwind leaves less than 0.1 m/s of forward ground speed.")};const r=D.areaM2*D.cd0/(2*D.efficiency),v=2*m**2/(Math.PI*D.oswald*D.spanM**2*D.efficiency),s=r*A,h=v/A,a=r*i,$=v/i,k=(v/(r*A*i))**.25,S=Q=>D.auxW+Math.max(s*Q**3+h/Q,a*Q**3+$/Q),V=Q=>Q<k?3*s*Q**2-h/Q**2:3*a*Q**2-$/Q**2,v1=Math.min((h/(3*s))**.25,Math.max(k,($/(3*a))**.25)),N=Math.max(C,Math.min(W,v1)),E1=Q=>S(Q)<=D.availableW;if(!E1(N))return{...o,minimumPowerW:S(N),...k1("Available electrical power is below the minimum required for this envelope.")};function s1(Q){if(E1(Q))return Q;let K1=N;for(let G1=0;G1<64;G1++){const $1=(K1+Q)/2;if($1===K1||$1===Q)break;E1($1)?K1=$1:Q=$1}return K1}function A1(Q){const K1=Q,G1=S(K1),$1=K1-g,y=G1/(3.6*$1);return{ok:!0,speedMps:Q,groundMps:$1,powerW:G1,whPerKm:y,rangeKm:D.usableWh/y,enduranceMin:60*D.usableWh/G1,dragN:Math.max(s*K1**2+h/K1**2,a*K1**2+$/K1**2)*D.efficiency,cl:2*m/(A*D.areaM2*K1**2)}}return{ok:!0,info:o,slow:N,low:s1(C),high:s1(W),point:A1,rangeSlope:Q=>(Q-g)*V(Q)-S(Q)}}function _(D,K){const z=n1(D,K);if(!z.ok)return z;const{info:h1,slow:i1,low:g1,high:o1,point:A,rangeSlope:i}=z;let u=i1,m=o1;if(i(u)>=0)m=u;else if(i(m)<=0)u=m;else for(let g=0;g<64;g++){const C=(u+m)/2;if(C===u||C===m)break;i(C)<0?u=C:m=C}const l=Array.from({length:65},(g,C)=>A(C===64?o1:Math.min(o1,g1+(o1-g1)*(C/64)))),t=A(m);return t.powerW>D.availableW||l.some(g=>g.powerW>D.availableW)?{...h1,...k1("Power margin is too small to resolve. Check the power limit.")}:{ok:!0,reason:"",...h1,lowMps:g1,highMps:o1,range:t,endurance:A(i1),curve:l}}function P(D,K,z={}){const h1=n1(D,z);if(!h1.ok)return h1;if(!Number.isFinite(K)||K<h1.low||K>h1.high)return k1("Choose true airspeed inside the feasible interval.");const i1=h1.point(K);return i1.powerW<=D.availableW?i1:k1("Power limit exceeded.")}const I=Object.freeze({analyze:D=>_(D,{}),robust:_,at:P});typeof module<"u"&&module.exports&&(module.exports=I),typeof window<"u"&&(window.FlightPower=I)})(),(()=>{const e=typeof module=="object"&&module.exports?require("./flight-power.js"):globalThis.FlightPower,F=Object.freeze({massKg:2,areaM2:.45,spanM:1.8,clMax:1.3,cd0:.04,oswald:.8,efficiency:.7,auxW:8,availableW:300,usableWh:90,altitudeM:0,deltaC:0,headwindMps:2,stallMargin:1.3,maxSpeedMps:30}),f=Object.keys(F),Z=(P,I)=>I?{altitudeM:[Math.max(0,P.altitudeM-300),Math.min(11e3,P.altitudeM+300)],deltaC:[Math.max(-60,P.deltaC-10),Math.min(60,P.deltaC+10)],headwindMps:[Math.max(-200,P.headwindMps-3),Math.min(200,P.headwindMps+3)]}:{};function G(){let P=null;const I=new Map,D={solves:0,hits:0,scaled:0};function K(z,h1=!1){if(typeof h1!="boolean"||!z||!f.every(m=>Number.isFinite(z[m])))return{ok:!1,reason:"Complete each numeric field."};const i1=Object.fromEntries(f.map(m=>[m,z[m]])),g1=i1.usableWh;if(g1<.001||g1>1e10)return{ok:!1,reason:"Enter a positive, supported energy budget."};const o1=JSON.stringify([h1,f.filter(m=>m!=="usableWh").map(m=>i1[m])]);let A=I.get(o1);if(A)D.hits++;else{D.solves++;const m=e.robust(i1,Z(i1,h1));if(!m.ok)return m;A=Object.freeze({...m,curve:Object.freeze(m.curve.map(l=>Object.freeze({speedMps:l.speedMps,whPerKm:l.whPerKm}))),densityRangeKgM3:Object.freeze([...m.densityRangeKgM3]),range:Object.freeze(m.range),endurance:Object.freeze(m.endurance)}),I.size>=8&&I.delete(I.keys().next().value),I.set(o1,A)}if(P&&P.key===o1&&P.energy===g1)return P.output;function i(m){return Object.freeze({...m,rangeKm:g1/m.whPerKm,enduranceMin:60*g1/m.powerW})}P&&P.key===o1&&P.energy!==g1&&D.scaled++;const u=Object.freeze({...A,range:i(A.range),endurance:i(A.endurance)});return P={key:o1,energy:g1,output:u},u}return{solve:K,stats:()=>({...D})}}function k1(P,I){const D=G().solve(P,I);if(!D.ok)throw Error(D.reason);const K={};for(const z of["lowMps","highMps","stallMps","range","endurance"])K[z]=D[z];return{schema:"flighttrace.power/1",inputs:Object.fromEntries(f.map(z=>[z,P[z]])),stress:I,weather:Z(P,I),result:K}}function R(P,I){return typeof P=="number"?Number.isFinite(I)&&Math.abs(P-I)<=1e-10*Math.max(1,Math.abs(P)):!P||typeof P!="object"?P===I:I&&typeof I=="object"&&!Array.isArray(I)&&Object.keys(P).length===Object.keys(I).length&&Object.keys(P).every(D=>Object.hasOwn(I,D)&&R(P[D],I[D]))}function n1(P,I,D){if(typeof D!="string"||D.length>8192)throw Error("Use the original small JSON file.");const K=JSON.parse(D),z=k1(P,I);if(JSON.stringify(K)!==D||!K||K.schema!==z.schema||Object.keys(K).length!==5||K.stress!==I||JSON.stringify(K.inputs)!==JSON.stringify(z.inputs)||JSON.stringify(K.weather)!==JSON.stringify(z.weather))throw Error("Inputs, scenario or format differ. Match the local design first.");if(!R(z.result,K.result))throw Error("The output differs from a fresh calculation.");return!0}const _=Object.freeze({create:G,record:k1,review:n1,sample:F,weather:Z});typeof module=="object"&&module.exports?module.exports=_:globalThis.PowerReview=_})();;
(()=>{
'use strict';
const $=x=>document.getElementById(x),opts=['A','B'],n=(x,d=1)=>Number.isFinite(x)?(Math.sign(x)*Math.round((Math.abs(x)+Number.EPSILON*Math.max(1,Math.abs(x))*32)*10**d)/10**d).toFixed(d):'—',signed=(x,d=1)=>Number.isFinite(x)?(x>0?'+':'')+n(x,d):'—',esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;'), units=(val,u,d=1)=>Number.isFinite(val)?n(val,d)+' '+u:'—';
const packs=[
 ['name','Option','Pack A','Pack B'],['v','Rated V',14.8,14.8,0.1,150],['cap','Capacity · mAh',5000,6500,1,200000],['g','Mass · g each',540,690,1,100000],['cnt','Pack count',1,1,1,20],['pos','Station · mm',285,285,-5000,5000],['w','Mean draw · W',600,630,.1,100000],['t','Five laps · s',267,267,1,1800],['land','Landing · Wh',4,4,0,500],['share','Deliverable · %',90,90,1,100]
];
const fields={mission:[['reserve','Reserve · %',20,0,99],['kg','Loaded kg, no packs',4.2,.01,200]],airFields:[['origin','CG without packs · mm',355,-5000,5000],['fore','Forward limit · mm',330,-5000,5000],['aft','Aft limit · mm',365,-5000,5000]],aero:[['area','Wing area · m²',.6,.001,100],['span','Wingspan · m',1.95,.01,50],['cd','Zero-lift drag coefficient',.052,.0001,3],['cl','Max lift coefficient',1.25,.01,10],['e','Oswald efficiency',.8,.001,1],['eff','Drive efficiency · %',66,1,100],['pw','Power ceiling · W',1000,1,100000],['aux','Other pack loads · W',0,0,10000]]};
const inputs=[],defaults={},schema='swort.mason.dbf/1';
function input(id,title,val,min,max){
 inputs.push(id);defaults[id]=val;
 return '<input id="'+id+'" aria-label="'+title+'" '+(typeof val==='string'?'type="text" maxlength="28"':'type="number" step="'+(id.endsWith('cnt')?'1':'any')+'" min="'+min+'" max="'+max+'"')+' value="'+val+'">';
}
$('packs').innerHTML='<span></span><b class="pa">A</b><b class="pb">B</b>'+packs.map(([id,label,a,b,lo,hi])=>'<label for="A'+id+'">'+label+'</label>'+input('A'+id,'A '+label,a,lo,hi)+input('B'+id,'B '+label,b,lo,hi)).join('');
for(const section in fields)$(section).innerHTML=fields[section].map(([id,title,val,lo,hi])=>'<label>'+title+input(id,title,val,lo,hi)+'</label>').join('');
inputs.push('stress');defaults.stress=0;
const all=(...args)=>args.every(Number.isFinite),data=()=>Object.fromEntries(inputs.map(id=>{let el=$(id);return [id,el.type==='text'?el.value.trim():el.validity.valid&&Number.isFinite(el.valueAsNumber)?el.valueAsNumber:null]}));
let sources={A:'Manual',B:'Manual'};let mode='Illustrative data',last=[],dirty=false;
function run(f,o){
 let get=k=>f[o+k],r={o,name:get('name')||'Pack '+o};
 if(all(get('cnt'),get('cap'),get('v')))r.wh=get('cnt')*get('v')*get('cap')/1000;
 if(all(get('g'),get('cnt')))r.m=get('g')*get('cnt')/1000;
 if(all(f.kg,r.m))r.mass=f.kg+r.m;
 if(all(f.origin,r.mass,get('pos')))r.cg=(f.origin*f.kg+r.m*get('pos'))/r.mass;
 if(all(f.fore,f.aft,r.cg)&&f.fore<=f.aft)r.okcg=r.cg>=f.fore-1e-9&&r.cg<=f.aft+1e-9;
 if(all(r.wh,get('share'),f.reserve))r.budget=r.wh*get('share')/100*(1-f.reserve/100);
 if(all(get('w'),f.stress))r.demand=get('w')*(1+f.stress/100);
 if(all(r.budget,get('land'),get('t')))r.limit=(r.budget-get('land'))*3600/get('t');
 if(all(r.demand,get('t'),get('land')))r.debit=r.demand*get('t')/3600+get('land');
 if(all(r.budget,r.debit))r.net=r.budget-r.debit;
 if(all(r.net)&&Math.abs(r.net)<1e-9)r.net=0;
 r.exceeds=all(r.wh)&&r.wh>100+1e-10;r.late=all(get('t'))&&get('t')>300;
 r.flags=[r.exceeds?'Over 100 Wh':'',r.late?'Over 300 s':'',r.okcg===false?'CG outside limits':'',r.net<0?'Below reserve':'',r.demand>f.pw&&all(f.pw)?'Above power ceiling':''].filter(Boolean);
 if(all(r.mass,r.budget,f.area,f.span,f.cd,f.cl,f.e,f.eff,f.aux,f.pw)){
   let p={massKg:r.mass,areaM2:f.area,spanM:f.span,clMax:f.cl,cd0:f.cd,oswald:f.e,efficiency:f.eff/100,auxW:f.aux,availableW:f.pw,usableWh:r.budget,altitudeM:0,deltaC:0,headwindMps:0,stallMargin:1.3,maxSpeedMps:40};
   let x=FlightPower.analyze(p);if(x.ok){r.ref=x.endurance;r.record=PowerReview.record(p,false)}else r.error=x.reason;
 }
 return r;
}
function table(rows){return '<table class="compact"><thead><tr><th scope="col">Metric</th>'+last.map(r=>'<th scope="col">'+esc(r.name)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(([k,fmt,fail])=>'<tr><th scope="row">'+k+'</th>'+last.map(r=>'<td class="'+(fail&&fail(r)?'bad':'')+'">'+fmt(r)+'</td>').join('')+'</tr>').join('')+'</tbody></table>'}
function draw(){
 const f=data(),x=f.stress;last=opts.map(o=>run(f,o));let [a,b]=last;
 $('loginfo').textContent=opts.map(o=>o+' · '+sources[o]).join('   /   ');$('example').textContent=mode;$('delta').textContent=signed(x,0)+'%';
 $('base').setAttribute('aria-pressed',x===0);$('high').setAttribute('aria-pressed',x===15);
 let errors=inputs.filter(k=>!$(k).validity.valid).map(k=>$(k).getAttribute('aria-label')+' needs '+$(k).min+' to '+$(k).max+(k.endsWith('cnt')?' in whole packs':''));
 if(all(f.fore,f.aft)&&f.fore>f.aft)errors.push('The forward CG bound must be less than or equal to the aft bound.');
 $('issue').textContent=errors.join(' · ');for(const k of ['save','csv','print'])$(k).disabled=errors.length>0;
 $('summary').innerHTML='<div class="results">'+last.map((r,i)=>{
  let ratio=all(r.net)?Math.min(100,100*r.debit/r.budget):0;
  let bar=all(r.net)?'<div class="bar" aria-hidden="true"><i style="width:'+ratio+'%;background:'+(r.net<0?'var(--suite-fail)':i?'var(--key)':'var(--suite-hold)')+'"></i><i class="remain" style="width:'+(100-ratio)+'%"></i></div><p class="note">'+n(r.debit)+' of '+n(r.budget)+' Wh used</p>':'<p class="note">Awaiting mission inputs</p>';
  return '<div class="result"><b class="'+(i?'mint':'orange')+'">'+r.o+' &nbsp; / &nbsp; '+esc(r.name)+'</b><div class="bign '+(r.net<0?'warn':'')+'">'+signed(r.net,2)+' <small>Wh</small></div>'+bar+'<div class="note"><span class="warn">'+r.flags.join(' · ')+'</span></div></div>'
 }).join('')+'</div>';
 let msg=[];
 if(all(a.mass,b.mass))msg.push('B '+(Math.abs(b.mass-a.mass)<1e-9?'weighs the same as A':'is '+n(Math.abs(b.mass-a.mass)*1000,0)+' g '+(b.mass>a.mass?'heavier':'lighter')+' than A')+'.');
 if(all(a.net,b.net)){let diff=b.net-a.net;msg.push(Math.abs(diff)<.005?'The energy margins match to display precision.':(diff>0?'B':'A')+' has '+n(Math.abs(diff),2)+' Wh more margin.');if(a.net*b.net<0)msg.push((a.net<0?'A':'B')+' falls below the planned reserve.')}
 else msg.push('Use the break-even watts below if mean draw is unknown.');
 if(a.exceeds||b.exceeds||a.late||b.late)msg.push('Review the flagged rule limits before comparing margins.');
 if(a.okcg==null||b.okcg==null)msg.push('CG limits unchecked.');
 $('take').textContent=msg.join(' ');
 $('results').innerHTML=table([
  ['Rated energy',r=>units(r.wh,'Wh',2),r=>r.exceeds],['100 Wh total',r=>!all(r.wh)?'—':r.exceeds?'Over':'Within',r=>r.exceeds],
  ['Five-lap clock',r=>units(f[r.o+'t'],'s')+(r.late?' · over':''),r=>r.late],['Usable budget',r=>units(r.budget,'Wh',2)],['Mean at test load',r=>units(r.demand,'W'),r=>all(f.pw)&&r.demand>f.pw],['Break-even mean',r=>r.limit<0?'No budget':units(r.limit,'W'),r=>r.limit<0],['Takeoff mass',r=>units(r.mass,'kg',3)],['Loaded CG',r=>units(r.cg,'mm'),r=>r.okcg===false]]);
 $('balance').innerHTML=table([['Pack mass',r=>units(r.m*1000,'g',0)],['Total mass',r=>units(r.mass,'kg',3)],['CG from datum',r=>units(r.cg,'mm',2)],['Team limits',r=>r.okcg==null?'—':r.okcg?'Within':'Outside',r=>r.okcg===false]]);
 if(all(a.cg,b.cg,f.fore,f.aft)&&f.fore<=f.aft){
  let lo=Math.min(f.fore,a.cg,b.cg)-5,hi=Math.max(f.aft,a.cg,b.cg)+5,map=v=>38+425*(v-lo)/(hi-lo);
  $('balance').innerHTML+='<svg viewBox="0 0 505 121" role="img" aria-label="Two computed CG stations against the entered range. Exact values in the table."><rect x="'+map(f.fore)+'" y="24" width="'+(map(f.aft)-map(f.fore))+'" height="68" fill="#29292b"/><g fill="#edebe6" font-size="13" font-family="IBM Plex Mono,ui-monospace,monospace"><text x="38" y="16">Forward</text><text x="463" y="16" text-anchor="end">Aft</text>'+last.map((r,i)=>'<text x="12" y="'+(48+32*i)+'">'+r.o+'</text><path stroke="#9d9d99" d="M38 '+(43+32*i)+'h425"/><circle cx="'+map(r.cg)+'" cy="'+(43+32*i)+'" r="6" fill="'+(i?'#91d7b6':'#ffc53d')+'"/>').join('')+'<text x="38" y="112">'+n(lo)+' mm</text><text x="463" y="112" text-anchor="end">'+n(hi)+' mm</text></g></svg>';
 }
 $('cruise').innerHTML=table([['Best endurance speed',r=>units(r.ref?.speedMps,'m/s',2)],['Minimum draw',r=>units(r.ref?.powerW,'W',2)],['Ideal endurance',r=>units(r.ref?.enduranceMin,'min',2)]])+last.map(r=>r.ref?'':'<p class="note">'+r.o+' · '+esc(r.error||'Complete the pack, mass and cruise inputs.')+'</p>').join('');
 for(let r of last)$(r.o+'rec').disabled=!r.record;trainer()
}
function view(id){for(let b of document.querySelectorAll('[data-view]')){let on=b.dataset.view===id;$(b.dataset.view).hidden=!on;b.setAttribute('aria-pressed',on)}}
for(const b of document.querySelectorAll('[data-view]'))b.onclick=()=>view(b.dataset.view);
for(const k of inputs)$(k).oninput=()=>{dirty=true;if(['Aw','At','Bw','Bt'].includes(k)){sources[k[0]]='Manual';$('logstatus').textContent=''};if(mode==='Illustrative data'&&k!=='stress')mode='Edited example';draw()};
$('base').onclick=()=>{$('stress').value=0;$('stress').oninput()};$('high').onclick=()=>{$('stress').value=15;$('stress').oninput()};
function clearTo(type){
 if(dirty&&!confirm('Replace this case? Save a copy first if you want to keep your changes.'))return;
 for(const k of inputs)$(k).value=type==='team'&&k!=='stress'&&typeof defaults[k]!=='string'?'':defaults[k];
 counter++;sources={A:'Manual',B:'Manual'};$('logstatus').textContent='';mode=type==='team'?'Team inputs':'Illustrative data';dirty=false;view('comparison');draw();
}
$('reset').onclick=()=>clearTo('example');$('team').onclick=()=>clearTo('team');$('print').onclick=()=>window.print();
function save(name,s,mime='application/json'){let a=document.createElement('a');a.download=name;a.href=URL.createObjectURL(new Blob([s],{type:mime}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)}
$('save').onclick=()=>{save('Mason-DBF-case.json',JSON.stringify({schema,mode,sources,inputs:data()},null,2));dirty=false};
$('open').onclick=()=>$('file').click();
$('file').onchange=async e=>{
 let file=e.target.files[0];e.target.value='';if(!file)return;
 try{
  if(file.size>64000)throw Error();
  let d=JSON.parse(await file.text());
  if(d?.schema!==schema||!['Team inputs','Illustrative data','Edited example'].includes(d.mode)||!d.inputs||!inputs.every(k=>{
   let x=d.inputs[k],el=$(k);return el.type==='text'?typeof x==='string'&&x.length<=28:(x===null&&k!=='stress')||(Number.isFinite(x)&&x>=Number(el.min)&&x<=Number(el.max)&&(!(k.endsWith('cnt')||k==='stress')||Number.isInteger(x)))
  }))throw Error();
  if(dirty&&!confirm('Replace the open case with the saved case?'))return;
  for(let k of inputs)$(k).value=d.inputs[k]??'';
  fitted='A';counter++;$('logstatus').textContent='';for(let o of opts)sources[o]=/^CSV, [0-9]{1,6} samples$/.test(d.sources?.[o])?d.sources[o]:'Manual';mode=d.mode;dirty=false;view('comparison');draw();
 }catch{alert('Choose a valid Mason workshop case JSON. Your current inputs were kept.')}
};
for(let [i,o] of opts.entries())$(o+'rec').onclick=()=>{if(last[i].record)save('FlightTrace-'+o+'-cruise.json',JSON.stringify(last[i].record))};
$('csv').onclick=()=>{
 let f=data(),rows=[['Workshop','Option','Pack','Rated_V','mAh_each','g_each','Count','Position_mm','Deliverable_pct','Reserve_pct','Base_kg','Base_CG_mm','CG_min_mm','CG_max_mm','Mean_W','Stress_pct','Five_laps_s','Landing_Wh','Rated_Wh','Budget_Wh','Used_Wh','Margin_Wh','Breakeven_W','Mass_kg','CG_mm','Cruise_W','Cruise_min','Power_time_source','Flags']];
 for(let r of last){let g=k=>f[r.o+k];rows.push([mode,r.o,r.name,g('v'),g('cap'),g('g'),g('cnt'),g('pos'),g('share'),f.reserve,f.kg,f.origin,f.fore,f.aft,g('w'),f.stress,g('t'),g('land'),r.wh,r.budget,r.debit,r.net,r.limit,r.mass,r.cg,r.ref?.powerW,r.ref?.enduranceMin,sources[r.o],[...r.flags,!all(r.net)?'Missing budget inputs':'',r.okcg==null?'CG unchecked':'',!r.ref?'Cruise unavailable':''].filter(Boolean).join(' / ')])}
 save('Mason-DBF-comparison.csv',rows.map(row=>row.map(x=>'"'+(typeof x==='string'&&/^[=+@-]/.test(x)?"'":"")+String(x??'').replaceAll('"','""')+'"').join(',')).join('\r\n'),'text/csv')
};
let side='A',counter=0;
function parseLog(s){
 let rows=s.trim().split(/\r?\n/),head=rows.shift().trim().toLowerCase().split(',').map(t=>t.trim()).join(','),wide=head==='time_s,voltage_v,current_a';
 if(!wide&&head!=='time_s,power_w')throw Error('Use one of the two displayed headers.');
 if(rows.length<2||rows.length>200000)throw Error('Use 2 to 200,000 records.');
 let joules=0,first=null,prev=0,before=0;
 for(let [i,line] of rows.entries()){
  let cols=line.split(',').map(x=>x.trim());
  if(cols.length!==(wide?3:2)||cols.some(x=>!/^\+?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(x)||!Number.isFinite(+x)))throw Error('Check row '+(i+2)+' for a blank, negative or invalid reading.');
  let [t,v,a]=cols.map(Number),w=wide?v*a:v;
  if(w>100000||wide&&v<=0)throw Error('Check power or voltage on row '+(i+2)+'.');
  if(first===null)first=t;
  else{let dt=t-prev;if(dt<=0||dt>2.000000001)throw Error('Check time order or sample gaps at row '+(i+2)+'.');joules+=dt*(before+w)/2}
  prev=t;before=w;
 }
 let time=prev-first,watts=joules/time;
 if(!all(time,watts)||time<1||time>1800||watts<.1||watts>100000)throw Error('Use a 1–1,800 s segment with a positive mean draw in range.');
 return {time,watts,wh:joules/3600,rows:rows.length};
}
for(let o of opts)$('read'+o).onclick=()=>{side=o;$('log').click()};
$('sample').onclick=()=>save('Fictional-five-lap.csv','time_s,power_w\r\n'+Array.from({length:268},(_,i)=>i+','+(600+50*Math.sin(2*Math.PI*i/267)).toFixed(3)).join('\r\n'),'text/csv');
$('log').onchange=async e=>{
 let f=e.target.files[0],o=side,id=++counter;e.target.value='';if(!f)return;
 try{
  if(f.size>10e6)throw Error('Limit the timed segment to 10 MB.');
  let r=parseLog(await f.text());if(id!==counter)return;
  $(o+'w').value=+r.watts.toFixed(7);$(o+'t').value=+r.time.toFixed(7);$('stress').value='0';
  if(mode==='Illustrative data')mode='Edited example';
  sources[o]='CSV, '+r.rows+' samples';dirty=true;draw();
  $('logstatus').textContent=o+' · Imported '+n(r.time,2)+' s at '+n(r.watts,2)+' W, or '+n(r.wh,3)+' Wh before landing. Confirm the time window.';
 }catch(err){$('logstatus').textContent=err.message+' Existing values kept.'}
};
// Small electric trainer. All geometry is in metres, +X aft from the nose datum.
let meshKey,renderKey,mesh
let fitted='A',az=34,elevation=33
function trainer(){
 const f=data(),r=last.find(t=>t.o===fitted)
 const span=f.span,area=f.area,origin=f.origin
 const mass=r?r.mass:f.kg,cg=r?r.cg:origin,station=r?f[fitted+'pos']:null
 const svg=$('dbfSketch'),cap=$('dbfState')
 for(const b of document.querySelectorAll('[data-pack]'))b.setAttribute('aria-pressed',b.dataset.pack===fitted)
 if(!all(span,area,origin,cg,mass)){
   renderKey=undefined
   svg.replaceChildren()
   for(const k of ['spanM','chordM','cgMm','stationMm'])delete svg.dataset[k]
   cap.textContent='Enter span, area, airframe mass and CG. For a fitted pack, include its count, mass and station.'
   return
 }
 // The pack is one station marker. Chord and station use the entered values.
 // Other proportions describe the illustrative trainer, not as-built dimensions.
 const c=area/span,length=.71*span,root=.19*length,tail=.563*span
 const pack=r&&station!==null,xx=station/1000,pt=cg/1000
 const key=[span,area,pack?station:null].join('/')
 const projectionKey=[key,cg,az,elevation].join('/')
 if(renderKey!==projectionKey){
 const rad=Math.PI/180,a=az*rad,e=elevation*rad,s=Math.sin(a),co=Math.cos(a),sn=Math.sin(e),cs=Math.cos(e)
 const transform=([x,y,z])=>[x*co+y*s,(-x*s+y*co)*sn-z*cs,(-x*s+y*co)*cs+z*sn]
 const faces=[],corners=[]
 const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],view=[-s*cs,co*cs,sn]
 if(meshKey!==key){
 const model=[]
 const plate=[237,235,230],trim=[73,73,75],dark=[35,35,37],accent=[247,133,65],alloy=[180,179,175]
 const minus=(u,v)=>u.map((x,i)=>x-v[i]),cross=([a,b,c],[d,e,f])=>[b*f-c*e,c*d-a*f,a*e-b*d]
 const unit=u=>{const m=Math.hypot(...u)||1;return u.map(x=>x/m)}
 const angle=i=>i*2*Math.PI
 const light=unit([-.38,.31,.88])
 const shade=(color,k)=>'rgb('+color.map(x=>Math.min(255,Math.round(x*k))).join(',')+')'
 let topLayer=false
 // Section dimensions below are fractions of span. Return world metres before projection.
 function face(vertices,color,inside,edge=.9){
  const center=vertices.reduce((u,p)=>u.map((v,i)=>v+p[i]/vertices.length),[0,0,0])
  let normal=unit(cross(minus(vertices[1],vertices[0]),minus(vertices.at(-1),vertices[0])))
  if(inside&&dot(normal,minus(center,inside))<0)normal=normal.map(t=>-t)
  const k=.63+.16*normal[2]+.25*Math.max(0,dot(light,normal))
  model.push({vertices:vertices.map(p=>p.map(v=>v*span)),normal:inside?normal:null,
     fill:shade(color,k),edge,center,extra:topLayer?5:0})
 }
 // Circular and elliptical station rings. Cylindrical parts share the same loft tool.
 function loft(stations,n,paint,alongY=false){
  const rings=stations.map(([x,y,z,b,h])=>Array.from({length:n},(_,i)=>{
   const u=b*Math.cos(angle(i/n)),v=h*Math.sin(angle(i/n))
   return alongY?[x+u,y,z+v]:[x,y+u,z+v]
  }))
  const ends=[0,rings.length-1]
  for(let j=0;j<rings.length-1;j++){
   const inside=stations[j].slice(0,3).map((q,k)=>(q+stations[j+1][k])/2)
   for(let i=0;i<n;i++){
    const k=(i+1)%n
    face([rings[j][i],rings[j+1][i],rings[j+1][k],rings[j][k]],paint(j,i),inside)
   }
  }
  for(const j of ends)face(rings[j],paint(j?j-1:0,0),stations[j?j-1:1].slice(0,3))
 }
 function strut(p,q,radius,color){
  const dir=unit(minus(q,p)),u=unit(cross(dir,Math.abs(dir[0])<.9?[1,0,0]:[0,1,0])),v=cross(dir,u)
  const point=(o,i)=>o.map((a,j)=>a+radius*(Math.cos(angle(i/6))*u[j]+Math.sin(angle(i/6))*v[j]))
  for(let i=0;i<6;i++)face([point(p,i),point(q,i),point(q,i+1),point(p,i+1)],color,p)
 }
 // Cambered, closed trailing-edge sections with a 12% main-wing thickness.
 // Integrating the constant planform chord c over the full span returns area exactly.
 const stations=[0,.004,.018,.045,.09,.17,.28,.41,.55,.68,.755,.766,.86,.955,1]
 function foil(sections,side,vertical=false,thickness=.12,camber=.018){
  const shell=(t,[reach,x,b,z],sign)=>{
   const u=4*camber*t*(1-t)+sign*5*thickness*(.2969*Math.sqrt(t)-.126*t-.3516*t*t+.2843*t**3-.1036*t**4)
   return vertical?[x+b*t,u*b,reach]:[x+b*t,side*reach,z+b*u]
  }
  for(let j=1;j<sections.length;j++){
   const left=sections[j-1],right=sections[j]
   for(let i=1;i<stations.length;i++){
    const t=stations[i-1],u=stations[i]
    const color=t===.755&&right[5]?trim:right[4]===plate&&t>=.766&&right[5]?[215,214,209]:right[4]
    const m=left.slice(0,4).map((x,k)=>(x+right[k])/2)
    const inside=shell((t+u)/2,m,0)
    for(const sign of [1,-1]){
     const a=shell(t,left,sign),b=shell(u,left,sign),d=shell(t,right,sign),f=shell(u,right,sign)
     face([a,b,f,d],color,inside)
    }
   }
  }
  const end=sections.at(-1)
  face([...stations.map(t=>shell(t,end,1)),...stations.slice(1,-1).reverse().map(t=>shell(t,end,-1))],end[4],shell(.38,sections.at(-2),0))
 }
 for(const side of [-1,1]){
  const bands=[0,.033,.043,.06,.085,.12,.185,.27,.36,.425,.432,.439,.445,.455,.476,.492,.5]
  foil(bands.map((y,i)=>[y,root/span,c/span,-.012+Math.max(0,y-.038)*.058,
    i>=14?accent:i===11?trim:i===10?accent:plate,y>.185&&y<=.439]),side)
  foil([[0,.563,.146,.018,plate],[.018,.569,.14,.018,plate],[.066,.587,.119,.018,plate,true],
    [.145,.614,.079,.018,plate,true],[.159,.62,.071,.018,trim],[.17,.626,.06,.018,accent]],side,false,.09,0)
 }
 foil([[.02,.52,.19,0],[.049,.565,.145,0,plate,true],[.105,.624,.086,0,plate,true],
       [.115,.632,.078,0,trim,true],[.134,.65,.06,0,accent,true]],1,true,.092,0)
 // Spinner, motor cowl, stepped seam, slender boom and tail cone.
 const body=[[0,.001,.001,.019],[.004,.009,.009,.019],[.014,.016,.016,.019],[.024,.017,.017,.019],
   [.026,.017,.017,.019],[.033,.022,.022,.018],[.05,.03,.029,.016],[.057,.031,.031,.016],
   [.062,.032,.032,.016],[.084,.035,.034,.015],[.11,.037,.036,.015],[.14,.038,.037,.015],
   [.17,.038,.037,.015],[.20,.038,.036,.015],[.235,.037,.035,.015],[.27,.035,.033,.015],
   [.31,.031,.029,.014],[.36,.026,.025,.014],[.43,.021,.021,.014],[.51,.015,.016,.014],
   [.56,.012,.014,.014],[.602,.01,.012,.014],[.65,.009,.011,.014],[.695,.006,.007,.014],[.71,.001,.002,.014]]
 loft(body.map(([x,w,h,z])=>[x,0,z,w,h]),16,(j,i)=>j<3?alloy:j===3?dark:j===7?accent:
    j<7?trim:i===0||i===7?accent:i<8?trim:i===15||i===8?alloy:plate)
 loft([[.091,0,.043,.012,.004],[.12,0,.045,.026,.024],[.137,0,.045,.029,.031],
       [.156,0,.045,.03,.034],[.16,0,.045,.03,.034],[.187,0,.045,.03,.032],
       [.22,0,.045,.026,.026],[.26,0,.043,.017,.013],[.284,0,.041,.006,.003]],14,
       (j,i)=>j===3||j===7?alloy:i===2||i===4?trim:dark)
 // Two tapered, twisted blades with contrasting tip bands. The spinner defines station zero.
 for(const direction of [-1,1]){
  const blade=[[.012,.003,.0],[.024,.008,.003],[.052,.009,.004],[.074,.007,.004],[.087,.005,.003],[.094,.002,.002]]
  for(let i=1;i<blade.length;i++){
   const point=([r,w,offset],sign)=>{
    const t=offset+sign*w
    return [.024+sign*w*(.62-r*4.3),direction*(.49*r+.872*t),.019+direction*(.872*r-.49*t)]
   }
   face([point(blade[i-1],-1),point(blade[i],-1),point(blade[i],1),point(blade[i-1],1)],i===5?accent:trim,null,.75)
  }
 }
 // Three wheel stations with rounded tires, inset hubs and paired main braces.
 function wheel(x,y,radius){
  const z=-.112+radius
  const rings=[[-.32,.49],[-.27,.8],[-.17,.97],[0,1],[.17,.97],[.27,.8],[.32,.49]]
  loft(rings.map(([t,k])=>[x,y+t*radius,z,radius*k,radius*k]),14,()=>trim,true)
  loft([-.34,.34].map(t=>[x,y+t*radius,z,radius*.48,radius*.48]),12,()=>alloy,true)
  loft([-.36,.36].map(t=>[x,y+t*radius,z,radius*.21,radius*.21]),8,()=>dark,true)
  return [x,y,z]
 }
 const nose=wheel(.07,0,.019)
 strut([.077,0,-.012],nose,.0033,alloy)
 strut([.105,0,-.012],[.074,0,-.057],.0018,trim)
 for(const side of [-1,1]){
  const hub=wheel(.236,.096*side,.024)
  strut([.191,.021*side,-.01],hub,.0034,alloy)
  strut([.254,.028*side,-.01],hub,.0027,trim)
 }
 topLayer=true
 if(pack){
  const x=xx/span
  const block=(u,v,w,h,tint)=>{
   const low=[[x+u,-w,.044],[x+v,-w,.044],[x+v,w,.044],[x+u,w,.044]]
   const high=low.map(([p,q])=>[p,q,h]),inside=[x+(u+v)/2,0,(h+.044)/2]
   face(high,tint,inside)
   for(let i=0;i<4;i++){let j=(i+1)%4;face([low[i],low[j],high[j],high[i]],tint,inside)}
  }
  block(-.044,.044,.018,.078,accent)
  for(const dx of [-.022,.022])block(dx-.0035,dx+.0035,.0185,.079,trim)
 }
 mesh=model
 meshKey=key
 }
 for(const {vertices,normal,fill,edge,center,extra} of mesh){
  if(normal&&dot(normal,view)<-.002)continue
  const points=vertices.map(transform)
  corners.push(...points)
  faces.push({points,fill,edge,d:dot(view,center)+extra})
 }
 const anchor=transform([pt,0,.105*span]);corners.push(anchor)
 const limits=i=>[Math.min(...corners.map(p=>p[i])),Math.max(...corners.map(p=>p[i]))]
 const [x0,x1]=limits(0),[y0,y1]=limits(1),scale=Math.min(536/(x1-x0),238/(y1-y0))
 const project=([x,y])=>[300+scale*(x-(x0+x1)/2),158+scale*(y-(y0+y1)/2)]
 const tag=(t,attr,text)=>{const el=document.createElementNS('http://www.w3.org/2000/svg',t);for(const k in attr)el.setAttribute(k,attr[k]);if(text)el.textContent=text;svg.append(el)}
 svg.dataset.spanM=span;svg.dataset.chordM=c;svg.dataset.cgMm=cg
 if(pack)svg.dataset.stationMm=station;else delete svg.dataset.stationMm
 const paths=faces.sort((a,b)=>a.d-b.d).map(({points,fill,edge})=>{
  const coords=points.map(p=>project(p).map(x=>x.toFixed(2)).join(',')).join(' ')
  return '<polygon points="'+coords+'" fill="'+fill+'" stroke="'+fill+'" stroke-width="'+edge+'" stroke-linejoin="round"/>'
 })
 svg.innerHTML=paths.join('')
 const [cx,cy]=project(anchor)
 tag('line',{x1:cx,x2:cx,y1:cy,y2:project(transform([pt,0,0]))[1],stroke:'#edebe6','stroke-dasharray':'4 3'})
 tag('circle',{cx,cy,r:6,fill:'#fff',stroke:'#181f1b','stroke-width':3})
 tag('text',{x:cx,y:cy-12,'text-anchor':'middle',fill:'#edebe6','font-size':16,'font-weight':700,'paint-order':'stroke',stroke:'#181f1b','stroke-width':3},'CG')
 renderKey=projectionKey
 }
 let warnings=[c>=tail-root?'Wing and tail overlap in this template.':'',pack&&(xx-.044*span<0||xx+.044*span>length)?'Pack marker outside body.':'',pt<0||pt>length?'CG outside body.':''].filter(Boolean)
 cap.textContent=(pack?'Pack '+fitted+' · '+n(r.m*1000,0)+' g at '+n(station,1)+' mm':'No pack')+'   /   '+n(mass,3)+' kg   /   CG '+n(cg,2)+' mm   /   '+n(span,3)+' m span   /   '+n(area,3)+' m²'+(r?'   /   '+(all(f[fitted+'w'])?n(f[fitted+'w'])+' W · '+sources[fitted]:'Draw unknown'):'')+' '+warnings.join(' ')
}
for(const b of document.querySelectorAll('[data-pack]'))b.onclick=()=>{fitted=b.dataset.pack;trainer()}
$('dbfTurn').oninput=()=>{az=Number($('dbfTurn').value);trainer()}
$('dbfPitch').oninput=()=>{elevation=Number($('dbfPitch').value);trainer()}
draw();
})();