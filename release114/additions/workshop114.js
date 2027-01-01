(()=>{
 const memory=new Map()
 const key=model=>JSON.stringify([model?.massKg,model?.areaM2,model?.spanM,!!model?.loaded])
 function remember(P,K,model){
   memory.set(key(model),{inputs:Object.fromEntries(K.map(k=>[k,P(k).value])),stress:P('stress').checked,goal:P('goal').value})
 }
 function bind(P,K,engine,refresh,model){
   function apply(d){
     for(const k of K) P(k).value=d.inputs[k]
     P('stress').checked=d.stress
     if(d.goal!==undefined) P('goal').value=d.goal
     refresh()
   }
   const old=memory.get(key(model))
   if(old){apply(old);P('report').textContent='Resumed your edits from this tab. Reset restores the Lift snapshot.'}
   P('restore').onclick=()=>P('load').click()
   P('load').onchange=async event=>{
     const file=event.target.files[0];event.target.value=''
     if(!file)return
     try{
       if(file.size>8192)throw Error('Use a FlightTrace cruise case up to 8 KB.')
       const text=await file.text(),d=JSON.parse(text)
       if(!K.every(k=>Number.isFinite(d.inputs?.[k]))||typeof d.stress!=='boolean') throw Error('Check the inputs and scenario.')
       engine.review(d.inputs,d.stress,text)
       apply(d)
       P('report').textContent='Inputs restored and result recomputed. The target distance is local to this tab.'
     }catch(e){P('report').textContent='Held. '+e.message}
   }
 }
 function limits(w){
   const note=document.getElementById('warning114')
   if(note)note.textContent=w.threshold>=w.volts?'Low voltage threshold is at or above supply voltage. Check the monitor before comparing packs.':''
 }
 function bus(power,send,csv,busData,name,readRows){
   const time=new Date().toISOString(),tag=(name||'Project').normalize().replace(/[^\p{L}\p{N}._-]+/gu,'_').replace(/^[._-]+/,'')||'Project'
   const ref=crypto.randomUUID?.()??String(Date.now())
   const meta={project:tag,case_id:ref,export_utc:time,release:114,scope:'accessory',supply_V:busData.volts,capacity_Ah:busData.ah,initial_pct:busData.initialPct}
   send('bus-'+tag+'-'+ref.slice(0,8)+'.csv',csv(readRows().map(r=>({...r,...meta}))))
 }
 window.Workshop114={remember,bind,limits,bus}
})()
