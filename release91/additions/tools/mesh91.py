"""Conforming P2 triangle x P2 thickness solids on the P82 retaining bar.

Input is a trusted local FTFem90 P82 eight-band one-newton output on stdin.
Use node tools/fem90.cjs --field P82 8 1 | python3 -B tools/mesh91.py
"""

import os

for key in (
    "VECLIB_MAXIMUM_THREADS",
    "OMP_NUM_THREADS",
    "OPENBLAS_NUM_THREADS",
    "MKL_NUM_THREADS",
    "BLIS_NUM_THREADS",
    "NUMEXPR_NUM_THREADS",
):
    os.environ[key] = "1"
import json
import sys
from time import perf_counter
import numpy as np
import scipy.sparse as sp
from scipy.sparse.linalg import splu
from scipy.spatial import Delaunay
from numpy.polynomial.legendre import leggauss

LAM = 1200.0
MU = 800.0
EYE = np.eye(3)


def need(ok, message):
    if not ok:
        raise ValueError(message)


def profile(r):
    need(
        r["status"] == "pass"
        and r["id"] == "P82"
        and r["loadN"] == 1
        and r["bands"] == 8
        and r["boreSegments"] == [72, 72],
        "Expected the P82 reference load",
    )
    n, t, ix, loads = json.loads(r["claim"]["mesh"])
    p = np.array(n, dtype=float)
    need(
        p.shape == (350, 3)
        and np.all(np.isfinite(p))
        and np.array_equal(np.ptp(p, axis=0), [6, 76, 1.5]),
        "Use the 76 x 6 x 1.5 mm bar",
    )
    p -= p.min(axis=0) + [3, 38, 0]
    loadpoints = np.array([p[ix.index(d - 2)] for d in loads])
    need(
        np.array_equal(loadpoints, [[-3, 0, 1.5], [0, 0, 1.5], [3, 0, 1.5]]),
        "Unsupported load sites",
    )
    wall = p[(np.array(ix) == -1) & (p[:, 2] == 0), :2]
    need(
        wall.shape == (144, 2) and set(map(tuple, wall)) == set(map(tuple, wall * [1, -1])),
        "Bore reflection mismatch",
    )
    ring = wall[wall[:, 1] > 0]
    need(
        ring.shape == (72, 2)
        and np.all(np.abs(np.linalg.norm(ring - [0, 32.5], axis=1) - 1.1) < 2e-5),
        "Unsupported bore shape",
    )
    ring = ring[np.argsort(np.arctan2(ring[:, 1] - 32.5, ring[:, 0]))]
    return ring, r["volumeMm3"]


def geometry(ring, volume, span, width, layers, half=True):
    x = np.linspace(-3, 3, width + 1)
    y = np.linspace(0, 38, span // 2 + 1)
    grid = np.stack(np.meshgrid(x, y), axis=-1).reshape(-1, 2)
    # A graded ring outside each fixed bore resolves the ligament.
    arm = ring - [0, 32.5]
    radii = [1.45] if width < 6 else [1.36, 1.83]
    bundle = [ring] + [arm[:: (3 if width >= 4 else 4)] * (rad / 1.1) + [0, 32.5] for rad in radii]
    other = np.vstack(bundle)
    d = np.linalg.norm(grid - [0, 32.5], axis=1)
    grid = grid[d > radii[-1] + 0.18]
    xy = np.vstack([other, grid])
    if not half:
        xy = np.vstack([xy, xy[xy[:, 1] != 0] * [1, -1]])
    holes = [np.arange(72)]
    if not half:
        holes.append(np.arange(72) + len(other) + len(grid))
    tri = Delaunay(xy).simplices
    center = np.abs(xy[tri].mean(axis=1))
    tri = tri[np.linalg.norm(center - [0, 32.5], axis=1) > 1.1]
    jac = xy[tri[:, 1:]] - xy[tri[:, 0, None]]
    det = np.linalg.det(jac)
    need(np.min(det) > 1e-7, "Degenerate projected triangle")
    selfVolume = det.sum() * 0.5 * 1.5 * (2 if half else 1)
    need(abs(selfVolume - volume) < 1e-8, "Solid volume mismatch")
    edges = tri[:, :, None] + np.zeros(2, dtype=int)
    edges[:, :, 1] = np.roll(tri, -1, axis=1)
    unique, mapper, counts = np.unique(
        np.sort(edges.reshape(-1, 2), axis=1), axis=0, return_inverse=True, return_counts=True
    )
    need(np.max(counts) == 2, "Nonmanifold section")
    exposed = np.where(counts == 1)[0]
    i, j = xy[unique[exposed]].transpose(1, 0, 2)
    box = (np.abs(i[:, 0]) == 3) & (j[:, 0] == i[:, 0]) | (
        (i[:, 1] == 38) | (i[:, 1] == (0 if half else -38))
    ) & (i[:, 1] == j[:, 1])
    bore_edges = exposed[~box]
    expected = {tuple(sorted((a, b))) for hole in holes for a, b in zip(hole, np.roll(hole, 1))}
    need(set(map(tuple, unique[bore_edges])) == expected, "Changed bore facets")
    fixed = np.r_[np.concatenate(holes), bore_edges + len(xy)]
    cells = np.c_[tri, mapper.reshape(-1, 3) + len(xy)]
    xy = np.vstack([xy, xy[unique].mean(axis=1)])
    load = []
    for point in [[-3, 0], [0, 0], [3, 0]]:
        ii = np.where(np.all(xy == point, axis=1))[0]
        need(len(ii) == 1, "Missing force node")
        load.append(ii[0])
    z = np.linspace(0, 1.5, 2 * layers + 1)
    zcells = np.arange(layers)[:, None] * 2 + np.arange(3)
    return xy, z, cells, zcells, det, jac, fixed, load


def plane_grad(jac, uv):
    l = np.c_[1 - uv.sum(axis=1), uv]
    a, b, c = l.T
    val = np.c_[l * (2 * l - 1), 4 * a * b, 4 * b * c, 4 * c * a]
    base = np.array([[-1.0, -1.0], [1.0, 0.0], [0.0, 1.0]])
    grad = np.concatenate(
        [
            (4 * l - 1)[:, :, None] * base,
            4 * (l[:, :, None] * np.roll(base, -1, 0) + np.roll(l, -1, axis=1)[:, :, None] * base),
        ],
        axis=1,
    )
    g = np.einsum("qia,eba->ebqi", grad, np.linalg.inv(jac))
    return [g[:, 0], g[:, 1], np.broadcast_to(val, g[:, 0].shape)]


def z_grad(t, h):
    z = np.stack([(2 * t - 1) * (t - 1), 4 * t * (1 - t), t * (2 * t - 1)], axis=1)
    dz = np.stack([4 * t - 3, 4 - 8 * t, 4 * t - 1], axis=1) / h
    return [z, z, dz]


def gauss(n):
    x, w = leggauss(n)
    return (x + 1) * 0.5, w * 0.5


def products(jac, det, h):
    x, w = gauss(3)
    uv = np.array([(a, b * (1 - a)) for a in x for b in x])
    weights = np.outer(w * (1 - x), w).ravel()
    g = plane_grad(jac, uv)
    z = z_grad(x, h)
    for a in range(3):
        for b in range(3):
            f = (g[a].transpose(0, 2, 1) * weights) @ g[b] * det[:, None, None]
            d = (z[a].T * w) @ z[b] * h
            yield a, b, f, d


def scatter(c, v, n):
    ix = np.broadcast_to(c[:, :, None], v.shape)
    return sp.coo_matrix(
        (v.ravel(), (ix.ravel(), ix.transpose(0, 2, 1).ravel())), shape=(n, n)
    ).tocsr()


def assemble(xy, z, cells, zcells, det, jac):
    gradients = {}
    for a, b, f, d in products(jac, det, z[2]):
        G2 = scatter(cells, f, len(xy))
        G1 = scatter(zcells, np.broadcast_to(d, (len(zcells), 3, 3)), len(z))
        gradients[a, b] = sp.kron(G2, G1, format="csr")
    dot = sum(gradients[i, i] for i in range(3))
    return sp.bmat(
        [
            [
                LAM * gradients[a, b] + MU * (gradients[b, a] + (dot if a == b else 0))
                for b in range(3)
            ]
            for a in range(3)
        ],
        format="csr",
    )


def probe_gradients(points):
    # Independent interpolation by polynomial reproduction on P2 nodes.
    # Exact degree-four triangular cubature differs from the tensor Duffy rule.
    table = []
    for a, w in [(0.445948490915965, 0.223381589678011), (0.091576213509771, 0.109951743655322)]:
        b = 1 - 2 * a
        table.extend([(a, a, w), (a, b, w), (b, a, w)])
    x, y, w = np.array(table).T
    local = np.array([[0.0, 0.0], [1.0, 0.0], [0.0, 1.0], [0.5, 0], [0.5, 0.5], [0, 0.5]])

    def basis(r, s):
        return np.stack([r * 0 + 1, r, s, r * r, r * s, s * s], axis=-1)

    coeff = np.linalg.inv(basis(*local.T))
    dx = np.stack([0 * x, 0 * x + 1, 0 * x, 2 * x, y, 0 * x], axis=-1) @ coeff
    dy = np.stack([0 * x, 0 * x, 0 * x + 1, 0 * x, x, 2 * y], axis=-1) @ coeff
    v = basis(x, y) @ coeff
    transform = np.concatenate([np.ones((*points.shape[:2], 1)), points], axis=2)
    inv = np.linalg.inv(transform)[:, 1:, 1:]
    grad = np.einsum("eij,jqn->eqni", inv, np.stack([dx, dy]))
    return grad, v, w, np.linalg.det(transform) / 2


def audit(xy, z, cells, zcells, fixed, load, u, half):
    # Rebuild internal forces from independently evaluated displacement gradients
    # and Cauchy stress. This pass does not receive the assembled matrix.
    q, v, w, area = probe_gradients(xy[cells[:, :3]])
    mid = np.abs(xy[cells[:, :3], 1].mean(axis=1))
    band = (mid > 9.5) & (mid < 19)
    copies = 2 if half else 1
    need(abs(np.sum(area[band]) * copies - 6 * 9.5 * 2) < 1e-10, "Gauge is not mesh aligned")
    force = np.zeros_like(u)
    energy = peak = moment = 0.0
    h = z[2]
    coeff = np.linalg.inv(np.vander([0.0, h / 2, h], increasing=True))
    r, s = gauss(4)
    for iz in zcells:
        for t, wt in zip(r * h, s * h):
            nz = np.array([1, t, t * t]) @ coeff
            dz = np.array([0, 1, 2 * t]) @ coeff
            grad = np.empty((*q.shape[:3], 3, 3))
            grad[:, :, :, :, :2] = q[:, :, :, None, :] * nz[None, None, None, :, None]
            grad[:, :, :, :, 2] = v[None, :, :, None] * dz
            # Differentiate in reference XY and physical Z then apply stress law.
            sites = u[:, cells][:, :, :, iz]
            du = np.einsum("ieab,eqabj->eqij", sites, grad)
            sigma = MU * (du + np.swapaxes(du, 2, 3))
            sigma += LAM * np.trace(du, axis1=2, axis2=3)[:, :, None, None] * EYE
            peak = max(peak, float(np.max(np.abs(sigma))))
            stress_weighted = sigma * wt * (area[:, None] * w)[:, :, None, None]
            moment += np.sum(stress_weighted[band, :, 1, 1]) * (z[iz[0]] + t - 0.75)
            energy += np.sum(stress_weighted * du)
            piece = np.einsum("eqij,eqabj->ieab", stress_weighted, grad)
            for k, j in enumerate(iz):
                for axis in range(3):
                    np.add.at(force[axis, :, j], cells, piece[axis, :, :, k])
    work = -float(u[2, load, -1].sum()) / (copies * 3)
    force[2, load, -1] += 1 / (copies * 3)
    reaction = float(np.sum(force[2, fixed])) * copies
    force[:, fixed] = 0
    if half:
        force[1, xy[:, 1] == 0] = 0
    residual = float(np.max(np.abs(force)))
    gap = float(abs(work - energy) / work)
    need(
        work > 0 and gap < 1e-7 and residual < 1e-8 and abs(reaction - 1) < 1e-7,
        "Independent force or energy check failed",
    )
    # Volume projection of axial stress onto z, expressed as the equivalent
    # top-fiber stress for pure bending averaged over two 9.5 mm gauges.
    stress = abs(moment) * copies * 0.75 / (6 * 1.5**3 / 12 * 2 * 9.5)
    return {
        "maxStressMPa": peak,
        "gaugeStressMPa": float(stress),
        "independentResidualN": residual,
        "relativeWorkGap": gap,
        "supportReactionN": reaction,
    }


def solve(data, span, width, layers, half=True):
    start = perf_counter()
    xy, z, cells, zcells, det, jac, fixed, load = geometry(*data, span, width, layers, half)
    m = len(xy) * len(z)
    free = np.ones((3, len(xy), len(z)), bool)
    free[:, fixed] = False
    if half:
        free[1, xy[:, 1] == 0] = False
    f = np.zeros_like(free, dtype=float)
    f[2, load, -1] = -1 / (6 if half else 3)
    need(free.sum() <= 40000, "Budget exceeded")
    K = assemble(xy, z, cells, zcells, det, jac)
    A = K[free.ravel()][:, free.ravel()].tocsc()
    lu = splu(A, permc_spec="MMD_AT_PLUS_A", diag_pivot_thresh=0.0, options={"SymmetricMode": True})
    u = np.zeros_like(f)
    u[free] = lu.solve(f[free])
    check = (K @ u.ravel()).reshape(u.shape) - f
    residual = np.max(np.abs(check[free]))
    peak = np.max(np.abs(u))
    need(np.min(lu.U.diagonal()) > 0 and residual < 1e-8 and 0 < peak < 5, "Linear solve failed")
    del K, lu, A
    stats = audit(xy, z, cells, zcells, fixed, load, u, half)
    result = {
        **stats,
        "span": span,
        "width": width,
        "layers": layers,
        "nodes": int(m),
        "cells": len(cells) * layers,
        "dofs": int(free.sum()),
        "volumeMm3": data[1],
        "maxDisplacementMm": float(peak),
        "residualN": float(residual),
        "midBottomMm": float(-u[2, load[1], 0]),
        "elapsedMs": round((perf_counter() - start) * 1000, 2),
    }
    return result


# A bounded sequence avoids an unbounded refinement loop on an interactive host.
# Each comparison tests displacement and a finite-volume stress observable.
PLAN = ((16, 2, 1), (24, 4, 2), (32, 4, 2), (48, 6, 3), (64, 8, 3))
BUDGET = {"maxDisplacementMm": 0.5, "midBottomMm": 0.5, "gaugeStressMPa": 1.0}


def review(r):
    data = profile(r)
    rows = []
    streak = 0
    for spec in PLAN:
        current = solve(data, *spec)
        if rows:
            delta = {k: 100 * abs(current[k] / rows[-1][k] - 1) for k in BUDGET}
            current["changesPct"] = delta
            streak = streak + 1 if all(delta[k] <= t for k, t in BUDGET.items()) else 0
        rows.append(current)
        if streak >= 2 and current["layers"] >= 3:
            break
    ok = streak >= 2 and current["layers"] >= 3
    return {
        "status": "pass" if ok else "hold",
        "id": "P82",
        "loadN": 1,
        "levels": rows,
        "reason": (
            "Mesh sensitivity target met on the tested levels."
            if ok
            else "Refinement budget exhausted."
        ),
        "designRelease": "hold",
        "stressStatus": "hold",
        "meshTargetPct": BUDGET,
        "scope": "Successive mesh changes only. Concentrated loading and ideal constraints leave peak stress unresolved.",
        "changePct": rows[-1]["changesPct"]["maxDisplacementMm"],
        "maxDisplacementMm": current["maxDisplacementMm"],
        "midBottomMm": current["midBottomMm"],
        "gaugeStressMPa": current["gaugeStressMPa"],
        "maxStressMPa": current["maxStressMPa"],
        "baselineMm": r["maxDisplacementMm"],
        "volumeMm3": data[1],
    }


if __name__ == "__main__":
    try:
        data = sys.stdin.buffer.read(262145)
        need(len(data) <= 262144, "Input too large")
        print(json.dumps(review(json.loads(data)), allow_nan=False))
    except (ValueError, RuntimeError, ArithmeticError, KeyError, TypeError, IndexError):
        print(
            json.dumps(
                {
                    "status": "hold",
                    "reason": "Unsupported mesh, fixture or equilibrium discrepancy.",
                    "designRelease": "hold",
                }
            )
        )
