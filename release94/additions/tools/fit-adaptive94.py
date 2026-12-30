"""Fit candidate fields for FTAdaptive94 using ordinary least squares.

This optional developer tool uses NumPy and SciPy to choose coefficients only.
Rounding, linear algebra and floating quadrature here never establish the
interval. adaptive94.js checks the rounded trial fields by construction and
computes the actual complementary and strain integrals with exact integers.
"""

import json
import sys
from pathlib import Path
import numpy as np
from numpy.polynomial.legendre import leggauss
import scipy.linalg as la


def upper(xknots, yknots, saved=None):
    """Integrate the complementary energy with a Gauss rule and a Cholesky factor of compliance."""
    b = 31.399
    assert yknots[0] == 0 and yknots[-1] == b
    L = len(yknots) - 1
    n = len(xknots) - 1
    assert 1 in xknots
    ne = xknots.index(1) - 1
    size = 2 + n * (4 * L - 2) + ne * 3
    yy = np.eye(size)
    f, t = yy[:2]
    V = yy[2 : 2 + n * (4 * L - 2)].reshape(n, -1, size)
    H = V[:, :L]
    Hp = V[:, L : 2 * L - 1]
    K = V[:, 2 * L - 1 : 3 * L - 2]
    Mid = V[:, 3 * L - 2 :]
    z = np.zeros((n, 1, size))
    ze = np.zeros((3, n, 1, size))
    for i, values in enumerate(yy[2 + n * (4 * L - 2) :].reshape(ne, 3, size)):
        ze[:, i, 0, :] = values
        ze[:, ne, 0, :] -= values
    H = np.concatenate((H, ze[0]), axis=1)
    Hp = np.concatenate((z, Hp, ze[1]), axis=1)
    K = np.concatenate((z, K, ze[2]), axis=1)
    xx, wx = leggauss(3)
    xx = (xx + 1) / 2
    wx /= 2
    yy, wy = leggauss(4)
    yy = (yy + 1) / 2
    wy /= 2
    W = np.array(
        [
            [1 - 3 / 13, -3 / 13, 0, 0, 0, 0],
            [-3 / 13, 1 - 3 / 13, 0, 0, 0, 0],
            [0, 0, 2, 0, 0, 0],
            [0, 0, 0, 2, 0, 0],
            [0, 0, 0, 0, 2, 0],
            [0, 0, 0, 0, 0, 1 - 3 / 13],
        ]
    )
    W[:3, :3] *= 12 / 1.5**3
    W[3:5, 3:5] *= 6 / (5 * 1.5)
    W[5, 5] *= 13 / 35 * 1.5
    W[:2, 5] = W[5, :2] = 3 / 13 * 6 / (5 * 1.5)
    W = la.cholesky(W * 4 / 1600)
    rows = []

    def add(w, A):
        rows.append(W @ A * np.sqrt(w))

    for j, (a, c) in enumerate(zip(yknots, yknots[1:])):
        d = c - a
        for q, wt in zip(yy, wy * d):
            y = a + d * q
            M = t + (-(y**2) / 4 if y < 1 else 0.25 - y / 2) * f
            mp = (-y / 2 if y < 1 else -0.5) * f
            mpp = (-0.5 if y < 1 else 0) * f
            h = H[:, j] + q * d * Hp[:, j]
            hp = Hp[:, j]
            h2 = 0
            A = 3 * (H[:, j + 1] - H[:, j]) - d * (2 * Hp[:, j] + Hp[:, j + 1])
            B = -2 * (H[:, j + 1] - H[:, j]) + d * (Hp[:, j] + Hp[:, j + 1])
            h += A * q * q + B * q**3
            hp = hp + (2 * A * q + 3 * B * q * q) / d
            h2 = (2 * A + 6 * B * q) / d**2
            k = (1 - q) * K[:, j] + q * K[:, j + 1] + 4 * q * (1 - q) * Mid[:, j]
            kp = (K[:, j + 1] - K[:, j] + 4 * (1 - 2 * q) * Mid[:, j]) / d
            for left, r in zip(xknots, xknots[1:] + [3]):
                for x, v in zip(left + (r - left) * xx, wx * (r - left)):
                    n0 = 0.5 if x < 1 else 0
                    e = np.array(xknots[1:])
                    p2 = np.where(x < e, 0.5 / e, 0) - 1 / 6
                    pp = np.where(x < e, p2 * x, (3 - x) / 6)
                    p = np.where(
                        x < e, (e - 3) / 4 + p2 * x * x / 2, -((3 - x) ** 2) / 12
                    )
                    add(
                        v * wt,
                        np.array(
                            [
                                p @ (h2 - 2 * kp),
                                n0 * M - p2 @ h,
                                pp @ k,
                                pp @ (h2 - kp),
                                n0 * mp + p2 @ (k - hp),
                                n0 * mpp,
                            ]
                        ),
                    )
    left = 0.0
    for x, up in [
        (0.25, 31.44),
        (0.5, 31.54),
        (0.75, 31.72),
        (0.90, 31.90),
        (1, 32.10),
    ]:
        d = up - b
        for y, v in zip(b + d * yy, wy * d):
            A = np.zeros((6, size))
            A[1] = 0.5 * (t + (0.25 - y / 2) * f)
            A[4] = -0.25 * f
            for xxv, vv in zip(left + (x - left) * xx, wx * (x - left)):
                e = np.array(xknots[1:])
                p2 = np.where(xxv < e, 0.5 / e, 0) - 1 / 6
                pp = np.where(xxv < e, p2 * xxv, (3 - xxv) / 6)
                k = ze[2, :, 0, :]
                h = ze[0, :, 0, :] + (y - b) * ze[1, :, 0, :]
                hp = ze[1, :, 0, :]
                A[1] = 0.5 * (t + (0.25 - y / 2) * f) - p2 @ h
                A[2] = pp @ k
                A[4] = -0.25 * f + p2 @ (k - hp)
                add(v * vv, A)
        left = x
    R = np.vstack(rows)
    if saved is not None:
        return np.linalg.norm(R @ np.r_[1, np.asarray(saved) / 10**6]) ** 2
    mat = R[:, 1:].T @ R[:, 1:]
    par = -la.solve(mat, R[:, 1:].T @ R[:, 0], assume_a="pos")
    coeff = np.r_[1, par]
    cost = np.linalg.norm(R @ coeff) ** 2
    print("dual trial before rounding", cost)
    return coeff[1:]


def lower(knots, edges, extra, from_y, saved=None):
    """Integrate the displacement field using the exact thickness moments and a Gauss rule."""
    origin = knots.index(from_y)
    K = knots + extra
    N = 3 * (len(knots) - 1)
    N2 = 3 * (len(K) - 1 - origin)
    size = 6 * N - 2 + 4 * N2 * (len(edges) - 1)
    EYE = np.eye(size)
    fields = np.zeros((6, N + 1, size))
    allowed = np.ones((6, N + 1), bool)
    allowed[:, -1] = False
    allowed[1:3, 0] = False
    fields[allowed] = EYE[: 6 * N - 2]
    U = np.zeros((len(edges), 4, N2 + 1, size))
    U[1:, :, 1:] = EYE[6 * N - 2 :].reshape(len(edges) - 1, 4, N2, -1)
    shape = np.linalg.inv(np.vander([0, 1 / 3, 2 / 3, 1], increasing=True))
    # dxyz=[z u_x, z u_y, w + (z²-3/16)v] where x >=a
    weights = np.array(
        [
            1200 * 3 / 16,
            1600 * 3 / 16,
            1600 * 3 / 16,
            1600 * 3 / 16,
            800 * 3 / 16,
            800,
            800,
            800 * 9 / 320,
            800 * 9 / 320,
        ]
    )
    mat = []
    work = 0
    x, w = leggauss(4)
    for i, (a, b) in enumerate(zip(K, K[1:])):
        span = b - a
        local = (
            fields[:, 3 * i : 3 * i + 4, :] if b <= 31.399 else np.zeros((6, 4, size))
        )
        for u, wt in zip((x + 1) / 2, w * span / 2):
            q = np.array([1, u, u**2, u**3]) @ shape
            p = (np.array([0, 1, 2 * u, 3 * u**2]) @ shape) / span
            A, B, C, E, F, G = q @ local
            Ap, Bp, Cp, Ep, Fp, Gp = p @ local
            if b <= 1:
                work = work + wt * (-E + (8 / 3) * F - 3 / 8 * G)
            for j, (left, r) in enumerate(zip([0] + edges, edges)):
                if j == 0 and b > 31.399:
                    continue
                shoulder = j > 0 and i >= origin
                if shoulder:
                    first = 3 * (i - origin)
                    base = U[j - 1 : j + 1, :, first : first + 4, :]
                    V = q @ base
                    Vp = p @ base
                    Xx = (V[1] - V[0]) / (r - left)
                for xval, xwt in zip(
                    left + (x + 1) * (r - left) / 2, w * (r - left) / 2
                ):
                    t = (xval - left) / (r - left)
                    x2 = xval * xval - 3
                    ux = A
                    vy = Bp + x2 * Cp
                    zz = 2 * G
                    xy = xval * (Ap + 2 * C)
                    xz = xval * (A + 2 * F)
                    yz = B + Ep + x2 * (C + Fp)
                    zx = np.zeros(size)
                    zy = Gp
                    if shoulder:
                        delta = (1 - t) * V[0] + t * V[1]
                        dy = (1 - t) * Vp[0] + t * Vp[1]
                        ux = ux + Xx[0]
                        vy = vy + dy[1]
                        zz = zz + 2 * delta[3]
                        xy = xy + dy[0] + Xx[1]
                        xz = xz + delta[0] + Xx[2]
                        yz = yz + delta[1] + dy[2]
                        zx = Xx[3]
                        zy = zy + dy[3]
                    strain = np.array([ux + vy + zz, ux, vy, zz, xy, xz, yz, zx, zy])
                    mat.append((np.sqrt(6 * weights * wt * xwt))[:, None] * strain)
    R = np.vstack(mat)
    if saved is not None:
        active = np.asarray(saved["core"])[allowed]
        extra = np.asarray(saved["flange"])[:, :, 1:].ravel()
        c = np.r_[active, extra] / 10**11
        return (work @ c) ** 2 / np.linalg.norm(R @ c) ** 2
    c = la.solve(R.T @ R, work, assume_a="pos")
    print("lower", size, c @ work)
    return fields @ c, U @ c


def fit(y, x, edges, tail):
    knots = [a / 1000 for a in y]
    dual = upper([0] + [a / 1000 for a in x], knots)
    core, flange = lower(knots, [a / 1000 for a in edges], [a / 1000 for a in tail], 25)

    def quantize(v, n):
        return np.rint(n * v).astype(np.int64).tolist()

    return dict(
        y=y,
        x=x,
        edges=edges,
        tail=tail,
        core=quantize(core, 10**11),
        flange=quantize(flange[1:], 10**11),
        dual=quantize(dual, 10**6),
    )


if __name__ == "__main__":
    file = Path(__file__).resolve().parent.parent / "adaptive94.js"
    if len(sys.argv) == 1:
        stored = [
            json.loads(line.strip().rstrip(","))
            for line in file.read_text().splitlines()
            if line.strip().startswith('{"y":')
        ]
        assert len(stored) == 3
        for field, expected in zip(
            stored,
            [
                (0.36772053509877745, 0.46693781401344553),
                (0.3701014944766394, 0.45123062317894036),
                (0.37151516360486736, 0.44434608564737615),
            ],
        ):

            def grid(key):
                return [x / 1000 for x in field[key]]

            y = grid("y")
            lo = lower(y, grid("edges"), grid("tail"), 25, field)
            hi = upper([0] + grid("x"), y, field["dual"])
            err = max(abs(lo - expected[0]), abs(hi - expected[1]))
            if not 0 < lo < hi < 1 or err > 5e-11:
                raise ValueError("Integration discrepancy")
            print(
                "Checked field", len(y) - 1, "intervals, maximum discrepancy in mm", err
            )
        sys.exit(0)
    if sys.argv[1:] != ["--refit"]:
        raise SystemExit(
            "Use no arguments for cross-checking or --refit to replace the development coefficients."
        )
    levels = [
        fit([0, 1000, 25000, 29000, 31399], [1000], [1101, 3000], [33000, 38000]),
        fit(
            [0, 1000, 25000, 27000, 29000, 30000, 31399],
            [500, 1000, 2000],
            [1101, 2000, 3000],
            [32000, 33000, 35000, 38000],
        ),
        fit(
            [
                0,
                1000,
                4000,
                8000,
                16000,
                25000,
                27000,
                29000,
                30000,
                30500,
                31000,
                31250,
                31399,
            ],
            [250, 500, 750, 900, 1000, 1250, 1500, 2000, 2500],
            [1101, 1500, 2000, 2500, 3000],
            [32000, 33000, 35000, 38000],
        ),
    ]
    before, sep, after = file.read_text().partition("// BEGIN RATIONAL TRIALS")
    assert sep and "// END RATIONAL TRIALS" in after
    suffix = after.split("// END RATIONAL TRIALS", 1)[1]
    file.write_text(
        before
        + sep
        + "\n  // prettier-ignore\n  const levels = [\n"
        + "".join("    " + json.dumps(v, separators=(",", ":")) + ",\n" for v in levels)
        + "  ]\n  // END RATIONAL TRIALS"
        + suffix
    )
