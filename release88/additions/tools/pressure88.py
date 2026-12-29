#!/usr/bin/env python3
"""Recertify a changed XR harmonic load with the installed 87 fields.

Use --p26 to test the 1 mm vertical translation, or --design for an XR recipe.
The local sources and template are trusted. No incoming mesh, field or code is
executed. An unsupported topology or an excessive radius causes a hold.
"""
from fractions import Fraction
from pathlib import Path
import argparse
import hashlib
import json
import math
import os
import subprocess
import sys

if __name__ == '__main__':
    for key in ('OPENBLAS_NUM_THREADS', 'OMP_NUM_THREADS', 'MKL_NUM_THREADS'):
        os.environ[key] = '1'

ROOT = Path(__file__).resolve().parents[1]
COMPILER = ROOT / 'compiler'
sys.path.insert(0, str(COMPILER))
import adaptive as A
import continuum as C
import numpy as np
from amr import study as F
from sharp import packet, stock

MODEL = 'XR88/350.5mm/40-cosine-panels/1-16/vertical-harmonic-v1'
STOCK = ROOT / 'docs/866/XR-AHE-1-86.6.json'
FIELD = 'f8c96869253183e204fc41ad57cd2ec0189c604652f0bf44ce30497d4d8a898b'
RADIUS = Fraction(65, 1000000)


def digest(value):
    return hashlib.sha256(C.compact(value).encode()).hexdigest()


def profile(design):
    C.need(__debug__, 'Assertions required.')
    with (ROOT / 'data/article-14-source.zip').open('rb') as f:
        C.need(hashlib.file_digest(f, 'sha256').hexdigest() == stock.SOURCE, 'Source mismatch.')
    raw = C.compact(design)
    C.need(len(raw.encode()) <= 524288, 'Recipe too large.')
    p = subprocess.run(['node', str(COMPILER / 'slice87.cjs')], input=raw,
                       text=True, capture_output=True, timeout=60)
    C.need(p.returncode == 0, p.stderr[:160] or 'Section extraction failed.')
    data = C.decode(p.stdout)
    section = data['section']
    C.need(data['checkedRepairs'] == 9 and section['source'] == stock.SOURCE and
           section['ids'] == ['P26', 'P31', 'P32'] and section['parts'] == 96 and
           section['sectionYmm'] == 350.5 and len(section['segments']) == 1897,
           'Changed contributor set, repair state or station. Regenerate the evidence.')
    return F.envelope(section)


def transfer(poly):
    """Move the body polygon, then propagate each midpoint by its recorded parents."""
    C.need(__debug__, 'Assertions required.')
    mesh, _ = stock.start(F.Mesh)
    w = C.read(COMPILER / 'sharp/xr.json.gz')
    C.need(digest(w) == FIELD, 'Unrecognized seed fields.')
    C.need(poly.shape == (3, 41) and np.isfinite(poly).all() and
           np.array_equal(poly, np.ldexp(np.rint(np.ldexp(poly, 28)), -28)),
           'Invalid dyadic polygon.')
    x, lo, hi = poly
    C.need(np.all(np.diff(x) > 0) and lo[0] == hi[0] and np.all(lo[1:] < hi[1:]) and
           np.max(np.abs(poly[1:])) < .875, 'Invalid body boundary.')
    xy = mesh.xy.copy()
    C.need(np.array_equal(xy[:81, 0], np.r_[x, x[:0:-1]]) and
           np.all(mesh.tag[:81] == -1) and np.count_nonzero(mesh.tag == -1) == 81,
           'Body boundary index changed.')
    xy[:81, 1] = np.r_[lo, hi[:0:-1]]
    parents = []
    for ids in w['marks']:
        mesh = F.refine(mesh, np.asarray(ids, dtype=int), parents)
        start, edges = parents[-1]
        C.need(start == len(xy), 'Unexpected refinement layout.')
        xy = np.vstack((xy, xy[edges].mean(axis=1)))
    C.need(A.fingerprint(mesh) == w['mesh'] == stock.REFINED, 'Unrecognized template.')
    C.need(np.array_equal(xy[mesh.tag == 1], mesh.xy[mesh.tag == 1]),
           'Outer boundary changed.')
    # All vertices are on a 2^-30 grid after two dyadic refinements.
    # Use Python integers to avoid overflowing determinant products.
    fixed = np.ldexp(xy, 30)
    C.need(np.array_equal(fixed, np.rint(fixed)), 'Nondyadic transfer.')
    pts = fixed.astype(np.int64).tolist()
    for i, j, k in mesh.t:
        ax, ay = pts[i]
        bx, by = pts[j]
        cx, cy = pts[k]
        C.need((bx-ax)*(cy-ay) > (cx-ax)*(by-ay), 'Folded element. Remesh before review.')
    moved = F.Mesh(xy, mesh.t, mesh.tag, mesh.eta)
    return moved, packet.decode(moved, parents, w)


def correct(m, values):
    """Fixed 64 P1 defect sweeps. The subsequent enclosure tests their adequacy."""
    u, z, v, c, w, d, jump = values
    g, area = F.geometry(m)
    h = F.grad(g, m.t, m.eta)
    gauge = np.einsum('ijk,ij->ik', g, jump)
    n = len(m.xy)

    def rhs(q):
        return F.scatter(area[:, None]*np.einsum('ijk,ik->ij', g, q), m.t, n)

    def operator(L):
        blocks = area[:, None, None]*np.einsum('ijk,ilk->ijl', g, L)
        rows = np.repeat(m.t, 3, axis=1).ravel()
        cols = np.tile(m.t, (1, 3)).ravel()
        return F.coo_matrix((blocks.ravel(), (rows, cols)), shape=(n, n)).tocsr()

    K = operator(g)
    H = 2*F.apply(np.repeat(h, 3, axis=0), g.reshape(-1, 2)).reshape(g.shape)
    D = operator(H)
    W = operator(F.ROT(H))
    vg = rhs(-F.ROT(F.grad(g, m.t, u)) - c*gauge)
    wg = rhs(-d*gauge)
    alpha = .64/K.diagonal()
    X = np.column_stack((u, z, v, w))
    delta = np.zeros_like(X)
    for _ in range(64):
        residual = -(K@X)
        residual[:, 1] += D@X[:, 0]
        residual[:, 2] += vg
        residual[:, 3] += W@X[:, 0]+wg
        residual[m.tag != 0, :2] = 0
        delta = .88*delta+alpha[:, None]*residual
        X += delta
    return X[:, 0], X[:, 1], X[:, 2], c, X[:, 3], d, jump


def certify(design, supplied=None):
    poly = profile(design)
    mesh, initial = transfer(poly)
    with np.errstate(divide='raise', over='raise', invalid='raise'):
        result = packet.certify(mesh, correct(mesh, initial), 64)
    lo, hi = result['lower'], result['upper']
    expected = dict(model=MODEL, source=stock.SOURCE, design=digest(design),
                    polygon=hashlib.sha256(poly.astype('<f8').tobytes()).hexdigest(),
                    mesh=A.fingerprint(mesh))
    if supplied is None:
        lower = math.nextafter(lo - 1e-13, -math.inf)
        upper = math.nextafter(hi + 1e-13, math.inf)
    else:
        C.need(type(supplied) is dict and set(supplied) == set(expected) | {'interval'} and
               all(supplied[key] == value for key, value in expected.items()),
               'Claim and current design differ.')
        bounds = supplied['interval']
        C.need(type(bounds) is list and len(bounds) == 2 and
               all(type(x) in (float, int) and math.isfinite(x) for x in bounds),
               'Invalid bounds.')
        lower, upper = bounds
    C.need(lower <= lo < hi <= upper, 'Claim fails the fresh enclosure.')
    C.need(Fraction(upper)-Fraction(lower) <= 2*RADIUS,
           'Excessive interval width. Regenerate or refine the witness.')
    return dict(status='pass', claim=dict(**expected, interval=[lower, upper]),
                certified=[lo, hi], radius=result['radius'], nodes=len(mesh.xy),
                review_nodes=result['reviewNodes'], new_factorizations=0,
                linear_sweeps=64, quadratic_sweeps=64)


def p26():
    design = C.read(STOCK)
    design['edits']['P26'] = {'move': [0, 0, 1]}
    return design


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    model = parser.add_mutually_exclusive_group(required=True)
    model.add_argument('--p26', action='store_true')
    model.add_argument('--design', type=Path)
    parser.add_argument('--check', type=Path, help='JSON claim from a prior run')
    parser.add_argument('--save', type=Path, help='New file for the checked claim')
    args = parser.parse_args()
    try:
        design = p26() if args.p26 else C.read(args.design, 524288)
        review = certify(design, C.read(args.check, 4096) if args.check else None)
        if args.save:
            C.save(review['claim'], args.save)
        print(json.dumps(review, indent=2, allow_nan=False))
    except Exception as exc:
        print(json.dumps(dict(status='hold', reason=str(exc) or 'Geometry or numerical check failed.')))
        sys.exit(1)
