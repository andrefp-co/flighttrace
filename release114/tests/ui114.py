"""Run the guest UI checks against a local copy of the deployed public assets.
python ui114.py /path/to/release --browser /path/to/chromium
Requires Playwright for Python. Use --offline to include the service worker test.
"""
import argparse,json,tempfile,time,os,threading,contextlib,sys
from pathlib import Path
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from urllib.parse import urlsplit, unquote
from mimetypes import guess_type
from playwright.sync_api import sync_playwright

class Site(BaseHTTPRequestHandler):
    def log_message(self,*args):
        pass
    def do_HEAD(self):
        self.do_GET()
    def do_GET(self):
        path=unquote(urlsplit(self.path).path)
        if path=='/__delayed.js':
            self.server.hit.set()
            self.server.finish.wait(20)
            body=b'/* simulated deferred analytics */'
            media='text/javascript'
        elif path=='/api/session':
            body=b'{"user":null,"authenticated":false}'
            media='application/json'
        else:
            mapped={'/':'index.html','/index.html':'studio.html'}.get(path,path.lstrip('/'))
            p=(self.server.base/mapped).resolve()
            if not p.is_relative_to(self.server.base):return self.send_error(404)
            if not p.suffix and p.with_suffix('.html').is_file():p=p.with_suffix('.html')
            if not p.is_file():return self.send_error(404)
            media=guess_type(p.name)[0] or 'application/octet-stream'
            body=p.read_bytes()
            if self.server.delay and media=='text/html':
                body=body.replace(b'</body>',b'<script defer src="/__delayed.js"></script></body>')
        self.send_response(200)
        self.send_header('Cache-Control','no-store')
        self.send_header('Content-Type',media+('; charset=utf-8' if media.startswith('text/') else ''))
        self.send_header('Content-Length',str(len(body)))
        self.end_headers()
        if self.command=='GET':
            with contextlib.suppress(ConnectionResetError,BrokenPipeError):self.wfile.write(body)

def check(name,value,success=True):
    print(name,json.dumps(value,ensure_ascii=False),flush=True)
    if not success:raise AssertionError(name)

def run(browser,site):
    url='http://127.0.0.1:'+str(site.server_port)
    def page(width=1440):
        c=browser.new_context(viewport={'width':width,'height':844},has_touch=width<800,is_mobile=width<800)
        p=c.new_page()
        p.set_default_timeout(14000)
        p.on('pageerror',lambda e:errors.append(str(e)))
        return p
    def capture(p,name):
        if args.artifacts:
            Path(args.artifacts).mkdir(exist_ok=True,parents=True)
            p.screenshot(path=str(Path(args.artifacts)/(name+'.png')))
    def create(p):
        p.goto(url+'/studio?projects=1',wait_until='domcontentloaded')
        p.locator('#pCreate [data-kind=aircraft]').click()
        p.locator('#pName').fill('Workshop trainer · battery variant B')
        p.locator('#pStart').click()
        p.locator('.cad79Mass button').first.wait_for()
        p.locator('#projectFile77').wait_for()
    errors=[]
    if not args.offline_only:
        p=page()
        p.goto(url+'/',wait_until='domcontentloaded')
        p.locator('#chooseWorkspace').wait_for()
        text=p.locator('body').inner_text()
        check('UI-07 Home build and aircraft labels',p.title(),'FlightTrace 114' in text and '302 bodies' in text and '96 parts' in text)
        p.keyboard.press('/')
        for term in ['DBF','Endurance','Battery','Mason AIAA','Lift and cruise energy']:
            p.locator('dialog[open] input:visible').first.fill(term)
            p.wait_for_timeout(100)
            found=p.locator('dialog[open] a[href$="/mason"]').count()
            check('DBF-11 Find tool '+term,found,found>0)
        p.keyboard.press('Escape')
        p.goto(url+'/studio?projects=1')
        check('XR-04 worked example',p.locator('#pArtXR').locator('..').inner_text(),'302 bodies' in p.locator('body').inner_text())
        create(p)
        href=p.url
        capture(p,'desktop')
        check('UI-10 CAD landmark',p.get_by_role('main').count(),p.get_by_role('main').count()==1 and p.get_by_role('heading',level=1).count()==1)
        names=p.locator('.cad79Mass button').all_inner_texts()
        check('UI-09 mass labels',names,len(names)==6 and all('kg' in n for n in names) and p.locator('.cad79Mass').get_by_role('button',name='Fuselage 630 kg').count()==1)
        check('UI-09 Search commands',p.locator('[data-studio=find]:visible').first.inner_text(),p.get_by_role('button',name='Search commands').count()>=1)
        p.locator('[data-studio=menu]:visible').first.click()
        p.locator('#stResults > strong').first.wait_for()
        css=p.locator('#stResults > strong').first.evaluate('e=>[getComputedStyle(e).color,getComputedStyle(e).backgroundColor]')
        capture(p,'menu')
        check('UI-08 category contrast',css,css==['rgb(246, 245, 239)','rgb(41, 41, 44)'])
        p.keyboard.press('Escape')
        p.locator('#projectFile77').click()
        p.locator('#dSave77:enabled').wait_for()
        check('UI-02 guest instructions',p.locator('#proof77').inner_text()[-480:],'Projects → Open file' in p.locator('#proof77').inner_text())
        with p.expect_download() as down:p.locator('#dSave77').click()
        file=down.value
        data=json.loads(file.path().read_text())
        producer=next(x['result']['producer'] for x in data['evidence'] if x['id']=='studio.scope')
        check('UI-01 saved revision',[file.suggested_filename,data['schema'],producer],file.suggested_filename.startswith('SWORT-114-') and data['schema']=='flighttrace.project/1' and producer=='SWORT Engineering 114')
        p.locator('#dClose77').click()
        create(p)
        p.goto(url+'/studio?projects=1')
        p.locator('#pRecents time').first.wait_for()
        ids=p.locator('#pRecents time').all_inner_texts()
        check('UI-06 same name projects',ids,len(ids)>=2 and ids[0]!=ids[1])
        q=page(390)
        q.goto(href)
        q.locator('#pNotice').wait_for()
        check('UI-02 unavailable link',q.locator('#pNotice').inner_text(),'.ft.json' in q.locator('#pNotice').inner_text())
        q.goto(url+'/studio?projects=1')
        capture(q,'mobile-projects')
        box=q.locator('#mason114').bounding_box()
        check('DBF-11 mobile entry',box,box and box['height']>=44 and box['y']+box['height']<844)
        file_input={'name':file.suggested_filename,'mimeType':'application/json','buffer':file.path().read_bytes()}
        q.locator('#backupFile86').set_input_files(file_input)
        q.get_by_text('Integrity verified',exact=False).wait_for()
        with q.expect_file_chooser() as ch:q.locator('#ftOpen76').click()
        ch.value.set_files(file_input)
        q.locator('.cad79Mass button').first.wait_for(state='attached')
        q.locator('#projectFile77').wait_for()
        check('UI-01 re-open revision',q.title(),'Workshop' in q.title())
        for width in [320,360,390,425,768]:
            q.set_viewport_size({'width':width,'height':844})
            q.wait_for_timeout(160)
            size=q.locator('#projectFile77').bounding_box()
            q.locator('#studioName').focus()
            q.locator('#projectTitle114').wait_for()
            full=q.locator('#projectTitle114').inner_text()
            capture(q,'mobile-'+str(width))
            check('UI-11 title '+str(width),full,'variant B' in full)
            q.locator('#studioName').blur()
            q.locator('#projectFile77').click()
            q.locator('#dSave77:enabled').wait_for()
            check('UI-05 file '+str(width),size,size and size['width']>=32 and size['x']+size['width']<=width)
            q.locator('#dClose77').click()
        p.context.close()
        q.context.close()
        site.delay=True
        for route,selector in [('/','#chooseWorkspace'),('/studio?projects=1','#pCreate [data-kind=aircraft]')]:
            site.finish.clear()
            site.hit.clear()
            delayed=page()
            delayed.goto(url+route,wait_until='commit')
            delayed.locator(selector).click(no_wait_after=True,timeout=7000)
            delayed.locator('#pName' if 'studio' in route else '#createName79').wait_for(timeout=3000)
            state=delayed.evaluate('document.readyState')
            check('UI-12 delayed analytics '+route,state,site.hit.is_set() and state!='complete')
            site.finish.set()
            delayed.wait_for_load_state()
            delayed.context.close()
        site.delay=False
    if args.offline or args.offline_only:
        offline(page,url,capture)
    check('page exceptions',errors,not errors)

def offline(page,url,capture):
    p=page()
    p.goto(url+'/')
    p.evaluate('navigator.serviceWorker.ready.then(()=>true)')
    result=p.evaluate("""async()=>{const r=await navigator.serviceWorker.ready;return await new Promise((ok,err)=>{let ch=new MessageChannel();ch.port1.onmessage=e=>ok(e.data);r.active.postMessage({type:'save-shell'},[ch.port2]);setTimeout(()=>err('Timed out'),120000)})}""")
    check('offline save',result,result=='ready')
    p.context.set_offline(True)
    for path,selector in [('/studio?projects=1&open=flight','#mason114'),('/mason','body'),('/FlightTrace-Mason-DBF.html','body'),('/studio?projects=1&legacy=14#xr','#xr75'),('/studio?projects=1&xr=23','#xr75')]:
        p.goto(url+path,wait_until='commit')
        p.locator(selector).wait_for(timeout=30000)
        p.wait_for_timeout(700)
        text=p.locator('body').inner_text()
        check('UI-03 offline '+path,[p.title(),len(text)],'Connection interrupted' not in text and 'could not load' not in text and len(text)>120)
    required=['/xr/r23/cad116.json','/xr/r23/cad116.bin.gz','/xr/r23/c113/materials115.csv','/xr/r23/c113/evidence115.csv','/xr/r23/c113/paired114.csv','/xr/r23/twin115.js?v=1146','/FlightTrace-Reference-77.zip','/survey.css?v=1144','/survey-ui-928.js?v=1145','/survey-engine-925.js?v=1144','/xr/r23/studio-link.js?v=114','/xr/r23/studio98.css?v=114','/survey-xr113.json?v=114','/xr/r23/cad113.bin.gz','/xr/r23/cad113.json?v=1145']
    status=p.evaluate("urls=>Promise.all(urls.map(async u=>(await fetch(u)).ok))",required)
    check('UI-04 offline resources',dict(zip(required,status)),all(status))
    p.context.close()

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('root',type=Path)
    parser.add_argument('--browser')
    parser.add_argument('--artifacts')
    parser.add_argument('--offline',action='store_true')
    parser.add_argument('--offline-only',action='store_true')
    args=parser.parse_args()
    with ThreadingHTTPServer(('127.0.0.1',0),Site) as site,sync_playwright() as pw:
        site.base=args.root.resolve()
        site.delay=False
        site.hit=threading.Event()
        site.finish=threading.Event()
        threading.Thread(target=site.serve_forever,daemon=True).start()
        browser=pw.chromium.launch(executable_path=args.browser,headless=True,args=['--enable-unsafe-swiftshader'])
        try:run(browser,site)
        finally:
            site.finish.set()
            browser.close()
            site.shutdown()
