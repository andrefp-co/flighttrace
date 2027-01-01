"""Browser test for CAD → OpenFOAM → SST case export. Includes native v1912 results from two example blocks."""
from pathlib import Path
from zipfile import ZipFile
import argparse,threading,json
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
                expected={'0/k','0/omega','0/nut','0/U','0/p','system/forces','system/blockMeshDict','system/snappyHexMeshDict','system/controlDict','system/fvSolution','system/fvSchemes','constant/transportProperties','constant/turbulenceProperties','constant/triSurface/part.stl','README.txt','collect.py','FlightTrace.json'}
                ok=expected.issubset(z.namelist()) and z.testzip() is None and b'kOmegaSST' in z.read('constant/turbulenceProperties') and z.read('constant/triSurface/part.stl').count(b'facet normal')==12
                fv=z.read('system/fvSolution')
                assert b'endTime 1000;' in z.read('system/controlDict')
                assert b'fields { p 0.2; }' in fv and b'equations { U 0.5; "(k|omega)" 0.5; }' in fv
                assert b'residualControl { p 1e-5; U 1e-6; "(k|omega)" 1e-5; }' in fv
                assert b'numerics=numerics' in z.read('collect.py')
                check('SST case ZIP',[download.suggested_filename,len(z.namelist()),t.locator('#review114 output').inner_text()],ok)
            for name,drag in [('Baseline',1.0),('Modified',.8)]:
                # Synthetic force table used only for verifying the UI parser.
                rows=f'1 {drag+.01} 0 0 .6 0 0 {drag-.59} 0 0\n2 {drag} 0 0 .6 0 0 {drag-.6} 0 0\n'
                t.locator('#review114 input[aria-label="'+name+' force.dat"]').set_input_files({'name':'force.dat','mimeType':'text/plain','buffer':rows.encode()})
                t.locator('#review114 output').filter(has_text=name+' ·').wait_for(timeout=3000)
            result=t.locator('#review114 output').inner_text()
            check('Synthetic force pair',result,'-0.0010078' in result and '0.80000 N' in result)
            # Recheck actual before/after results with two distinct geometry IDs.
            for name,fixture in [('Baseline','cad6'),('Modified','modified')]:
                file=Path(__file__).with_name('sst_'+fixture+'.dat')
                t.locator('#review114 input[aria-label="'+name+' force.dat"]').set_input_files(file)
                t.locator('#review114 output').filter(has_text='3.35139 N' if fixture=='cad6' else '2.75393 N').wait_for(timeout=4000)
            with t.expect_download() as saved:
                t.get_by_text('Save force review',exact=True).click()
            record=json.loads(saved.value.path().read_text())
            delta=(2.7539331842-3.3513898502)/(.5*1.225*18**2)
            check('Real force import, sampled trend and revision',record['deltaCdA_m2'],abs(record['deltaCdA_m2']-delta)<1e-11 and record['forceRecords']['before']['meta']['cells']==59872)
            t.get_by_text('Use ΔCdA for XR',exact=True).click()
            assert t.evaluate('JSON.parse(sessionStorage.xrDragRecord114).forceRecords.after.meta.convergedAt')==130
            # New force files include a fingerprint of the solver and discretization.
            # Keep the older, converged pair above as a compatibility check.
            def load_native(name,fixture):
                path=Path(__file__).parent/'sst_pairs'/(fixture+'.dat')
                t.locator('#review114 input[aria-label="'+name+' force.dat"]').set_input_files(path)
                force=float(path.read_text().splitlines()[-1].replace('(',' ').split()[1])
                t.locator('#review114 output').filter(has_text=f'{name} · {force:.5f} N').wait_for(timeout=4000)
                return force
            load_native('Baseline','cad6')
            t.get_by_text('Use ΔCdA for XR',exact=True).click()
            assert 'Hold. Match' in t.locator('#review114 output').inner_text()
            assert t.evaluate('JSON.parse(sessionStorage.xrDragRecord114).forceRecords.before.meta.convergedAt')==137
            check('Rejected mixed solver settings',True)
            for n,baseline,edited in [(6, 'cad6', 'modified')]:
                if n!=6:
                    load_native('Baseline',baseline)
                    t.get_by_text('Use ΔCdA for XR',exact=True).click()
                    assert 'Hold. Match' in t.locator('#review114 output').inner_text()
                    check('Rejected mixed mesh resolutions',True)
                before=load_native('Baseline',baseline)
                after=load_native('Modified',edited)
                t.get_by_text('Use ΔCdA for XR',exact=True).click()
                pair=t.evaluate('JSON.parse(sessionStorage.xrDragRecord114)')
                assert pair['forceRecords']['before']['meta']['n']==pair['forceRecords']['after']['meta']['n']==n
                change=(after-before)/(.5*1.225*18**2)
                check('Matched CAD height change at n='+str(n),pair['deltaCdA_m2'],abs(pair['deltaCdA_m2']-change)<1e-11)
            load_native('Baseline','cad8')
            t.get_by_text('Use ΔCdA for XR',exact=True).click()
            assert 'Hold. Match' in t.locator('#review114 output').inner_text()
            assert t.evaluate('JSON.parse(sessionStorage.xrDragRecord114)')==pair
            check('Rejected mixed base resolutions',True)
            # A smooth last-force trend must not override a missed SIMPLE stop.
            held=Path(__file__).with_name('sst_held.dat')
            t.locator('#review114 input[aria-label="Baseline force.dat"]').set_input_files(held)
            t.locator('#review114 output').filter(has_text='249448 cells · HOLD').wait_for(timeout=4000)
            t.get_by_text('Use ΔCdA for XR',exact=True).click()
            assert 'Hold. Require' in t.locator('#review114 output').inner_text()
            assert t.evaluate('JSON.parse(sessionStorage.xrDragRecord114)')==pair
            check('Rejected a real 500-step nonconverged force transfer',True)
            t.locator('#review114 [name=speed]').fill('19')
            t.locator('#review114 [type=submit]').click()
            assert 'matching speed' in t.locator('#review114 output').inner_text()
            t.locator('#review114 [name=speed]').fill('18')
            t.locator('#review114 input[aria-label="Modified force.dat"]').set_input_files({'name':'review.force.dat','mimeType':'text/plain','buffer':file.read_bytes()+b' '})
            t.locator('#review114 output').filter(has_text='Tagged file changed').wait_for(timeout=4000)
            check('Rejected mismatched speed and edited force file',True)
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
