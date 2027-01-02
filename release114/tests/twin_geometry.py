"""Open, select, isolate, measure and export from the twin viewer. Restore the editable reference."""
from twin_browser import origin,sys,sync_playwright,os
from pathlib import Path
from tempfile import TemporaryDirectory
import struct,json
def check(b,url,width,tmp):
    errors=[]
    p=b.new_page(viewport={'width':width,'height':900},has_touch=width<768,is_mobile=width<768)
    p.set_default_timeout(110000)
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.goto(url+'/studio?projects=1&xr=23&twin=1',wait_until='domcontentloaded')
    get=lambda id:p.locator("#"+id)
    try:
        p.wait_for_selector('#back116',state='attached')
        get=lambda id:p.locator('#'+id)
        click=lambda id:get(id).click()
        print('CAD',width,get('xrDatum75').text_content(),flush=True)
        assert '337' in get('xrDatum75').text_content()
        assert get('xrSave75').is_disabled() and get('xrDeck82').is_disabled()
        if width<768:click('xrFull75')
        for id in ('xrMeasure75','xrRay75','xrSpread75','xrSection75'):
            click(id);click(id)
        if width<768:click('xrList75')
        get('xrQuery75').fill('RM01')
        row=get('xrRows75').get_by_text('RM01',exact=True).first
        row.click()
        click('xrSolo75')
        assert '1 part shown' in get('xrDatum75').text_content()
        with p.expect_download()as event:click('stl97')
        path=event.value.path()
        assert path.stat().st_size==84+50*struct.unpack('<I',path.read_bytes()[80:84])[0]
        click('xrSolo75')
        click('back116')
        assert '302' in get('xrDatum75').text_content()
        assert not p.locator('#back116').count()
        if width<768:click('xrFull75')
        click('xrTwin116')
        p.wait_for_selector('#back116',state='attached')
        if width<768:click('xrInspector75')
        click('compare116')
        assert get('panelTwin115').is_visible()
        get('keyTwin115').fill('5816')
        get('modeTwin115').select_option('30')
        get('creditTwin116').check()
        click('runTwin115')
        p.locator('#reportTwin115').filter(has_text='HOLD').wait_for()
        with p.expect_download()as event:click('saveTwin115')
        r=json.loads(event.value.path().read_text())
        assert r['revision']=='114.6' and r['noDragCredit'] and r['sample']['study']['noDragCredit']
        assert r['sample']['study']['dragAreaDeltaM2']==0
        get('creditTwin116').uncheck()
        assert get('saveTwin115').is_disabled()
        print('PASS',width,r['sample']['end'],flush=True)
        assert not errors,errors
    finally:
        print(errors,p.locator('#xrLoadNote').text_content(),get('xrToaster75').text_content(),flush=True)
        if os.environ.get('XR_SNAP'):p.screenshot(path=os.environ['XR_SNAP']+str(width)+'.png')
        p.close()
if __name__=='__main__':
    with origin(sys.argv[1])as base,sync_playwright()as a,TemporaryDirectory()as tmp:
        b=a.chromium.launch(executable_path=os.environ['CHROMIUM_PATH'],args=['--enable-unsafe-swiftshader','--no-sandbox'])
        for width in (1440,390):check(b,base,width,tmp)
        b.close()
