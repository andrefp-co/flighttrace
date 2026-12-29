"""Developer sensitivity and verification checks. Run manually on a cool host.
node tools/fem90.cjs --field P82 8 1 | python3 -B tools/mesh-study91.py
"""

import mesh91 as m
import json, sys, copy, platform
import numpy as np, scipy


def delta(a, b):
    return {k: 100 * abs(a[k] / b[k] - 1) for k in m.BUDGET}


def fail(fn):
    try:
        fn()
    except (ValueError, ArithmeticError, RuntimeError):
        return
    raise AssertionError("Invalid calculation unexpectedly accepted")


def checks(r):
    assert r["status"] == "pass" and r["bands"] == 8 and r["id"] == "P82"
    p = m.profile(r)
    wrong = copy.deepcopy(r)
    wrong["loadN"] = 3
    fail(lambda: m.profile(wrong))
    wrong = copy.deepcopy(r)
    wrong["volumeMm3"] += 1
    fail(lambda: m.solve(m.profile(wrong), 16, 2, 1))
    wrong = copy.deepcopy(r)
    n, t, ix, f = json.loads(wrong["claim"]["mesh"])
    n[ix.index(f[0] - 2)][1] += 0.01
    wrong["claim"]["mesh"] = json.dumps([n, t, ix, f])
    fail(lambda: m.profile(wrong))
    # Test unconstrained affine strain and rigid motions on the actual solid.
    xy, z, cells, zcells, det, jac, fixed, load = m.geometry(*p, 16, 2, 1)
    K = m.assemble(xy, z, cells, zcells, det, jac)
    xyz = np.vstack([np.repeat(xy.T, len(z), axis=1), np.tile(z, len(xy))])
    strain = np.array([[0.002, -0.001, 0.0002], [-0.001, -0.003, 0.0001], [0.0002, 0.0001, 0.0018]])
    rigid = np.array([[0.0, 0.03, -0.001], [-0.03, 0.0, -0.02], [0.001, 0.02, 0.0]])

    def flat(tensor):
        return (tensor @ xyz + np.array([[1.0], [2.0], [3.0]])).ravel()

    v = flat(strain)
    exact = (1200.0 * np.trace(strain) ** 2 + 1600.0 * np.sum(strain * strain)) * p[1] / 2
    error = abs((v @ (K @ v)) / exact - 1)
    force = np.max(np.abs(K @ flat(rigid)))
    assert error < 1e-7 and force < 1e-8
    # Verify the independent checker rejects an altered field with fixed walls.
    free = np.ones((3, len(xy), len(z)), bool)
    free[:, fixed] = False
    free[1, xy[:, 1] == 0] = False
    f = np.zeros_like(free, dtype=float)
    f[2, load, -1] = -1 / 6
    u = np.zeros_like(f)
    u[free] = m.splu(K[free.ravel()][:, free.ravel()].tocsc()).solve(f[free])
    m.audit(xy, z, cells, zcells, fixed, load, u, True)
    u[2, load[1], -1] += 0.000001
    fail(lambda: m.audit(xy, z, cells, zcells, fixed, load, u, True))
    return {
        "affineEnergyRelativeError": float(error),
        "rigidMotionResidualN": float(force),
        "held": [
            "wrong load",
            "wrong volume",
            "wrong load position",
            "1 nm displacement perturbation",
        ],
    }


def main(r):
    results = {
        "host": platform.system() + " " + platform.machine(),
        "python": platform.python_version(),
        "numpy": np.__version__,
        "scipy": scipy.__version__,
        "checks": checks(r),
    }
    candidate = m.review(r)
    assert candidate["status"] == "pass"
    levels = candidate["levels"]
    results["candidate"] = candidate
    profile = m.profile(r)
    # Remove the symmetry constraint and remesh the entire bar independently.
    full = m.solve(profile, 32, 4, 2, False)
    comparison = delta(full, levels[2])
    assert max(comparison.values()) < 0.5
    results["fullDomain32"] = {"result": full, "differencePct": comparison}
    # Only Z refinement with the same in-plane grid, then joint refinement.
    extra = []
    for shape in [(48, 6, 2), (48, 6, 4), (64, 8, 4)]:
        case = m.solve(profile, *shape)
        diff = delta(case, levels[-1])
        assert all(diff[k] < m.BUDGET[k] for k in m.BUDGET)
        extra.append({"result": case, "differencePct": diff})
    results["furtherChecks"] = extra
    print(json.dumps(results, indent=2, allow_nan=False))


if __name__ == "__main__":
    main(json.load(sys.stdin))
