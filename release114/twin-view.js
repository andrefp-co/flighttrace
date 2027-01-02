// Isolated design review. A view change never writes the editable aircraft's model or ledger.
let inspection=null,loading116=0
function switch116(){
 pressed('xrTwin116',!!inspection)
 say('xrTwin116',inspection?'Back to XR':'Twin CAD')
 $('xrEvidence75').disabled=$('xrMass75').disabled=!!inspection
 $('xrCanvas').setAttribute('aria-label',inspection?'Twin installation study. Drag to orbit, tap to inspect.':'Editable aircraft assembly. Drag to orbit, pinch to zoom, tap a component to edit.')
 view.set(parts);refresh();slider();camera(orient);busy()
}
function return116(){
 ++loading116
 if(!inspection)return
 const saved=inspection;inspection=null
 ;({parts,selected,hidden,isolate,panel,section,explode,xray,measuring,orient}=saved)
 closed.clear();saved.closed.forEach(id=>closed.add(id))
 $('xrQuery75').value=saved.query;$('xrFilter75').value=saved.filter
 switch116()
}
async function open116(){
 if(inspection){return116();return}
 if(tab!=='design')go('design')
 if(!parts||sweeping)throw Error('Wait for the current calculation to finish.')
 if($('xrTwin116').textContent==='Loading…')return
 const request=++loading116
 say('xrTwin116','Loading…')
 try{
  const alt=await readCAD(true)
  if(request!==loading116||tab!=='design')return
  inspection={parts,selected,hidden,isolate,panel,section,explode,xray,measuring,orient,closed:[...closed],query:$('xrQuery75').value,filter:$('xrFilter75').value}
  hidden=new Set();closed.clear();$('xrQuery75').value='';$('xrFilter75').value=''
  parts=alt;selected=section=null;panel='overview';isolate=xray=measuring=false;explode=0;orient='iso'
  switch116();dock('inspect')
 }catch(e){if(inspection)return116();throw e}
 finally{if(!inspection)say('xrTwin116','Twin CAD')}
}
function inspect116(next){
 panel=next==='part'&&!selected?'overview':next
 for(const [id,key]of [['xrOverview75','overview'],['xrLoadout75','loadout'],['xrPart75','part']])pressed(id,key===panel)
 const p=panel==='part'?current():null
 const contents=p?topTag(p.id,p.part.group)+'<h3>'+esc(p.part.name)+'</h3>'+
   pair('Envelope · mm',Array.from(p.sizeMm,x=>num(x,2)).join(' × '))+
   pair('Allowance',p.part.grams?num(p.part.grams,2)+' g':'Grouped')+
   '<p>'+esc(p.part.material||'Material unverified')+'</p><button class="xaWide" id="xrSolo75">'+(isolate?'Show all':'Isolate')+'</button><button class="xaWide" id="stl97">Export part STL</button>':
   topTag('Twin installation','114.6 · HOLD')+'<h3>Survey aircraft</h3>'+
   pair('Design review',parts.length+' parts')+pair('Wing dihedral','7° outboard')+pair('Fins','126 mm')+
   pair('Drive pair','11 × 10 in')+pair('Air brakes','60 × 50 mm each')+pair('LiDAR sink','30 fins · 6.5 W study')+
   (panel==='loadout'?pair('Added allowance','594 g')+'<p>P181 lacks certified alloy and temper. P190–197 remain hardware gauges. The mass model uses grouped allowances. Select an item to inspect its bounding dimensions and material status. Verify the installed mass and balance.</p>':
   '<p>Select a part or search the tree. The mounts, motor interiors and cooling package include estimated geometry. The flight deck and editable project retain their reference configuration.</p>')+
   '<button class="xaWide" id="mesh116">Export assembly STL</button>'
 body().innerHTML='<div class="xaScroll">'+contents+'<button class="xaWide xaPrimary" id="compare116">Compare missions</button><button class="xaWide" id="back116">Return to editable XR</button><p>Inspection only · flight release HOLD.</p></div>'
 hit('back116',return116)
 hit('compare116',()=>{go('verify',false,'study');$('goTwin115').click()})
 if(p){
  hit('xrSolo75',()=>{if(isolate){isolate=false;setView();tree();camera('fit')}else fitSelection();inspect116('part')})
  hit('stl97',()=>saveMesh([p]))
 }else hit('mesh116',()=>saveMesh(parts))
}
