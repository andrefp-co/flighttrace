"""Generate real STEP solids and exercise native STEP flight through the Survey UI.

Install CadQuery, Playwright and Chromium. Run with a site folder or HTTPS origin:
CHROMIUM_PATH=/path/to/chromium python native_step.py /path/to/site
All generated STEP models and downloaded reports stay local and temporary.
"""
import hashlib
import json
import math
import os
import sys
import tempfile
import threading
from contextlib import contextmanager
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path

import cadquery as cq
from playwright.sync_api import expect, sync_playwright
from survey_browser import QuietHandler


def fixtures(folder):
    def box(p, dims, angle=0):
        return (cq.Workplane('XY').box(*dims)
                .rotate((0, 0, 0), (0, 0, 1), angle).translate(p).val())

    def export(name, bodies):
        cq.exporters.export(cq.Compound.makeCompound(bodies), str(folder / (name + '.step')))

    base = [box((400, 0, 0), (300, 1600, 18)), box((250, 0, -45), (170, 48, 46))]
    export('clean', base)
    for name, y in [('shield', 0), ('moved', 112)]:
        export(name, base + [box((454, y, -116), (12, 42, 5), 90)])
    six = base + [
        box((579, -560, 0), (52, 360, 18)), box((579, 560, 0), (52, 360, 18)),
        box((543, -410, 87), (110, 5, 150)), box((543, 410, 87), (110, 5, 150))]
    export('six', six)
    assembly = cq.Assembly()
    for i, body in enumerate(six):
        assembly.add(body, name='body' + str(i), loc=cq.Location(cq.Vector(0, 0, 37)))
    assembly.export(str(folder / 'translated.step'))
    clean = (folder / 'clean.step').read_bytes()
    stale = b'/*FT90:' + b'0' * 64 + b':1\nX\n*/\n'
    (folder / 'stale.step').write_bytes(clean.replace(b'\n', b'\n' + stale, 1))
    (folder / 'invalid.step').write_bytes(b'not a STEP file')


@contextmanager
def site(source):
    if source.startswith(('https://', 'http://')):
        yield source.rstrip('/') + '/'
        return
    handler = partial(QuietHandler, directory=str(Path(source).resolve()))
    with ThreadingHTTPServer(('127.0.0.1', 0), handler) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            yield 'http://127.0.0.1:%d/' % server.server_port
        finally:
            server.shutdown()


def exercise(browser, url, folder):
    page = browser.new_page(viewport={'width': 1440, 'height': 960}, service_workers='block')
    page.set_default_timeout(30000)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(url + 'survey.html')
    ui = page.locator('#surveyDesk')

    def q(field):
        return ui.locator('#' + field)

    def load(name, failure=''):
        path = folder / (name + '.step')
        q('file').set_input_files(path)
        expect(q('import')).to_be_enabled(timeout=60000)
        expect(q('report')).to_be_disabled()
        if failure:
            expect(q('run')).to_be_disabled()
            expect(q('status')).to_contain_text(failure)
        else:
            assign()
        return hashlib.sha256(path.read_bytes()).hexdigest()

    def assign():
        expect(q('stepStudy')).to_be_visible()
        for key, value in [('stepWings', '1'), ('stepPack', '2'), ('stepDensity', '200')]:
            expect(q(key)).to_have_value('')
            q(key).fill(value)
        expect(q('stepMass')).to_have_value('')

    def run(sha, stop='Time limit'):
        q('run').click()
        expect(q('run')).to_be_enabled(timeout=90000)
        assert q('report').is_enabled(), q('status').inner_text()
        with page.expect_download() as res:
            q('report').click()
        data = json.loads(res.value.path().read_text())
        trace, v, stats = data['trace'], data['variant'], data['stats']
        assert v['baseSHA256'] == sha == data['configuration']['native']['sha']
        assert stats['flight']['developerStatus'] == data['flightRelease'] == 'HOLD'
        assert stats['flight']['end'] == stop, stats['flight']['end']
        assert stats['electrical']['railNormal'] is stats['electrical']['railStress'] is None
        assert stats['electrical']['stressAtSameState'] is None
        assert len(trace) == 1501 if stop == 'Time limit' else 1 < len(trace) < 1501
        assert v['pack']['amps'] == 45
        assert 0 < max(row[8] for row in trace) <= 45 + 1e-8
        assert trace[-1][9] > 0 and trace[-1][1] > 0
        assert all(math.isfinite(x) for row in trace for x in row)
        print(v['scope'], round(v['massKg'], 6), 'kg,', stats['geometryBlocked'],
              'blocked rays,', round(trace[-1][0], 2), 's,', stop)
        return data

    def reject(key, value, message):
        old = q(key).input_value()
        q(key).fill(value)
        q('run').click()
        expect(q('status')).to_contain_text(message, timeout=15000)
        expect(q('report')).to_be_disabled()
        q(key).fill(old)

    sha = load('clean')
    reject('stepWings', '1,1', 'Duplicate solid')
    reject('stepWings', '3', 'numbered STEP solids')
    reject('stepPack', '1', 'distinct solids')
    reject('stepMass', '2=10', 'override the pack')
    clean = run(sha)
    v = clean['variant']
    assert math.isclose(v['areaM2'], .48)
    assert math.isclose(v['massKg'], 2.21)
    assert math.isclose(v['cgMm'][0], (400 * 1728 + 250 * 482) / 2210)
    assert not clean['stats']['geometryBlocked']
    ui.locator('#mount114 summary').click()
    q('addition').select_option('box')
    for key, value in [('atX', '454'), ('atY', '0'), ('atZ', '-116'),
                       ('sizeX', '42'), ('sizeY', '12'), ('sizeZ', '5')]:
        q(key).fill(value)
    attached = run(sha)
    assert math.isclose(attached['variant']['massKg'], 2.26)
    assert attached['stats']['blockedBy']['ADD1'] > 0

    sha = load('shield')
    expect(q('addition')).to_have_value('none')
    shield = run(sha)
    blocked = shield['stats']['geometryBlocked']
    assert blocked > 0 and shield['stats']['blockedBy'] == {'S3': blocked}
    assert blocked == attached['stats']['geometryBlocked']
    w = shield['variant']
    assert w['id'] != v['id'] and math.isclose(w['massKg'], 2.210504)
    assert w['inertia'] != v['inertia']
    assert all(math.isclose(x, y, abs_tol=1e-7) for x, y in
               zip(w['massTable'][2]['centerMm'], (454, 0, -116)))
    q('stepMass').fill('3=50')
    expect(q('report')).to_be_disabled()
    heavier = run(sha)
    assert math.isclose(heavier['variant']['massKg'], 2.26)
    assert heavier['variant']['id'] != w['id']
    assert heavier['trace'][-1][9] > shield['trace'][-1][9]
    moved = run(load('moved'))
    assert not moved['stats']['geometryBlocked']
    assert moved['variant']['id'] != w['id']
    assert moved['variant']['cgMm'][1] > w['cgMm'][1]
    assert math.isclose(moved['variant']['massKg'], w['massKg'])

    def six_dof():
        q('stepMode').select_option('six')
        for i, key in enumerate(('stepLeft', 'stepRight', 'stepFinL', 'stepFinR'), 3):
            q(key).fill(str(i))
        q('flight').select_option('calm')

    def external_pack():
        q('stepPack').fill('0')
        q('stepMass').fill('2=1')
        q('stepPackAtX').fill('0')

    sha = load('six')
    six_dof()
    # Deliberately aft CG. Preserve the dynamics stop rather than completing
    # the 15 seconds with an out-of-envelope trajectory.
    run(sha, 'Airflow outside model')
    external_pack()
    six = run(sha)
    assert '6-DOF' in six['variant']['scope']
    assert six['variant']['controlSolids'] == [[3], [4], [5], [6]]
    assert six['variant']['massTable'][-1]['id'] == 'pack'
    assert any(row[12] or row[13] for row in six['trace'])
    sha = load('translated')
    six_dof()
    external_pack()
    ui.locator('#stepStudy details summary').click()
    for field in ('stepMotorZ', 'stepPackAtZ', 'stepLidarZ', 'stepRadarZ'):
        q(field).fill(str(float(q(field).input_value()) + 37))
    shifted = run(sha)
    assert math.isclose(shifted['variant']['wingZMm'], 37)
    assert math.isclose(shifted['variant']['cgMm'][2], six['variant']['cgMm'][2] + 37)
    for a, b in zip(six['trace'][-1], shifted['trace'][-1]):
        assert math.isclose(a, b, abs_tol=1e-6), (a, b)
    sha = load('stale', 'STEP or register changed')
    q('native').click()
    expect(q('import')).to_be_enabled(timeout=60000)
    assign()
    assert run(sha)['variant']['massKg'] == v['massKg']
    load('invalid', 'Expected a STEP')
    assert not errors, errors
    print('SV-01 native STEP checks passed')


if __name__ == '__main__':
    with tempfile.TemporaryDirectory() as directory, site(sys.argv[1]) as url, sync_playwright() as pw:
        fixtures(Path(directory))
        browser = pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'),
                                     args=['--enable-unsafe-swiftshader'])
        try:
            exercise(browser, url, Path(directory))
        finally:
            browser.close()
