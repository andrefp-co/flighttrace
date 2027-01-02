"""Assemble the hosted Studio from the original 113 Pages ZIP and verify every changed file."""
from pathlib import Path
from hashlib import sha256
from argparse import ArgumentParser
from zipfile import ZipFile, ZIP_DEFLATED, ZipInfo
import subprocess,csv,json,base64,io
home=Path(__file__).resolve().parent
digest=lambda data:sha256(data).hexdigest()
def build(original,target,geometry=None):
    recipe=json.loads((home/'release.json').read_text())
    if digest(original.read_bytes())!=recipe['source']: raise ValueError('Use the unchanged SWORT-FlightTrace-113.zip.')
    target.mkdir(parents=True,exist_ok=False)
    with ZipFile(original) as archive:
        archive.extractall(target)
    for name,record in recipe['edits'].items():
        raw=(target/record['source']).read_bytes()
        edits=json.loads((home/'patches'/record['patch']).read_text())
        result=b''.join(raw[op[0]:op[0]+op[1]] if isinstance(op,list) else op.encode('utf8') for op in edits)
        (target/name).write_bytes(result)
    for name,loc in recipe['copy'].items():
        (target/name).write_bytes((home/loc).read_bytes())

    # Change design annotations only. An allocation is not a measured mass or material.
    cad=target/'xr/r23/cad113.json'
    obj=json.loads(cad.read_text())
    by_id={v['id']:v for v in obj['parts']}
    if len(by_id)!=302:raise ValueError('Unexpected assembly')
    by_id['P181']['material']='HOLD · Legacy material conflict · confirm current specification'
    for i in range(190,198):
        by_id['P'+str(i)]['material']='HOLD · Fastener gauge · verify hardware specification'
    for i in ['L01','L02']:
        by_id[i]['group']='equipment'
    traced=[v for v in obj['parts'] if v['material']=='Unspecified · mass allocated']
    if len(traced)!=58:raise ValueError('Unexpected allocation count')
    for v in traced:v['material']='Budget traced · material unverified'
    cad.write_bytes(json.dumps(obj,ensure_ascii=False,separators=(',',':')).encode())
    # Revise only changed script URLs. Fonts, style sheets and unrelated query keys stay pinned.
    for entry in ('index.html','hub.html','studio.html','survey.html','diagnosis.html','desktop-worker.js',
                  'static/v86/studio113.js','static/v86/hub.js','xr/r23/native113.js'):
        f=target/entry
        text=f.read_bytes().decode()
        for name in ('desktop-worker.js','hub.js','studio113.js','native113.js','twin115.js','checks114.js','survey-ui-928.js'):
            text=text.replace(name+'?v=1144',name+'?v=1145')
        text=text.replace('cad113.json?v=114"','cad113.json?v=1145"').replace("cad113.json?v=114'","cad113.json?v=1145'")
        text=text.replace('native113"?".js?v=1144','native113"?".js?v=1145')
        text=text.replace('release!==1144','release!==1145').replace('release:1144','release:1145')
        if entry=='desktop-worker.js':
            text=text.replace('flighttrace-r1144-','flighttrace-r1145-')
            text=text.replace('"flighttrace-r1143-86.114"?197:1','"flighttrace-r1143-86.114"?197:e===prefix+"flighttrace-r1144-86.114"?202:1')
        f.write_bytes(text.encode())
    # Generate the flight input from the pinned aircraft configuration without shipping its geometry.
    p=target/'xr/r23/native113.js'
    import runpy
    runpy.run_path(str(home/'twin116.py'))['upgrade'](target,geometry or original.parent/'XR116')
    if digest(p.read_bytes())!=recipe['hashes']['xr/r23/native113.js']:raise RuntimeError('Wrong aircraft version')
    subprocess.run(['node',home/'profile.cjs',p,target/'survey-xr113.json'],check=True)
    with (target/'xr/r23/c113/paired.csv').open() as i,(target/'xr/r23/c113/paired114.csv').open('w',newline='') as o:
        rows=csv.reader(i);w=csv.writer(o)
        w.writerow(next(rows)+['scenarioId','revision','ratedWh','startProtocol','priorSoak','humidityPct','dwellS','packId'])
        for r in rows:w.writerow(r+['XR113-'+r[0],'XR113','79.92','conditioned','unrecorded','unrecorded','0','P137F'])
    offline=(target/'mason.html').read_text().replace('<link rel="stylesheet" href="/mason.css?v=1144">','<style>'+(target/'mason.css').read_text()+'</style>').replace('<script defer src="/mason.js?v=1146"></script>','<script>'+(target/'mason.js').read_text()+'</script>')
    for font,kind in [('plex-mono.woff2','font/woff2'),('plex-sans.woff2','font/woff2'),('wordmark-light-72h.png','image/png'),('emblem-small.webp','image/webp')]:
        offline=offline.replace('/brand/'+font+'?v=86','data:'+kind+';base64,'+base64.b64encode((target/'brand'/font).read_bytes()).decode())
    offline=offline.replace('<a download="FlightTrace-Mason-DBF.html" href="/FlightTrace-Mason-DBF.html">Download offline</a>','').replace('href="/"','href="https://swort.org/"').replace('href="/studio?','href="https://swort.org/studio?')
    (target/'FlightTrace-Mason-DBF.html').write_bytes(offline.encode())
    # Store the original driver bundle without platform- or clock-dependent metadata.
    import zipfile
    ref=home/'reference77'
    with zipfile.ZipFile(target/'FlightTrace-Reference-77.zip','w') as archive:
        for file in sorted(ref.rglob('*')):
            if file.is_file() and '__pycache__' not in file.parts:
                member=zipfile.ZipInfo(file.relative_to(ref).as_posix(),(2027,1,1,0,0,0))
                member.create_system=3
                member.external_attr=0o100644<<16
                archive.writestr(member,file.read_bytes())
    import runpy
    propulsion=runpy.run_path(str(home/'propulsion/build.py'))
    propulsion['generate'](home/'propulsion',target)
    for name,expected in recipe['hashes'].items():
        if digest((target/name).read_bytes())!=expected:raise RuntimeError('Unexpected output for '+name)
    print(len(recipe['hashes']),'release files verified')
def package(target,path):
    with ZipFile(path,'x') as z:
        for p in sorted(target.rglob('*')):
            if p.is_file():
                if p.stat().st_size>25*1024**2:raise ValueError(p)
                z.writestr(ZipInfo(p.relative_to(target).as_posix(),(2026,12,31,0,0,0)),p.read_bytes(),compress_type=ZIP_DEFLATED,compresslevel=6)
    with ZipFile(path) as z:assert z.testzip() is None
    print(path,digest(path.read_bytes()))
if __name__=='__main__':
    a=ArgumentParser();a.add_argument('original',type=Path);a.add_argument('target',type=Path);a.add_argument('--zip',type=Path)
    a.add_argument('--cad',type=Path)
    args=a.parse_args();build(args.original,args.target,args.cad)
    if args.zip:package(args.target,args.zip)
