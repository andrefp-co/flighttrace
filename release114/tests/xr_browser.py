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
 p.on('pageerror',lambda e:(print('ERROR',e.stack),errors.append(str(e))))
 p.on('dialog',lambda d:d.accept())
 p.set_default_timeout(8500)
 def go(url):p.goto(root+url,wait_until='domcontentloaded')
 def dl(q):
  with p.expect_download() as d:p.click(q)
  path=Path(tmp)/d.value.suggested_filename;d.value.save_as(path);return path
 p.set_default_timeout(45000)
 go('/studio?projects=1&xr=23')
 p.locator('#xrLoadout75').click()
 p.fill('#q972','25');p.fill('#offY114','54');p.fill('#offZ114','-30');p.fill('#drag114','-0.0017')
 p.click('#payload97');p.wait_for_timeout(600)
 p.click('#xrLab76');p.click('[data-section=power]')
 print('status',p.inner_text('#r97-sweepStatus'))
 p.click('#r97-sweep');p.locator('#r97-saveFault:enabled').wait_for(timeout=165000)
 print('results',p.inner_text('#r97-sweepStatus'))
 file=dl('#r97-saveFault')
 records=list(csv.DictReader(file.open()))
 print(records[0])
 assert len(records)==len(set(r['caseId'] for r in records))==14
 for row in records:
  assert abs(float(row['packWh'])-79.92)<1e-5
  assert float(row['deltaCdA_m2'])==-.0017
  assert abs(float(row['massKg'])-3.67052396639)<1e-5
 assert not errors
 print('PASS native XR113 payload, signed drag and 14-case matched sweep export')
 b.close();site.shutdown()
