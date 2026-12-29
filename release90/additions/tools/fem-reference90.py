"""Independent 60-digit static elasticity rerun of a local FlightTrace output.

Run in the private engineering tree using
node tools/fem90.cjs --field P82 8 1 | python3 -B tools/fem-reference90.py
The independent numerical cross-check is deliberately separate from the proof.
"""
import json
import sys
from decimal import Decimal as D, getcontext
from time import perf_counter
getcontext().prec = 60


def check(ok, why):
    if not ok:
        raise ValueError(why)


def inverse4(points):
    # Each shape function interpolates one vertex value.
    a = [[D(1), *p] + [D(i == j) for j in range(4)] for i, p in enumerate(points)]
    det = D(1)
    for i in range(4):
        pivot = max(range(i, 4), key=lambda k: abs(a[k][i]))
        if i != pivot:
            a[i], a[pivot] = a[pivot], a[i]
            det = -det
        h = a[i][i]
        check(h != 0, 'Singular element')
        det *= h
        a[i] = [v/h for v in a[i]]
        for j in range(4):
            if j != i:
                a[j] = [x-a[j][i]*v for x, v in zip(a[j], a[i])]
    check(det > 0, 'Inverted element')
    return det/D(6), [[a[j][4+i] for j in range(1, 4)] for i in range(4)]


def eliminate(a, b):
    # General dense elimination and partial pivoting instead of Cholesky.
    n = len(b)
    for i in range(n):
        p = max(range(i, n), key=lambda j: abs(a[j][i]))
        a[p], a[i] = a[i], a[p]
        b[p], b[i] = b[i], b[p]
        check(a[i][i] != 0, 'Singular stiffness')
        nonzero = [(k, a[i][k]) for k in range(i+1, n) if a[i][k]]
        for j in range(i+1, n):
            if a[j][i]:
                t = a[j][i]/a[i][i]
                for k, v in nonzero:
                    a[j][k] -= t*v
                b[j] -= t*b[i]
    for i in reversed(range(n)):
        b[i] = (b[i]-sum(a[i][j]*b[j] for j in range(i+1,n)))/a[i][i]
    return b


def evaluate(d):
    claim = d['claim']
    check(d['status'] == 'pass' and claim['format'] == 'FT-XR90/solid-bar/1', 'Invalid local field')
    raw, tets, ix, loads = json.loads(claim['mesh'])
    n = d['dofs']
    check(1 <= n <= 300 and len(raw) <= 640 and len(tets) <= 1200, 'Unsupported mesh size')
    # Reconstruct the exact binary32 coordinates from their round-trip JSON.
    pts = [[D(float(x)) for x in p] for p in raw]
    check(len(ix) == len(raw) and len(loads) == 3, 'Unsupported support conditions')
    mat = [[D(0)]*n for _ in range(n)]
    rhs = [D(0)]*n
    for i in loads:
        rhs[i] = -D(d['loadN'])/3
    # Express elasticity in terms of E and nu, in N and mm.
    e, nu = D(2080), D('0.3')
    lam, mu = e*nu/((1+nu)*(1-2*nu)), e/(2*(1+nu))
    fields = []
    for tet in tets:
        volume, shape = inverse4([pts[i] for i in tet])
        basis = [(ix[k]+a, a, shape[i]) for i,k in enumerate(tet) if ix[k] >= 0 for a in range(3)]
        fields.append(basis)
        for i,a,g in basis:
            for j,b,h in basis:
                di = sum(x*y for x,y in zip(g,h)) if a == b else D(0)
                mat[i][j] += volume*(lam*g[a]*h[b]+mu*(di+g[b]*h[a]))
    u = eliminate(mat, rhs)
    sig = []
    for basis in fields:
        grad = [[D(0)]*3 for _ in range(3)]
        for i,a,g in basis:
            for b in range(3):
                grad[a][b] += u[i]*g[b]
        tr = sum(grad[i][i] for i in range(3))
        for a,b in ((0,0),(1,1),(2,2),(0,1),(1,2),(2,0)):
            sig.append((lam*tr if a == b else D(0))+mu*(grad[a][b]+grad[b][a]))
    out = dict(id=d['id'], bands=d['bands'], loadN=d['loadN'])
    for key, values, error in [('displacementMm',u,'displacementErrorMm'),('stressMPa',sig,'stressErrorMPa')]:
        check(len(values) == len(claim[key]), 'Invalid output length')
        delta = max(abs(D(float(v))-w) for v,w in zip(claim[key],values))
        check(delta <= D(float(d[error])), 'Independent result outside '+key+' bound')
        out[key] = dict(count=len(values), maxAbsDifference=float(delta), bound=d[error])
    return out


if __name__ == '__main__':
    source = sys.stdin.buffer.read(262145)
    check(len(source) <= 262144, 'Unexpected input length')
    start = perf_counter()
    report = evaluate(json.loads(source))
    report['referenceMs'] = (perf_counter()-start)*1000
    print(json.dumps(report, allow_nan=False))
