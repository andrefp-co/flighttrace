"""Measure until first XR drawing and verified Review. Requires a local 90 build."""
import argparse
import importlib.util
import json
from pathlib import Path
from statistics import median
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('display', root / 'tools/check-display91.py')
display = importlib.util.module_from_spec(spec)
spec.loader.exec_module(display)


def sample(pw, executable, folder, width):
    with display.local(folder) as origin:
        browser = pw.chromium.launch(executable_path=executable, args=[
            '--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader',
            '--renderer-process-limit=2', '--num-raster-threads=1', '--disable-gpu-rasterization'])
        try:
            page = browser.new_page(viewport={'width': width, 'height': 844},
                                    is_mobile=width < 500, has_touch=width < 500,
                                    service_workers='block')
            errors = []
            page.on('pageerror', lambda e: errors.append(str(e)))
            page.set_default_timeout(65000)
            page.goto(origin + '/#xr14', wait_until='commit')
            page.wait_for_function('''() => {
              const canvas = document.querySelector('#xrCanvas')
              return canvas && canvas.offsetHeight && canvas.width > 0 &&
                globalThis.XR75?.evidence()?.model?.parts?.length === 96
            }''')
            painted = '() => new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(performance.now()))))'
            design = page.evaluate(painted)
            page.click('#xrReview75')
            page.wait_for_selector('#xrGeometry88[data-status=pass]')
            review = page.evaluate(painted)
            scanned = int(page.locator('#xrGeometry88').get_attribute('data-rescanned'))
            assert scanned == 520842 and not errors, errors
            page.click('#xrCheck87')
            page.wait_for_selector('#xrAudit87[data-status=match]')
            assert '11,320' in page.locator('#xrAudit87').inner_text()
            return dict(canvasMs=design, verifiedReviewMs=review, triangles=scanned, values=11320)
        finally:
            browser.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('v90', type=Path)
    parser.add_argument('--chromium')
    parser.add_argument('--width', type=int, default=1440)
    parser.add_argument('--pairs', type=int, default=6)
    args = parser.parse_args()
    assert 1 <= args.pairs <= 30
    paths = {'90': args.v90.resolve(), '92': root}
    rows = []
    with sync_playwright() as pw:
        for i in range(args.pairs):
            for name in (['90', '92'] if i % 2 == 0 else ['92', '90']):
                row = sample(pw, args.chromium, paths[name], args.width)
                rows.append(dict(version=name, pair=i + 1, **row))
    results = {v: {k: median(row[k] for row in rows if row['version'] == v)
                   for k in ['canvasMs', 'verifiedReviewMs']} for v in paths}
    print(json.dumps(dict(width=args.width, medians=results, rows=rows,
                          scope='Fresh Chromium per visit to loopback Studio. Navigation to visible canvas with 96 parts, then Review click to verified section, both cumulative with two animation frames. Subsequent exact rerun excluded. OS file caches may be warm.'), indent=2))
