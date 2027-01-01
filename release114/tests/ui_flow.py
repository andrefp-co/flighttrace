"""Browser test for CAD → OpenFOAM → SST case export. No external solver or measured data."""
from pathlib import Path
from zipfile import ZipFile
import argparse,threading
from playwright.sync_api import sync_playwright
from ui114 import Site,ThreadingHTTPServer,check

def run(site,pw,args):
    b=pw.chromium.launch(executable_path=args.browser,args=['--enable-unsafe-swiftshader'])
    c=b.new_context(viewport={'width':1440,'height':900})
    t=c.new_page()
    errors=[]
    t.on('pageerror',lambda e:errors.append(str(e)))
    t.goto('http://127.0.0.1:'+str(site.server_port)+'/studio?projects=1')
    t.locator('#pCreate [data-kind=mechanical]').click()
    t.locator('#pName').fill('SST example')
    t.locator('#pStart').click()
    t.locator('#projectFile77').wait_for()
    t.get_by_text('Block',exact=True).first.click()
    t.locator('#nodes').get_by_text('Block',exact=True).first.wait_for()
    densities=t.evaluate('()=>[Components.densities.ASA,Components.densities["LW-ASA"]]')
    check('Printable material density in CAD',densities,densities==[1070,430])
    t.locator('[data-studio=menu]:visible').first.click()
    t.locator('#stCmd-flow').click()
    t.locator('#flowSST114').wait_for()
    for width in (1440,768,390,320):
        t.set_viewport_size({'width':width,'height':844})
        t.wait_for_timeout(150)
        w=t.locator('#flowStudy .fsTitle').evaluate('e=>[e.clientWidth,e.scrollWidth,...[...e.children].map(x=>x.getBoundingClientRect().right)]')
        check('Flow toolbar at '+str(width),w,w[1]<=w[0]+1 and max(w[2:])<=width+1)
        t.locator('#flowSST114').click()
        t.locator('#review114').wait_for()
        box=t.locator('#review114').evaluate('e=>[e.clientWidth,e.scrollWidth,e.querySelector("output").clientWidth]')
        check('SST results panel at '+str(width),box,box[1]<=box[0]+1 and box[2]>.78*box[0])
        if width==1440:
            with t.expect_download() as dl:
                t.get_by_text('Export SST case',exact=True).click()
            download=dl.value
            with ZipFile(download.path()) as z:
                expected={'0/k','0/omega','0/nut','0/U','0/p','system/forces','system/blockMeshDict','system/snappyHexMeshDict','system/controlDict','system/fvSolution','system/fvSchemes','constant/transportProperties','constant/turbulenceProperties','constant/triSurface/part.stl','README.txt'}
                ok=expected.issubset(z.namelist()) and z.testzip() is None and b'kOmegaSST' in z.read('constant/turbulenceProperties') and z.read('constant/triSurface/part.stl').count(b'facet normal')==12
                check('SST case ZIP',[download.suggested_filename,len(z.namelist()),t.locator('#review114 output').inner_text()],ok)
            for name,drag in [('Baseline',1.0),('Modified',.8)]:
                # Synthetic force table used only for verifying the UI parser.
                rows=f'1 {drag+.01} 0 0 .6 0 0 {drag-.59} 0 0\n2 {drag} 0 0 .6 0 0 {drag-.6} 0 0\n'
                t.locator('#review114 input[aria-label="'+name+' force.dat"]').set_input_files({'name':'force.dat','mimeType':'text/plain','buffer':rows.encode()})
                t.locator('#review114 output').filter(has_text=name+' ·').wait_for(timeout=3000)
            result=t.locator('#review114 output').inner_text()
            check('Synthetic force pair',result,'-0.0010078' in result and '0.80000 N' in result)
        t.locator('#review114 header button').click()
    check('Flow page exceptions',errors,not errors)
    b.close()

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('root',type=Path)
    parser.add_argument('--browser')
    args=parser.parse_args()
    with ThreadingHTTPServer(('127.0.0.1',0),Site) as site,sync_playwright() as pw:
        site.base=args.root.resolve()
        site.delay=False
        threading.Thread(target=site.serve_forever,daemon=True).start()
        try: run(site,pw,args)
        finally: site.shutdown()
