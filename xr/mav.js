// Passive MAVLink 1/2 reader. Common dialect only. Signed packets are never treated as authenticated.
'use strict'
function receiver(){
 const specs={0:[50,9],1:[124,43],24:[24,52],30:[39,28],33:[104,28],36:[222,37],74:[20,20]}
 const report={checked:0,unknown:0,invalid:0,signed:0,heartbeats:0,raw:0,clocks:0,history:[],rejected:0}
 const info={};let tail=new Uint8Array(),sys=null
 function accumulate(c,v){let tmp=(v^(c&255));tmp=(tmp^(tmp<<4))&255;return ((c>>8)^(tmp<<8)^(tmp<<3)^(tmp>>4))&65535}
 function add(a){
  const buf=new Uint8Array(tail.length+a.length);buf.set(tail);buf.set(a,tail.length)
  let i=0
  for(;i<buf.length;){
   if(buf[i]!==254&&buf[i]!==253){i++;continue}
   const v2=buf[i]===253,head=v2?10:6
   if(i+head>buf.length)break
   const l=buf[i+1],signed=v2&&(buf[i+2]&1),end=i+head+l,total=end+2+(signed?13:0)
   if(v2&&(buf[i+2]&254)){i++;continue}
   const id=v2?(buf[i+7]+256*buf[i+8]+65536*buf[i+9]):buf[i+5]
   if(total>buf.length)break
   if(!Object.hasOwn(specs,id)){report.unknown++;i=total;continue}
   const [extra,size]=specs[id]
   let c=65535
   for(let j=i+1;j<end;j++)c=accumulate(c,buf[j])
   c=accumulate(c,extra)
   if(c!==buf[end]+256*buf[end+1]||l===0||l>size){i++;report.invalid++;continue}
   const who=buf[i+(v2?5:3)],comp=buf[i+(v2?6:4)]
   if(comp!==1||who===0||(sys!==null&&who!==sys)){report.rejected++;i=total;continue}
   sys=who;report.sys=sys;report.checked++;if(signed)report.signed++
   const bytes=new Uint8Array(size);bytes.set(buf.subarray(i+head,end))
   const d=new DataView(bytes.buffer);i=total
   const num=(k,v)=>{if(Number.isFinite(v))info[k]=v}
   if(id===0){info.armed=!!(bytes[6]&128);info.mode=d.getUint32(0,true);report.heartbeats++}
   if(id===1){const mv=d.getUint16(14,true),a=d.getInt16(16,true);info.volt=mv===65535?null:mv/1000;info.amps=a===-1?null:a/100}
   if(id===24)info.fix=bytes[28]
   if(id===36&&bytes[20]===0){info.out=[4,6,8,10].map(j=>d.getUint16(j,true));report.raw++}
   if(id===74)num('air',d.getFloat32(0,true))
   if(id===30){num('pitch',d.getFloat32(8,true)*180/Math.PI);num('roll',d.getFloat32(4,true)*180/Math.PI)}
   if(id===33)num('height',d.getInt32(16,true)/1000)
   if(id===30||id===33){info.ms=d.getUint32(0,true);report.clocks++}
   if(report.history.length>=18000)report.history.splice(0,1000)
   if(id===30||id===0||id===36||id===33)report.history.push({...info})
  }
  tail=buf.slice(i);report.last={...info};report.pending=tail.length;return report
 }
 return {add,report}
}
if(typeof module==='object')module.exports=receiver
