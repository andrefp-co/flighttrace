"""Recalculate selected study rows in Chromium and verify power and release bounds."""
import csv,sys,threading,tempfile,os,contextlib,json,io
from pathlib import Path
from ui114 import Site,ThreadingHTTPServer,sync_playwright

@contextlib.contextmanager
def origin(root):
    if root.startswith('https://'):
        yield root.rstrip('/')
        return
    with ThreadingHTTPServer(('127.0.0.1',0),Site) as host:
        host.base=Path(root).resolve()
        host.delay=False
        threading.Thread(target=host.serve_forever,daemon=True).start()
        try:yield 'http://127.0.0.1:'+str(host.server_port)
        finally:host.shutdown()

def verify(browser,root,width,workdir,ids):
    errors=[]
    page=browser.new_page(viewport={'width':width,'height':920},has_touch=width<800,is_mobile=width<800)
    page.set_default_timeout(120000)
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto(root+'/studio?projects=1&xr=23',wait_until='domcontentloaded')
    page.locator('#xrLab76').click()
    page.locator('[data-section=study]').click()
    page.locator('#goTwin115').click()
    controls=page.locator('#panelTwin115')
    assert controls.is_visible()
    print('Viewport',width,'inner, visible',controls.evaluate('e=>[e.scrollWidth,e.clientWidth]'))
    assert controls.evaluate('e=>e.scrollWidth<=e.clientWidth+2')
    report=page.locator('#reportTwin115')
    def download(selector):
        with page.expect_download() as d:page.locator(selector).first.click()
        dest=workdir/d.value.suggested_filename
        d.value.save_as(dest)
        return dest
    for val in ('-1','0.1','5832',''):
        page.fill('#keyTwin115',val)
        page.click('#runTwin115')
        assert 'whole case ID' in report.inner_text()
        assert page.locator('#saveTwin115').is_disabled()
    rows=list(csv.reader(download('a[href$="paired114.csv"]').open()))
    assert len(rows)==5833
    for id in ids:
        page.fill('#keyTwin115',str(id))
        page.click('#runTwin115')
        page.wait_for_function('()=>!document.querySelector("#runTwin115").disabled',timeout=150000)
        print(id,report.inner_text(),flush=True)
        assert 'HOLD' in report.inner_text()
        saved=json.loads(download('#saveTwin115').read_bytes())
        r=saved['sample']
        row=rows[id+1]
        assert saved['release']=='HOLD' and r['i']==id and saved['XR113']['end']==row[9]
        assert saved['XR113']['jointPass']==(row[46]=='1')
        assert saved['input']==list(map(float,row[:9]))
        if r['peak'] is not None:assert 0<=r['peak']<=45
        if r['gate']:assert 0<r['dist']<120 and r['peakG']<=3 and 0<r['sink']<=.35 and r['elev']>=3
        if id==21:assert row[9]=='climb / Current limited' and r['gate']==1
    page.fill('#keyTwin115','0')
    page.select_option('#modeTwin115','60')
    assert page.input_value('#keyTwin115')=='594'
    page.click('#runTwin115')
    page.wait_for_function('()=>!document.querySelector("#runTwin115").disabled',timeout=150000)
    assert 'Level tracking' in report.inner_text()
    hot=json.loads(download('#saveTwin115').read_bytes())
    assert hot['sample']['startC']==55 and hot['sample']['humidityPct']==60 and hot['sample']['watch']['both']>=285
    page.fill('#keyTwin115','21')
    page.click('#runTwin115')
    assert 'Select a 55' in report.inner_text() and page.locator('#saveTwin115').is_disabled()
    page.select_option('#modeTwin115','0')
    page.click('#closeTwin115')
    assert not controls.is_visible()
    page.click('#goTwin115')
    assert page.locator('#saveTwin115').is_disabled()
    for kind,n in [('materials',9),('evidence',12)]:
        path=download(f'a[href$="{kind}115.csv"]')
        records=list(csv.DictReader(path.open()))
        assert len(records)==n
        if kind=='evidence':assert all(t['flight_release']=='HOLD' and not t['measured_status'] for t in records)
    assert not errors,errors
    page.close()
    print('PASS',width,len(ids),'live calculations and export checks',flush=True)

if __name__=='__main__':
    with origin(sys.argv[1]) as base,sync_playwright() as pw,tempfile.TemporaryDirectory() as temp:
        browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'),args=['--enable-unsafe-swiftshader'])
        try:
            verify(browser,base,1440,Path(temp),[21,165,343,176,3919,5300,5655,5349] if '--smoke' not in sys.argv else [21,165,343])
            verify(browser,base,390,Path(temp),[21])
        finally:browser.close()
