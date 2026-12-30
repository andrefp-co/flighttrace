"""Cross-check the *field* integrals with independent SymPy rational polynomials.

Geometry pin and support checks run in mesh-bound92.js. Pipe its JSON report here.
"""

import json
import sys

import sympy as sp

x, y, z = sp.symbols("x y z")
Q = sp.Rational
end = Q(321, 10)
b = Q(31399, 1000)
a = Q(3, 4)


def integrate(p, *regions):
    """Coefficients and definite integral in QQ, independent of the Node implementation."""
    p = sp.Poly(p, *(axis for axis, *_ in regions), domain="QQ")
    for axis, lo, hi in regions:
        integral = p.integrate(axis)
        p = integral.eval(axis, hi) - integral.eval(axis, lo)
    return p


def lower():
    beta = Q(27, 100)
    d, e = Q(139, 5), Q(156, 5)
    # Derive center and outer shapes from continuous w, w' with both zero at b.
    p = b / 4 + 1 / (12 * b)
    outside = y * (1 + y * y) / 12 - p * y * y / 2
    outside -= outside.subs(y, b)
    inside = y**4 / 48 + (Q(1, 4) - p) * y**2 / 2
    inside += outside.subs(y, 1) - inside.subs(y, 1)
    energy = 0
    for lo, hi in [(0, 1), (1, d), (d, e), (e, b)]:
        w = inside if hi == 1 else outside
        normal = w.diff(y, 2)
        axial = beta * ((b - y) / (b - d) if lo >= d else 1)
        zz = Q(3, 7) * (((b - y) / (b - e) if lo >= e else 1) - axial)
        v = sp.Matrix(
            [
                -z * x * axial * normal,
                z * w.diff(y),
                normal * (axial * (x**2 - 3) - zz * (z**2 - Q(3, 16))) / 2 - w,
            ]
        )
        if lo == 0:
            work = integrate(-v[2].subs(z, a), (x, 0, 1), (y, 0, 1))
        else:
            assert all(sp.expand(t) == 0 for t in v.subs(y, lo) - last)
        last = v.subs(y, hi)
        J = v.jacobian((x, y, z))
        eps = (J + J.T) / 2
        density = 1600 * sum(i**2 for i in eps) + 1200 * sp.trace(eps) ** 2
        energy += 4 * integrate(density, (x, 0, 3), (y, lo, hi), (z, -a, a))
    assert all(sp.expand(t) == 0 for t in last)
    return work**2 / energy


def upper():
    # Independent component construction and complementary density.
    t = (z + a) / (2 * a)
    g = t**2 * (3 - 2 * t)
    p = Q(83, 10)
    d = Q(144, 5)
    r = (b - y) / (b - d)
    M = p + Q(1, 4) - y / 2
    blend = r**2 * ((3 - 2 * r) * M.subs(y, d) - (b - d) * (1 - r) / 2 - Q(45, 2) * (1 - r) ** 2)
    assert sp.expand(blend.subs(y, d) - M.subs(y, d)) == 0
    assert blend.diff(y).subs(y, d) == -Q(1, 2)
    assert blend.subs(y, b) == blend.diff(y).subs(y, b) == 0
    energy = 0
    for left, right, n, P in [(0, 1, Q(1, 2), x / 3), (1, 3, 0, (3 - x) / 6)]:
        for lo, hi in [(0, 1), (1, d), (d, b), (b, end)]:
            moment = p - y**2 / 4 if hi == 1 else M
            H = moment if hi <= d else blend if hi == b else sp.S.Zero
            yy = g.diff(z, 2) * (n * moment - P.diff(x) * H)
            zz = g * n * moment.diff(y, 2)
            xy = g.diff(z, 2) * P * H.diff(y) / 2
            xz = -g.diff(z) * P * H.diff(y, 2) / 2
            yz = -g.diff(z) * (n * moment.diff(y) - P.diff(x) * H.diff(y) / 2)
            sigma = sp.Matrix([[0, xy, xz], [xy, yy, yz], [xz, yz, zz]])
            for i in range(3):
                assert sp.expand(sum(sigma[i, j].diff(u) for j, u in enumerate((x, y, z)))) == 0
            assert zz.subs(z, a) == (-Q(1, 4) if hi == 1 and left == 0 else 0)
            # Isotropic compliance written as (1+nu)/E times Frobenius
            # square minus nu/E times trace squared.
            density = (13 * sum(t**2 for t in sigma) - 3 * sp.trace(sigma) ** 2) / 20800
            if hi == end and left == 0:
                # Integrate the retained step envelope directly from b.
                u = 0
                for xi, yi in [(25, 3144), (50, 3154), (75, 3172), (90, 3190), (100, 3210)]:
                    energy += 4 * integrate(
                        density, (x, u, Q(xi, 100)), (y, b, Q(yi, 100)), (z, -a, a)
                    )
                    u = Q(xi, 100)
            else:
                energy += 4 * integrate(density, (x, left, right), (y, lo, hi), (z, -a, a))
    return energy


if __name__ == "__main__":
    l, u = lower(), upper()
    report = json.load(sys.stdin)
    if (
        report["status"] != "pass"
        or report["lowerExact"] != str(l)
        or report["upperExact"] != str(u)
        or report["lowerMillionths"] != int(sp.floor(10**6 * l))
        or report["upperMillionths"] != int(sp.ceiling(10**6 * u))
    ):
        raise ValueError("Symbolic field integrals disagree")
    print("Field fractions matched exactly", str(l), str(u))
