"""Install the review-only twin and bump only affected script URLs."""
from pathlib import Path
from hashlib import sha256
import re,shutil
home=Path(__file__).resolve().parent
def upgrade(target,folder):
    base=target/'xr/r23'
    for name,digest in [('cad116.json','55602b1dd30daea687114410a46f90922d8aba4d8c1cfedfb6e8ad633b559d14'),('cad116.bin.gz','108e6369073b1e883d87051b652956c62ae42e6903c62b7f3cdab01a01f39c70')]:
        if sha256((folder/name).read_bytes()).hexdigest()!=digest:raise ValueError('Unexpected twin geometry '+name)
        shutil.copyfile(folder/name,base/name)
    for entry in ('index.html','hub.html','studio.html','survey.html','diagnosis.html','desktop-worker.js','static/v86/studio113.js','static/v86/hub.js','xr/r23/native113.js','mason.html'):
        f=target/entry
        text=f.read_bytes().decode()
        for name in ('desktop-worker.js','hub.js','studio113.js','native113.js','twin115.js'):
            text=text.replace(name+'?v=1145',name+'?v=1146')
        text=text.replace('native113"?".js?v=1145','native113"?".js?v=1146')
        text=text.replace('mason.js?v=1144','mason.js?v=1146')
        text=text.replace('release!==1145','release!==1146').replace('release:1145','release:1146')
        if entry=='static/v86/studio113.js':
            # The XR shortcut opens an existing or newly created project through a second navigation.
            text=text.replace('"use strict";','''"use strict";try{const url=new URL(location.href);if(url.searchParams.get("xr")==="23"&&url.searchParams.get("twin")==="1")sessionStorage.setItem("ft-twin-116",String(Date.now()))}catch{};''',1)
        if entry=='desktop-worker.js':
            text=text.replace('flighttrace-r1145-','flighttrace-r1146-').replace('"flighttrace-r1144-86.114"?202:1','"flighttrace-r1144-86.114"?202:e===prefix+"flighttrace-r1145-86.114"?202:1')
            text=text.replace('"xr/r23/cad113.bin.gz"','"xr/r23/cad116.bin.gz","xr/r23/cad116.json","xr/r23/cad113.bin.gz"')
        f.write_bytes(text.encode())
    f=base/'native113.js'
    s=f.read_text()
    def patch(a,b):
        nonlocal s
        if s.count(a)!=1:raise RuntimeError((a,s.count(a)))
        s=s.replace(a,b)
    patch("const groupNames = {","const groupNames = {drive:'Twin drives',brakes:'Air brakes',")
    patch("tones[p.part.group] || 0.66, mark","p.part.shade ?? (tones[p.part.group] || 0.66), mark")
    patch("    <div class=\"xaStrip\">",'    <div class="xaStrip"><button type="button" id="xrTwin116" aria-pressed="false">Twin CAD</button>')
    patch("const idx=(id=selected)=>sources.","const idx=(id=selected)=>(inspection?parts:sources).")
    patch('function rebuild(){',(home/'twin-view.js').read_text()+'\nfunction rebuild(){')
    patch("function commit(next,kind='edit'){","function commit(next,kind='edit'){\n if(inspection)throw Error('Return to the editable XR before making changes.')")
    patch("function move(id,delta){","function move(id,delta){\n if(inspection){setView();return}")
    patch('function detail(next){','function detail(next){\n if(inspection)return inspect116(next)')
    patch('function overview(){','function overview(){\n if(inspection)return')
    patch('disabled=!stack.length||sweeping','disabled=!!inspection||!stack.length||sweeping')
    patch("say('xrSync75','R23 · '","say('xrSync75',inspection?'Twin · HOLD':'R23 · '")
    patch('function go(mode,restore=false,focus){','function go(mode,restore=false,focus){\n return116()')
    patch('$(id).disabled=block||!parts','$(id).disabled=!!inspection||block||!parts')
    patch("'XR-R23-display.stl'","(inspection?'XR-Twin-116-display.stl':'XR-R23-display.stl')")
    patch('function bind(){\n bindControls()',"""function bind(){
 jump('xrTwin116',open116);jump('studyCAD116',open116)
 bindControls()""")
    patch("if(e.key==='Escape')show('xrDrop75',false)","if(inspection){if(e.key==='Escape')return116();return}\n  if(e.key==='Escape')show('xrDrop75',false)")
    patch("async function readCAD(){","async function readCAD(study=false){")
    patch("fetch(path+'cad113.json?v=1145')","fetch(path+(study?'cad116.json':'cad113.json?v=1145'))")
    patch("fetch(path+'cad113.bin.gz')","fetch(path+(study?'cad116.bin.gz':'cad113.bin.gz'))")
    patch('sum!==data.checksum||data.parts.length!==302',"sum!==data.checksum||data.parts.length!==(study?337:302)||(study&&data.type!=='FlightTrace.Twin.116')")
    patch('meta=data;const rows=[]','if(!study)meta=data;const rows=[]')
    patch('for(const p of meta.parts){\n  const vs','for(const p of data.parts){\n  const vs')
    patch("$('xrLoad75').value=rows.length","if(!study)$('xrLoad75').value=rows.length")
    patch("if(rows.length%40===0){say","if(!study&&rows.length%40===0){say")
    patch("  calculate()\n  connect()","  calculate()\n  connect()\n  let pending=false;try{pending=Date.now()-Number(sessionStorage.getItem('ft-twin-116'))<180000;sessionStorage.removeItem('ft-twin-116')}catch{}\n  if(pending||params.get('twin')==='1')handle(open116)()")
    patch('<button class="control" id="goTwin115">','<button class="control" id="studyCAD116">Twin CAD</button> <button class="control" id="goTwin115">')
    patch('<p id="reportTwin115"','<label><input type="checkbox" id="creditTwin116"> Recalculate without the assumed 0.0025 m² drag reduction</label><p id="reportTwin115"')
    patch(' key.oninput=reset'," key.oninput=reset\n $('creditTwin116').onchange=reset")
    patch('humidityPct=Number(mode.value)',"humidityPct=Number(mode.value),noDragCredit=$('creditTwin116').checked")
    patch('map(Number),humidityPct})','map(Number),humidityPct,noDragCredit})')
    patch("revision:'114.5'","revision:'114.6',noDragCredit")
    patch("report.textContent='Case '+id","report.textContent=(noDragCredit?'No drag credit. ':'Assumed drag reduction. ')+'Case '+id")
    s=re.sub(r'(<span id="countTwin115">).*?(</span>)',r'\g<1>5,832/5,832 short cases. At 55°C the estimated cooling and drag changes give 972/972 missions. Removing the drag benefit leaves 960/972. Separate sustained demand failed in 43/972 cases.\2',s)
    s=re.sub(r'<p>Proposed design only\. Two modeled AT3520 .*?</p>','<p>Two AT3520 KV550 drives with 11 × 10 in propellers. Added allowance 594 g. The APC map, 14 W/K cooling link and fairing benefit are unverified. All 2,052 powered stability cases decay in the augmented model. Excluding propeller effects leaves 3 extended and 132 severe failures. Single-drive operation remains unresolved.</p>',s)
    patch("p.sourceName=p.name;rows.push","if(study)p.twin=true;p.sourceName=p.name;rows.push")
    patch("gl.uniform1f(u.finish,(g===","gl.uniform1f(u.finish,p.part.twin&&/^[LR]M01$/.test(id)?6:p.part.twin&&(id==='P53'||id==='P55')?7:p.part.twin&&(g==='airframe'||g==='hatches'||id==='P45')?8:(g===")
    patch("if(finish==1.) {","""if(finish==6.) {
          float radius=length(vec2(y-660.,z-40.));
          tone=radius>124.&&radius<133.?.07:radius>118.&&radius<120.?.79:.19;
        } else if(finish==1. || finish==8.) {
          if(finish==8.)x+=119.*clamp((y-248.)/612.3,0.,1.);""")
    patch("} else if(finish==2.) {","} else if(finish==2. || finish==7.) {\n          if(finish==7.)z+=max(0.,z-44.)*.825;")
    f.write_bytes(s.encode())
