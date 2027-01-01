"""Local browser regression for public offline-save progress, failure and retry."""
from pathlib import Path
from collections import Counter
import argparse,threading
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright
from ui114 import Site, ThreadingHTTPServer, check
class Interrupted(Site):
    def do_GET(self):
        path=urlsplit(self.path).path
        self.server.count[path]+=1
        if path=='/mason.css' and self.server.fail:
            return self.send_error(503,'simulated outage')
        return super().do_GET()
def run(site,pw,args):
    b=pw.chromium.launch(executable_path=args.browser,headless=True)
    url=f'http://127.0.0.1:{site.server_port}/#app'
    errors=[]
    p=b.new_page()
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.goto(url.split('#')[0]+'404.html')
    p.evaluate("""async()=>{const cache=await caches.open('swort-public:%2F:installed:flighttrace-86.114');await cache.add('/mason')}""")
    p.goto(url)
    def status(text):
        p.locator('#offlineStatus').filter(has_text=text).wait_for(timeout=60000)
        return p.locator('#offlineStatus').inner_text()
    def save():
        p.locator('#keepOffline').click()
    check('Before save',status('Save the local tools'))
    save()
    failure=status('HTTP 503')
    check('Safe asset detail',failure,'mason.css' in failure and '?v=' not in failure and 'localhost' not in failure)
    check('Three attempts',site.count['/mason.css'],site.count['/mason.css']==3)
    check('No incomplete success',p.locator('#keepOffline').inner_text(),p.locator('#keepOffline').is_enabled())
    site.fail=False
    save()
    result=status('Ready offline')
    check('Completed on retry',result,site.count['/mason.css']==4)
    check('Previous files reused',site.count['/learn'],site.count['/learn']==1)
    p.context.set_offline(True)
    p.goto(url.split('#')[0]+'mason')
    check('Offline workshop',p.title(),'Mason' in p.title())
    p.context.close()
    q=b.new_page()
    q.add_init_script("""navigator.serviceWorker.register=async()=>{throw new DOMException("private diagnostic hidden by client","SecurityError")}""")
    q.goto(url)
    field=q.locator('#offlineStatus')
    field.filter(has_text='Offline access is blocked').wait_for(timeout=10000)
    check('Registration refusal',field.inner_text(),'private' not in field.inner_text())
    check('No uncaught exceptions',errors,not errors)
    b.close()
if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('root',type=Path)
    parser.add_argument('--browser')
    args=parser.parse_args()
    with ThreadingHTTPServer(('127.0.0.1',0),Interrupted) as site,sync_playwright() as pw:
        site.base=args.root.resolve()
        site.delay=False
        site.fail=True
        site.count=Counter()
        threading.Thread(target=site.serve_forever,daemon=True).start()
        try:run(site,pw,args)
        finally:site.shutdown()
