#!/usr/bin/env python3
"""Refine the installed XR cut for one vertical pressure functional."""

import os
for key in ('OPENBLAS_NUM_THREADS', 'OMP_NUM_THREADS', 'MKL_NUM_THREADS'):
    os.environ[key] = '1'

import argparse
from fractions import Fraction
import hashlib
import json
from pathlib import Path
import sys
import math
from time import perf_counter

import pressure88 as P
from pressure88 import C, F, np
from amr.enclose import optimize
from sharp import lift

SWEEPS = 32

def score(mesh, values, sweeps=SWEEPS):
    """Local pieces of the sign-averaged majorant. Estimates guide refinement only."""
    (u, z, v, c, w, d, jump), bubble, inv, _ = lift.enrich(mesh, values, sweeps)
    g, a = F.geometry(mesh)
    t = mesh.t
    h = F.grad(g, t, mesh.eta)
    seam = np.einsum('ijk,ij->ik', g, jump)
    opposite = np.roll(g, 1, axis=1)
    def derivative(field, slot, adjust=0.):
        q = bubble[inv, slot]
        beta = 2*(np.roll(q, 1, axis=1) + np.roll(q, -1, axis=1) - q)
        return (F.grad(g, t, field)+adjust)[:, None, :] + beta[:, :, None]*opposite

    def H(x):
        return F.apply(np.repeat(h, 3, axis=0), x.reshape(-1,2)).reshape(x.shape)

    U, Z = derivative(u, 0), derivative(z, 2)
    p = U - F.ROT(derivative(v, 1, c*seam))
    b = Z - 2*H(U) - F.ROT(derivative(w, 3, d*seam)) + H(p)
    weights = a[:, None]/3
    p2 = F.DOT(p,p)
    r2 = .25*float(np.sum(weights*p2))
    h2 = F.DOT(h,h)[:, None]/F.NORM**2
    L = F.DOT(b,b)
    B = F.DOT(b,H(b))
    result = np.zeros_like(a)
    for sign in (-1, 1):
        lam, _ = optimize(weights, r2, h2, L, B, sign)
        C.need(lam > 0 and np.all(lam**2 > h2), 'Inadmissible shift.')
        bound = lam*p2 + (lam*L + sign*B)/(lam**2-h2)
        result += (weights*bound).sum(axis=1)/8
    C.need(np.isfinite(result).all() and result.min() >= 0, 'Invalid score.')
    return result

def select(mesh, scores, limit, fraction=.4):
    """Earliest prefix that can reach each edge through longest-edge closure."""
    edges, inv, _ = F.edges(mesh.t, len(mesh.xy))
    order = np.argsort(-scores, kind='stable')
    requested = int(np.searchsorted(np.cumsum(scores[order]),fraction*scores.sum()))+1
    rank = np.empty_like(order)
    rank[order] = np.arange(len(order))
    first = np.full(len(edges), len(order), dtype=np.int64)
    np.minimum.at(first, inv, rank[:, None])
    d = mesh.xy[edges[:, 0]]-mesh.xy[edges[:, 1]]
    major = inv[np.arange(len(order)), np.argmax(F.DOT(d,d)[inv], axis=1)]
    while True:
        parent = first[inv].min(axis=1)
        needed = parent < first[major]
        if not needed.any():
            break
        np.minimum.at(first, major[needed], parent[needed])
    counts = np.cumsum(np.bincount(first, minlength=len(order)))
    count = min(requested, int(np.searchsorted(counts, limit-len(mesh.xy), side='right')))
    return order[:count], int(counts[count-1]) if count else 0


def check_polygon(poly):
    C.need(__debug__, 'Assertions required.')
    C.need(poly.shape == (3, 41) and np.isfinite(poly).all() and
           np.array_equal(poly, np.ldexp(np.rint(np.ldexp(poly, 28)), -28)),
           'Invalid dyadic polygon.')
    x, lo, hi = poly
    C.need(x[0] == 0 and x[-1] == 1 and np.all(np.diff(x) > 0) and
           lo[0] == hi[0] and np.all(lo[1:] < hi[1:]) and lo[20] < 0 < hi[20] and
           np.max(np.abs(poly[1:])) < .875, 'Invalid body boundary.')


def enclosure(mesh, values, target):
    checked = lift.certify(mesh, values, SWEEPS)
    lo, hi = checked['lower'], checked['upper']
    radius = checked['radius']
    C.need(math.isfinite(radius) and lo < hi, 'Invalid enclosure.')
    meets = (Fraction(hi)-Fraction(lo) <= 2*target and Fraction(radius) <= target)
    return dict(interval=[lo, hi], radius=radius, meets_target=meets,
                nodes=len(mesh.xy), review_nodes=checked['reviewNodes'],
                triangles=len(mesh.t), mesh=P.A.fingerprint(mesh))


def refine(mesh, target, budget, *, legacy=False):
    """Only the final outward-rounded enclosure can release a result."""
    t0 = perf_counter()
    history = []
    for iteration in range(10):
        _, indicator, values = F.solve(mesh)
        costs = score(mesh, values)
        estimate = float(costs.sum())
        step = dict(nodes=len(mesh.xy), estimated_radius=estimate)
        history.append(step)
        result = None
        if estimate <= target:
            result = enclosure(mesh, values, target)
            step['checked_radius'] = result['radius']
            if result['meets_target']:
                break
        if iteration == 9:
            break
        marks, added = select(mesh, indicator if legacy else costs, budget)
        if not added:
            break
        step.update(marked=len(marks), inserted=added)
        mesh = F.refine(mesh, marks)
        C.need(len(mesh.xy) == step['nodes']+added <= budget, 'Closure count mismatch.')
    if result is None:
        result = enclosure(mesh, values, target)
        history[-1]['checked_radius'] = result['radius']
    result.update(history=history, elapsed_ms=1000*(perf_counter()-t0))
    return result


def compare(poly, initial, target, budget, actual):
    # Deliberately expensive controls, excluded from normal operation.
    sys.path.insert(0, str(P.COMPILER / 'amr'))
    from amr.reference import quadratic
    prior = refine(initial, target, budget, legacy=True)
    uniform = []
    m = initial
    for _ in range(2):
        t0 = perf_counter()
        m = F.refine(m, np.arange(len(m.t)))
        result = enclosure(m, F.solve(m)[2], target)
        result['elapsed_ms'] = 1000*(perf_counter()-t0)
        uniform.append(result)
    m = F.make(poly, phase=1)
    for _ in range(6):
        m = F.adapt(m, F.solve(m)[1])
    ref = quadratic(m)
    for entry in (actual, prior, *uniform):
        lo, hi = entry['interval']
        C.need(lo <= ref['J'] <= hi, 'Separate quadratic approximation outside interval.')
    return dict(p1_marking=prior, uniform=uniform, quadratic_reference=ref)


def run(design, radius='0.00001', budget=None, controls=False):
    """Fresh, section-specific refinement. No previously reported numbers are inputs."""
    C.need(__debug__, 'Assertions required.')
    target = Fraction(str(radius))
    C.need(0 < target <= 1, 'Specify 0 < radius <= 1.')
    t0 = perf_counter()
    with np.errstate(divide='raise', over='raise', invalid='raise'):
        poly = P.profile(design)
        check_polygon(poly)
        mesh = F.make(poly)
        if budget is None:
            budget = len(mesh.xy) + len(F.edges(mesh.t, len(mesh.xy))[0])
        C.need(type(budget) is int and len(mesh.xy) <= budget <= 8192,
               f'Budget must be {len(mesh.xy)} to 8192 vertices for this section.')
        result = refine(mesh, target, budget)
        result.update(model=P.MODEL, source=P.stock.SOURCE, design=P.digest(design),
                      polygon=hashlib.sha256(poly.astype('<f8').tobytes()).hexdigest(),
                      budget=budget, target=str(target), sweeps=SWEEPS, fraction=.4,
                      status='pass' if result['meets_target'] else 'hold',
                      total_ms=1000*(perf_counter()-t0))
        if result['status'] == 'hold':
            result['reason'] = 'Requested radius not met within refinement limits.'
        if controls:
            result['comparison'] = compare(poly, mesh, target, budget, result)
        return result


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    src = parser.add_mutually_exclusive_group(required=True)
    src.add_argument('--stock', action='store_true')
    src.add_argument('--p26', action='store_true', help='Move P26 upward by 1 mm')
    src.add_argument('--design', type=Path, help='Local exported XR recipe')
    parser.add_argument('--radius', default='0.00001', help='Absolute dimensionless tolerance')
    parser.add_argument('--budget', type=int, help='Vertex limit, defaults to one uniform split')
    parser.add_argument('--compare', action='store_true',
                        help='Also run larger diagnostic controls OUTSIDE the budget')
    args = parser.parse_args()
    try:
        recipe = P.p26() if args.p26 else C.read(args.design or P.STOCK, 524288)
        output = run(recipe, args.radius, args.budget, args.compare)
        print(json.dumps(output, indent=2, allow_nan=False))
    except Exception as exc:
        print(json.dumps(dict(status='hold', reason=str(exc) or 'Section check failed.')))
        sys.exit(1)
    sys.exit(0 if output['status'] == 'pass' else 1)
