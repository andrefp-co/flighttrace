#!/usr/bin/env python3
"""FlightTrace 87. Compare a fresh XR section proof against two complete reruns.
Run from the Studio root with python3 tools/proof87.py verify, rerun, full or benchmark.
For an edited R14 recipe, supply --design filename.json. No arbitrary code input.
"""
import argparse
import hashlib
import json
import math
import os
from pathlib import Path
import statistics
import subprocess
import sys
import time

for key in ('OPENBLAS_NUM_THREADS', 'MKL_NUM_THREADS', 'OMP_NUM_THREADS'):
    os.environ[key] = '1'
ROOT = Path(__file__).resolve().parents[1]
COMPILER = ROOT / 'compiler'
sys.path.insert(0, str(COMPILER))
import continuum as C
import adaptive as A
from sharp import stock

# Local, versioned expectations. No reference values are taken from an edit recipe.
STOCK = ROOT / 'docs/866/XR-AHE-1-86.6.json'
DESIGN = '16e71b2ba9ef3ce7ecc41cc54e65df6b9817c534fbbf5de8f570f43e171762e5'
SECTION = '178ce7218a43b565dd1831956854130671bd76f02d4ac6251c9003b5e2f36289'
POLYGON = '98742e53f3669f01737e2237cf4c1f4e4504f688428431f8380b6ed9a3a45c69'
QUADRATIC = 'f8c96869253183e204fc41ad57cd2ec0189c604652f0bf44ce30497d4d8a898b'
LINEAR = '2f56316d7069020ce6c016e4c56e24b36de257728c3b32613d09d290899ea944'
TARGET = [-0.03745037840372735, -0.03733082741814904]
MODES = ('verify', 'rerun', 'full')


def digest(obj):
    return hashlib.sha256(C.compact(obj).encode()).hexdigest()


def project(path):
    """Run the native loader and independent full cut, without using a prior index."""
    from concurrent.futures import ThreadPoolExecutor
    design = C.read(path or STOCK, 524288)
    key = digest(design)
    C.need(path or key == DESIGN, 'Default 86.6 recipe changed.')
    # These are independent until projection. Apply the same overlap in every mode.
    with ThreadPoolExecutor(max_workers=1) as pool:
        job = pool.submit(subprocess.run, ['node', str(COMPILER / 'slice87.cjs')],
                          input=C.compact(design), text=True, timeout=90, capture_output=True)
        from amr import study as F
        p = job.result()
    C.need(p.returncode == 0, p.stderr[:240] or 'Section extraction failed.')
    r = C.decode(p.stdout)
    C.need(path or r['checkedRepairs'] == 9, 'Missing audited repairs.')
    data = r['section']
    C.need(digest(data) == SECTION, 'XR section changed. Rebuild local evidence.')
    polygon = F.envelope(data)
    C.need(hashlib.sha256(polygon.astype('<f8').tobytes()).hexdigest() == POLYGON,
           'Section projection differs from the installed polygon.')
    return polygon, dict(design_sha256=key, parts=data['parts'], checked_repairs=r['checkedRepairs'],
                         station_mm=data['sectionYmm'], intersects=data['ids'],
                         segments=len(data['segments']), polygon_vertices=81,
                         section_sha256=SECTION, polygon_sha256=POLYGON)


def regenerate(case, polygon, full):
    """Regenerate fields from FlightTrace's current polygon. No stored field or mark inputs."""
    from amr import study as F, enclose
    import numpy as np
    mesh = F.make(polygon)
    C.need(A.fingerprint(mesh) == stock.MESH, 'Different starting triangulation.')
    marks, parents = [], []
    plan = A.plan(case)
    if full:
        for _ in range(13):
            _, indicator, v = F.solve(mesh, 'goal')
            bound = enclose.certify(mesh, v)
            lo = math.nextafter(bound['lower'] - 1e-13, -math.inf)
            hi = math.nextafter(bound['upper'] + 1e-13, math.inf)
            if (A.rat(str(hi)) - A.rat(str(lo))) / 2 < A.rat(plan['radius']):
                break
            mesh, ix, _ = A.mark(mesh, indicator, plan['max_nodes'])
            C.need(mesh is not None, 'Insufficient mesh budget.')
            marks.append(ix)
        else:
            raise ValueError('Refinement budget exhausted.')
        u, z, a, c, b, d, _ = v
        return dict(plan=plan, source=stock.SOURCE, marks=marks, mesh=A.fingerprint(mesh),
                    fields=[A.encode(t) for t in (u, z, a, b)], cut=A.encode([c,d]),
                    result=dict(lower=lo, upper=hi, nodes=len(mesh.xy)))
    from sharp import packet
    for i in range(3):
        _, indicator, v = F.solve(mesh)
        if i < 2:
            order = np.argsort(-indicator)
            n = np.searchsorted(np.cumsum(indicator[order]), .4 * indicator.sum()) + 1
            marks.append(order[:n].tolist())
            mesh = F.refine(mesh, order[:n], parents)
    w = packet.pack(plan, mesh, stock.SOURCE, marks, parents, v, 10, 64)
    b = packet.certify(mesh, packet.decode(mesh, parents, w), 64)
    return packet.test_interval(b, w, TARGET)


def check_current(case, polygon, w):
    """Rebuild the mesh on the current polygon, then check the pinned witness.

    Restrict this fast path to one local record. Every byte of the canonical
    decoded packet (including marks, plan, source, mesh and result) is pinned.
    No preinstalled discretization, cached fields or factorization are needed.
    """
    import numpy as np
    from amr import study as F
    from sharp import packet
    C.need(digest(w) == QUADRATIC and w['plan'] == A.plan(case) and w['source'] == stock.SOURCE,
           'Evidence differs from the approved section witness.')
    mesh, parents = F.make(polygon), []
    C.need(A.fingerprint(mesh) == stock.MESH, 'Different starting triangulation.')
    for ids in w['marks']:
        mesh = F.refine(mesh, np.asarray(ids, dtype=int), parents)
    C.need(A.fingerprint(mesh) == w['mesh'], 'Refinement mismatch.')
    with np.errstate(divide='raise', over='raise', invalid='raise'):
        bound = packet.certify(mesh, packet.decode(mesh, parents, w), w['sweeps'])
    lo, hi = TARGET
    from fractions import Fraction
    C.need((Fraction(hi) - Fraction(lo)) / 2 <= A.rat(w['plan']['radius']),
           'Excessive interval width.')
    C.need(lo <= bound['lower'] < bound['upper'] <= hi, 'Pressure interval unsupported.')
    return dict(status='pass', nodes=len(mesh.xy), reviewNodes=bound['reviewNodes'],
                receiver_factorizations=0, sweeps=w['sweeps'], interval=TARGET,
                certified_interval=[bound['lower'], bound['upper']], radius=bound['radius'])


def run(mode, path):
    C.need(__debug__, 'Run with assertions enabled.')
    start = time.perf_counter()
    polygon, detail = project(path)
    case = C.read(COMPILER / 'examples/adaptive.json')
    C.need(case == {'kind':'adaptive', 'max_nodes':56548, 'radius':'0.000065'}, 'Case changed.')
    C.need(stock.inputs() == stock.INPUTS, 'Numerical source changed.')
    ready = time.perf_counter()
    if mode == 'verify':
        w = C.read(COMPILER / 'sharp/xr.json.gz')
        review = check_current(case, polygon, w)
    else:
        w = regenerate(case, polygon, mode == 'full')
        review = None
    end = time.perf_counter()
    interval = [w['result']['lower'], w['result']['upper']]
    fingerprint = digest(w)
    C.need(interval == TARGET, 'Pressure interval discrepancy.')
    C.need(fingerprint == (LINEAR if mode == 'full' else QUADRATIC),
           'A recomputed field, mark, mesh, plan or endpoint differs from the archived packet.')
    return dict(status='pass', mode=mode, scope='One fixed 2D harmonic vertical load, slope 1/16.',
                geometry=detail, interval=interval, packet_sha256=fingerprint,
                preparation_s=ready-start, operation_s=end-ready, verification=review)


def benchmark(path, rounds):
    C.need(1 <= rounds <= 20, 'Choose 1 to 20 rounds.')
    samples = []
    reports = {}
    for j in range(rounds):
        row = {}
        for i in range(len(MODES)):
            op = MODES[(i + j) % len(MODES)]
            cmd = [sys.executable, '-B', str(Path(__file__).resolve()), op]
            if path:
                cmd.extend(['--design', str(path)])
            start = time.perf_counter()
            child = subprocess.run(cmd, capture_output=True, text=True, timeout=300)
            dt = time.perf_counter() - start
            C.need(child.returncode == 0, (child.stdout or child.stderr)[:400])
            result = C.decode(child.stdout)
            row[op] = dict(wall_s=dt, preparation_s=result.pop('preparation_s'),
                           operation_s=result.pop('operation_s'))
            C.need(result == reports.setdefault(op, result), 'Inconsistent repetition.')
        samples.append(row)
    for report in reports.values():
        C.need(report['interval'] == TARGET and report['geometry'] == reports['verify']['geometry'],
               'Model changed during timing.')
    medians = {op:statistics.median(row[op]['wall_s'] for row in samples) for op in MODES}
    from amr import study as F
    work = {op:statistics.median(row[op]['operation_s'] for row in samples) for op in MODES}
    return dict(status='pass', rounds=rounds, median_wall_s=medians, median_operation_s=work,
                verification_speedup={op:medians[op]/medians['verify'] for op in ('full','rerun')},
                methods=dict(verify='Read 1481-node witness, rebuild mesh, reconstruct and check bounds.',
                             rerun='Recompute all 1481-node quadratic witness inputs and prove target.',
                             full='Recompute all 56545-node linear fields and derive endpoints anew.'),
                timing='Rotating fresh processes including Python, Node, load, repairs, section extraction, '
                       'projection, package imports (concurrent with native extraction), mesh build '
                       'and packet digest. Operation time starts after preparation and excludes final '
                       'canonical packet comparison. No geometry cache. '
                       'Dependencies installed, potentially warm filesystem. One BLAS thread. No network. Wall clock only.',
                packages=dict(numpy=F.np.__version__, scipy=F.scipy.__version__,
                              python=sys.version.split()[0],
                              node=subprocess.check_output(['node','--version'],text=True).strip()),
                results=reports, samples=samples)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('mode', choices=(*MODES, 'benchmark'), default='verify', nargs='?')
    parser.add_argument('--rounds', type=int, default=3)
    parser.add_argument('--design', type=Path)
    args = parser.parse_args()
    try:
        result = benchmark(args.design, args.rounds) if args.mode == 'benchmark' else run(args.mode, args.design)
        print(json.dumps(result, indent=2, allow_nan=False))
    except Exception as exc:
        print(json.dumps(dict(status='hold', reason=str(exc) or 'Verification failed.')))
        sys.exit(1)
