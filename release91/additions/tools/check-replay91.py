"""Check XR rewind in the isolated local pilot, with the actual XR source, solver and renderer."""
import argparse
from pathlib import Path
import runpy
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
qa = runpy.run_path(str(root / 'tools/check-display89.py'))


def check(browser, origin, width):
    context = browser.new_context(
        viewport={'width': width, 'height': 844}, has_touch=width < 500,
        is_mobile=width < 500, device_scale_factor=1, service_workers='block')
    context.route('**/*', lambda r: r.continue_()
                  if r.request.url.startswith((origin + '/', 'data:', 'blob:')) else r.abort())
    page = context.new_page()
    page.set_default_timeout(90000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    try:
        qa['load_core'](context, page, origin, root)
        page.add_script_tag(url=origin + '/replay91.js')
        page.add_style_tag(url=origin + '/replay91.css')
        page.click('#xrFly')
        if not page.locator('#xpBaseline').is_visible():
            page.click('#xpPanel')
        page.click('#xpBaseline')
        page.wait_for_function("""()=>+document.querySelector('#xpSeek').max === 1200
                                    && !document.querySelector('#xpStep').disabled""")
        evidence = page.evaluate('JSON.stringify(flight.evidence())')
        page.evaluate("""()=>{
            const seek = document.getElementById('xpSeek')
            seek.value = '829'
            seek.dispatchEvent(new Event('input', {bubbles:true}))
        }""")
        page.click('#xpFork91')
        assert page.get_attribute('#xpSeek', 'max') == '829'
        assert '29 rechecked' in page.inner_text('#xpHint91')
        page.evaluate("""()=>{
            const lever = document.getElementById('xpLever')
            lever.value = '14'
            lever.dispatchEvent(new Event('input', {bubbles:true}))
        }""")
        page.click('#xpStep')
        assert page.get_attribute('#xpSeek', 'max') == '839'
        assert page.evaluate('flight.evidence().samples') == 840
        page.click('#xpUndo91')
        assert page.evaluate('JSON.stringify(flight.evidence())') == evidence
        assert not errors, errors
        print(f'{width}×844: branched at 829, stepped to 839 and restored all 1,201 samples.')
    finally:
        context.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--chromium', help='Path to an existing Chromium executable')
    args = parser.parse_args()
    with sync_playwright() as pw, qa['local'](root) as origin:
        browser = pw.chromium.launch(
            executable_path=args.chromium, headless=True,
            args=['--enable-unsafe-swiftshader', '--disable-dev-shm-usage',
                  '--renderer-process-limit=2', '--num-raster-threads=1',
                  '--disable-gpu-rasterization'])
        try:
            for width in (1440, 390):
                check(browser, origin, width)
        finally:
            browser.close()
