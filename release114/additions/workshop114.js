(()=>{
 const memory=new Map(),states=new WeakMap()
 const key=model=>{
   const project=new URL(location.href).searchParams.get('project')
   return 'ft:cruise:114:'+JSON.stringify([/^[a-f0-9]{32}$/.test(project)?project:'guest',location.pathname,model||null])
 }
 function remember(P,K,model){
   const s=states.get(P('goal'))
   if(s)s.keep()
 }
 function bind(P,K,engine,refresh,model){
   const scope=key(model),labels={},origin={},name=k=>model&&['massKg','areaM2','spanM'].includes(k)?'Lift':'Example'
   let stored=true
   const note=document.createElement('p')
   note.className='fw-note';note.setAttribute('role','status');P('source').after(note)
   function keep(){
    const d={inputs:Object.fromEntries(K.map(k=>[k,P(k).value])),stress:P('stress').checked,goal:P('goal').value,origin}
    memory.set(scope,d)
    try{sessionStorage.setItem(scope,JSON.stringify(d))}catch{stored=false}
    note.textContent=stored?'Draft kept for this tab and input snapshot. Save case before closing the tab.':'Storage unavailable. Closing this page will lose your draft. Save case first.'
   }
   states.set(P('goal'),{keep})
   function mark(k,v){labels[k].textContent=' · '+v;origin[k]=v}
   for(const k of [...K,'goal']){
    const t=document.createElement('small');labels[k]=t;P(k).after(t);mark(k,name(k))
    P(k).addEventListener('input',()=>{mark(k,'Edited');keep()})
   }
   P('stress').addEventListener('change',keep)
   P('reset').addEventListener('click',()=>{for(const k in labels)mark(k,name(k));keep()})
   function apply(d,fromFile=false){
     const tags=['Edited','Lift','Example','File']
     for(const k of K) P(k).value=d.inputs[k]
     P('stress').checked=d.stress
     if(d.goal!==undefined) P('goal').value=d.goal
     for(const k in labels)if(!fromFile||k!=='goal')mark(k,fromFile?'File':tags.includes(d.origin?.[k])?d.origin[k]:name(k))
     refresh();keep()
   }
   let old=memory.get(scope)
   try{old=old||JSON.parse(sessionStorage.getItem(scope))}catch{}
   if(old&&typeof old.stress==='boolean'&&typeof old.goal==='string'&&K.every(k=>typeof old.inputs?.[k]==='string')){apply(old);P('report').textContent='Resumed your edits from this tab. Reset restores the Lift snapshot.'}
   P('restore').onclick=()=>P('load').click()
   P('load').onchange=async event=>{
     const file=event.target.files[0];event.target.value=''
     if(!file)return
     try{
       if(file.size>8192)throw Error('Use a FlightTrace cruise case up to 8 KB.')
       const text=await file.text(),d=JSON.parse(text)
       if(!K.every(k=>Number.isFinite(d.inputs?.[k]))||typeof d.stress!=='boolean') throw Error('Check the inputs and scenario.')
       engine.review(d.inputs,d.stress,text)
       apply(d,true)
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
