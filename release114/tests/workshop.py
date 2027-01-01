import os,json,threading,tempfile,sys,csv,math
from pathlib import Path
from ui114 import Site,ThreadingHTTPServer,sync_playwright
with ThreadingHTTPServer(('127.0.0.1',0),Site) as site,sync_playwright() as pw,tempfile.TemporaryDirectory() as tmp:
 site.base=Path(sys.argv[1]).resolve()
 site.delay=False
 threading.Thread(target=site.serve_forever,daemon=True).start()
 root='http://127.0.0.1:'+str(site.server_port)
 b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'),args=['--enable-unsafe-swiftshader'])
 p=b.new_page(viewport={'width':1440,'height':1000})
 errors=[]
 p.on('pageerror',lambda e:(print('ERROR',e),errors.append(str(e))))
 p.on('dialog',lambda d:d.accept())
 p.set_default_timeout(8500)
 def go(url):p.goto(root+url,wait_until='domcontentloaded')
 def dl(q):
  with p.expect_download() as d:p.click(q)
  path=Path(tmp)/d.value.suggested_filename;d.value.save_as(path);return path
 go('/mason')
 print('Mason',p.locator('body').inner_text()[:480])
 assert '4.78' in p.inner_text('body')
 p.click('#high');print('stress',p.inner_text('body')[200:475])
 assert '4.78' not in p.inner_text('body')
 p.click('#base');p.fill('#Bcnt','1.5');assert p.is_disabled('#save')
 p.fill('#Bcnt','1');p.fill('#Aw','600')
 case=dl('#save');report=dl('#csv')
 assert '600' in report.read_text()
 p.click('[data-view=air]');packs=[dl('#'+side+'rec') for side in ['A','B']]
 assert '4.740 kg' in p.inner_text('#dbfState')
 p.click('[data-pack=B]');assert '4.890 kg' in p.inner_text('#dbfState')
 p.click('[data-pack=none]');assert '4.200 kg' in p.inner_text('#dbfState') and '355.00 mm' in p.inner_text('#dbfState')
 p.click('[data-pack=A]');p.fill('#span','2.1');assert '2.100 m span' in p.inner_text('#dbfState')
 p.locator('#dbfTurn').press('ArrowRight')
 assert p.locator('#dbfSketch polygon').count()>40
 print('PASS 3D trainer, dynamic span and fit A, B and no pack')
 p.click('#team');p.set_input_files('#file',case);p.wait_for_timeout(150);assert p.input_value('#Aw')=='600'
 for size in [320,390,760,1024,1360]:
  p.set_viewport_size({'width':size,'height':850})
  for section in ['comparison','air','steps']:
   p.click('[data-view='+section+']')
   assert p.evaluate('document.documentElement.scrollWidth')<=size,(size,section)
 print('PASS Mason save/reopen, stress, 2 pack exports, 15 layouts')
 go('/#review');p.click('#ct-open');p.fill('#ct-addedPct','50');p.wait_for_timeout(450)
 p.click('#ct-loaded');assert math.isclose(float(p.input_value('[data-i=massKg]')),1.5*float(p.input_value('#ct-massKg')))
 p.click('[data-i=exit]');p.wait_for_timeout(120);p.click('#ct-power')
 assert math.isclose(float(p.input_value('[data-i=massKg]')),float(p.input_value('#ct-massKg')))
 p.fill('[data-i=goal]','10');p.fill('[data-i=usableWh]','54')
 p.click('[data-i=exit]');p.wait_for_timeout(100);p.click('#ct-power')
 assert p.input_value('[data-i=usableWh]')=='54' and p.input_value('[data-i=goal]')=='10'
 print('PASS nominal/load and resume',p.inner_text('[data-i=status]'))
 assert 'Edited' in p.locator('[data-i=usableWh] + small').inner_text()
 p.reload(wait_until='domcontentloaded');p.click('#ct-open');p.fill('#ct-addedPct','50');p.wait_for_timeout(450);p.click('#ct-power')
 assert p.input_value('[data-i=usableWh]')=='54' and p.input_value('[data-i=goal]')=='10'
 p.click('[data-i=exit]');p.wait_for_timeout(120);p.click('#ct-loaded')
 assert p.input_value('[data-i=usableWh]')!='54'
 print('PASS Cruise reload and separation from loaded case')
 for pack in packs:
  raw=pack.read_text();pretty=Path(tmp)/'pretty.json';pretty.write_text(raw.replace(',"',',\n  "'))
  p.set_input_files('[data-i=load]',pretty);p.wait_for_timeout(150)
  print(pack.name,p.inner_text('[data-i=report]'))
  assert 'restored' in p.inner_text('[data-i=report]')
  p.set_input_files('[data-i=file]',pretty);p.wait_for_timeout(160)
  assert 'Matched' in p.inner_text('[data-i=report]')
  data=json.loads(raw);data['result']['range']['rangeKm']+=10
  pretty.write_text(json.dumps(data));p.set_input_files('[data-i=load]',pretty);p.wait_for_timeout(160)
  assert 'Held' in p.inner_text('[data-i=report]')
 go('/diagnosis');p.click('[data-check114=height]');out='#review114 output'
 print(p.inner_text(out)); assert 'undetectable' in p.inner_text(out)
 p.fill('[name=bias]','-10');p.click('#review114 [type=submit]');assert '-10.0 cm' in p.inner_text(out)
 for key,expected in [('Bay heat','Device case'),('Radome','falls below'),('SST / forces','Signed')]:
  p.get_by_role('button',name=key,exact=True).click()
  print(key,p.inner_text(out));assert expected in p.inner_text(out)
 p.set_input_files('[aria-label="Modified force.dat"]',{'name':'force.dat','mimeType':'text/plain','buffer':b'1 0.65 0 0 0.6 0 0 0.05 0 0\n2 0.64 0 0 0.59 0 0 0.05 0 0'})
 p.wait_for_timeout(120);assert '0.64000' in p.inner_text(out)
 p.get_by_role('button',name='Use ΔCdA for XR').click();assert float(p.evaluate('sessionStorage.xrDrag114'))<0
 p.get_by_role('button',name='Pack search').click();p.fill('[name=p04]','14.8');p.fill('[name=p05]','30');p.click('#review114 [type=submit]');assert p.evaluate('FTChecks.packs()[0][5]')==14.8
 go('/index.html#electrical');p.wait_for_timeout(750)
 p.click('[data-check114=packs]');p.fill('[name=p04]','14.8');p.fill('[name=p05]','30');p.click('#review114 [type=submit]');p.click('#review114 header button')
 trial=p.evaluate('''()=>{const r=XRLink.decision865({name:"Check",equipment:[{id:"battery",massG:500,centerMm:[300,0,0]}]},{massKg:3,cgMm:[400,0,0],holdIds:[]},{minutes:5,maxKg:5,minV:10,minX:200,maxX:500,reserveA:0,marginC:0});return r.trials[1]}''')
 print('legacy candidate',trial['volts'],trial['design']['equipment'][0]['centerMm'])
 assert trial['volts']==trial['design']['powerPack']['volts']==14.8 and trial['design']['equipment'][0]['centerMm'][0]==330
 print('electrical',p.locator('#powerDesk').is_visible(),p.locator('#busFields').inner_text()[:130])
 if not p.locator('#powerDesk').is_visible():p.click('#powerTab')
 p.locator('#busFields input').nth(1).fill('0.65');p.locator('#busFields input').nth(1).blur();p.wait_for_timeout(500)
 print(p.inner_text('#readouts'))
 report=dl('#powerCSV');row=next(csv.DictReader(report.open()));print('bus',report.name,row.get('capacity_Ah'),row.get('scope'))
 assert float(row['capacity_Ah'])==.65 and row['case_id'] and row['scope']=='accessory'
 assert not errors,errors
 print('PASS workshop, cruise, checks and bus')
 b.close();site.shutdown()
