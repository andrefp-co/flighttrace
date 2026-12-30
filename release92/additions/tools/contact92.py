"""Independent P82 patch-load FEM diagnostic, using FlightTrace 91's wedge builder.

From the local release root
node tools/fem90.cjs --field P82 8 1 | python3 -B tools/contact92.py
"""

import json
import sys

import mesh91 as m
import numpy as np

need = m.need


def clip(v, axis, bound, sign):
    """Clip a planar polygon to one axis-aligned half-space."""
    out = []
    for a, b in zip(v[-1:] + v[:-1], v):
        sa, sb = sign * (a[axis] - bound), sign * (b[axis] - bound)
        if (sa > 0) != (sb > 0):
            point = a + (b - a) * (sa / (sa - sb))
            point[axis] = bound
            out.append(point)
        if sb >= 0:
            out.append(b)
    return out


def forcing(xy, cells, half):
    # Integrate the P2 shape functions over the *intersection* with the pad.
    # The three edge midpoints integrate degree two on each clipped triangle.
    f = np.zeros(len(xy))
    for cell in cells:
        abc = xy[cell[:3]]
        if np.min(abc[:, 1]) >= 1 or np.max(abc[:, 1]) <= -1:
            continue
        poly = list(abc)
        for axis in [0, 1]:
            for s in [-1, 1]:
                poly = clip(poly, axis, -s, s)
        for j in range(2, len(poly)):
            tri = np.array([poly[0], poly[j - 1], poly[j]])
            area = np.linalg.det(tri[1:] - tri[0]) / 2
            need(area >= -1e-14, "Invalid clipped face")
            if area <= 0:
                continue
            mid = (tri + np.roll(tri, 1, axis=0)) / 2
            coords = np.c_[mid, np.ones(3)] @ np.linalg.inv(np.c_[abc, np.ones(3)])
            need(np.min(coords) >= -1e-10, "Point outside surface element")
            phi = np.c_[coords * (2 * coords - 1), 4 * coords * np.roll(coords, -1, axis=1)]
            f[cell] += area * 0.25 * phi.mean(axis=0)
    # Check all six quadratic moments against analytical square/half-square moments.
    x, y = xy.T
    modes = np.stack([x * 0 + 1, x, y, x * y, x**2, y**2])
    exact = np.array([1, 0, 0.5 if half else 0, 0, 1 / 3, 1 / 3])
    need(np.max(np.abs((modes @ f) * (2 if half else 1) - exact)) < 1e-11, "Load moments")
    return f


def check(u, xy, z, cells, zcells, f, free, fixed, copies):
    """Reintegrate internal forces without stiffness or the producer's basis functions."""
    plane, vals, weights, area = m.probe_gradients(xy[cells[:, :3]])
    force = np.zeros_like(u)
    h = z[2]
    vand = np.linalg.inv(np.vander([0.0, h / 2, h], increasing=True))
    roots, coeffs = np.polynomial.legendre.leggauss(4)
    for iz in zcells:
        displacements = u[:, cells][:, :, :, iz]
        for t, wt in zip((1 + roots) * h / 2, coeffs * h / 2):
            basis = np.array([1, t, t * t]) @ vand
            derivative = np.array([0, 1, 2 * t]) @ vand
            gradients = np.concatenate(
                [
                    plane[:, :, :, None, :] * basis[None, None, None, :, None],
                    np.broadcast_to(
                        vals[None, :, :, None, None] * derivative[None, None, None, :, None],
                        (*plane.shape[:3], 3, 1),
                    ),
                ],
                axis=-1,
            )
            grad = np.einsum("icab,cqabj->cqij", displacements, gradients)
            eps = (grad + grad.transpose(0, 1, 3, 2)) / 2
            divergence = np.trace(eps, axis1=2, axis2=3)
            stress = 1600 * eps + 1200 * divergence[:, :, None, None] * np.eye(3)
            weights3 = wt * area[:, None] * weights
            nodal = np.einsum("cq,cqij,cqabj->icab", weights3, stress, gradients)
            for axis in range(3):
                for local, j in enumerate(iz):
                    np.add.at(force[axis, :, j], cells, nodal[axis, :, :, local])
    residual = np.max(np.abs((force - f)[free]))
    reaction = copies * np.sum(force[2, fixed])
    energy = copies * np.sum(force * u)
    work = copies * np.sum(f * u)
    need(residual < 1e-8 and abs(reaction - 1) < 1e-7, "Independent force imbalance")
    need(abs(energy - work) < 1e-8 and 0 < work < 2, "Independent work imbalance")
    return dict(
        independentResidualN=float(residual),
        reactionN=float(reaction),
        workMismatchNmm=float(abs(energy - work)),
        patchMeanMm=float(work),  # total load is exactly 1 N
    )


def solve(profile, span, width, layers, half=True):
    xy, z, cells, zcells, det, jac, fixed, _ = m.geometry(*profile, span, width, layers, half)
    free = np.ones((3, len(xy), len(z)), bool)
    free[:, fixed] = False
    if half:
        free[1, xy[:, 1] == 0] = False
    f = np.zeros(free.shape)
    f[2, :, -1] = -forcing(xy, cells, half)
    active = free.ravel()
    need(np.sum(active) <= 40000 and not np.any(f[~free]), "Invalid free system")
    K = m.assemble(xy, z, cells, zcells, det, jac)
    matrix = K[active][:, active].tocsc()
    lu = m.splu(
        matrix, permc_spec="MMD_AT_PLUS_A", diag_pivot_thresh=0.0, options={"SymmetricMode": True}
    )
    u = np.zeros_like(f)
    u[free] = lu.solve(f[free])
    residual = np.max(np.abs(matrix @ u[free] - f[free]))
    need(residual < 1e-8 and np.min(lu.U.diagonal()) > 0, "Solve failed")
    del lu, K, matrix
    audit = check(u, xy, z, cells, zcells, f, free, fixed, 2 if half else 1)
    return dict(
        span=span,
        width=width,
        layers=layers,
        half=half,
        dofs=int(free.sum()),
        residualN=float(residual),
        **audit,
    )


def study(field):
    profile = m.profile(field)
    levels = [solve(profile, *spec) for spec in m.PLAN[:4] + ((64, 8, 4),)]
    for prev, curr in zip(levels, levels[1:]):
        curr["changePct"] = (curr["patchMeanMm"] / prev["patchMeanMm"] - 1) * 100
    full = solve(profile, 32, 4, 2, False)
    return dict(
        id="P82",
        patchMm=[2, 2],
        pressureMPa=0.25,
        loadN=1,
        setting="Standalone fixed bores, isotropic small-strain elasticity",
        quantity="Mean downward displacement of loaded patch",
        levels=levels,
        fullDomain32=full,
        designRelease="hold",
        stressStatus="hold",
    )


if __name__ == "__main__":
    print(json.dumps(study(json.load(sys.stdin)), indent=2, allow_nan=False))
