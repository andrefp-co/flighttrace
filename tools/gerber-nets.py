# Independent reconstruction of board nets from Gerber copper and Excellon holes.
# Shares no code with the app. Reads an unpacked Gerbers ZIP and compares the copper
# islands with the netlist in project.json and the pad positions in bom.csv.
# Usage: python3 -I tools/gerber-nets.py <unpacked package directory>
# Prints one JSON line. "problems" is empty when copper, holes and netlist agree.
import sys, re, json, csv, math, itertools, os
d = sys.argv[1]
def gerber(path):
    ap, cur, pos, flashes, segs = {}, None, None, [], []
    for line in open(path):
        line = line.strip()
        m = re.match(r'%ADD(\d+)C,([\d.]+)\*%', line)
        if m: ap[int(m[1])] = float(m[2]); continue
        m = re.match(r'D(\d+)\*$', line)
        if m and int(m[1]) >= 10: cur = int(m[1]); continue
        m = re.match(r'X(-?\d+)Y(-?\d+)D0([123])\*$', line)
        if m:
            p = (int(m[1]) / 1e6, int(m[2]) / 1e6)
            if m[3] == '3': flashes.append((p, ap[cur]))
            elif m[3] == '1': segs.append((pos, p, ap[cur])); pos = p
            else: pos = p
    return flashes, segs
def seg_dist(p, a, b):
    ax, ay = a; bx, by = b; px, py = p
    dx, dy = bx - ax, by - ay
    L = dx * dx + dy * dy
    t = 0 if L == 0 else max(0, min(1, ((px - ax) * dx + (py - ay) * dy) / L))
    return math.hypot(px - ax - t * dx, py - ay - t * dy)
def ss_dist(a, b, c, e):
    # axis-aligned or general: min of endpoint distances unless they cross
    def ccw(p, q, r): return (r[1]-p[1])*(q[0]-p[0]) - (q[1]-p[1])*(r[0]-p[0])
    if a != b and c != e and ccw(a, c, e) * ccw(b, c, e) < 0 and ccw(a, b, c) * ccw(a, b, e) < 0: return 0
    return min(seg_dist(a, c, e), seg_dist(b, c, e), seg_dist(c, a, b), seg_dist(e, a, b))
prims = []  # (layer, a, b, radius)
for layer in ('F_Cu', 'B_Cu'):
    fl, sg = gerber(os.path.join(d, 'board-%s.gbr' % layer))
    prims += [(layer, p, p, w / 2) for p, w in fl] + [(layer, a, b, w / 2) for a, b, w in sg]
holes, tool = [], {}
for line in open(os.path.join(d, 'board-PTH.drl')):
    m = re.match(r'T(\d+)C([\d.]+)', line.strip())
    if m: tool[m[1]] = float(m[2])
    m = re.match(r'X([\d.]+)Y([\d.]+)', line.strip())
    if m: holes.append((float(m[1]), float(m[2])))
drill = list(tool.values())[0]
parent = list(range(len(prims)))
def find(i):
    while parent[i] != i: parent[i] = parent[parent[i]]; i = parent[i]
    return i
gap = {}
for i, j in itertools.combinations(range(len(prims)), 2):
    A, B = prims[i], prims[j]
    if A[0] != B[0]: continue
    dist = ss_dist(A[1], A[2], B[1], B[2]) - A[3] - B[3]
    if dist <= 1e-6: parent[find(i)] = find(j)
    else: gap[(i, j)] = dist
# plated holes join the layers where copper surrounds the hole on both
problems = []
for h in holes:
    touching = [i for i, P in enumerate(prims) if P[1] == P[2] and math.hypot(P[1][0]-h[0], P[1][1]-h[1]) < 1e-6]
    layers = {prims[i][0] for i in touching}
    if layers != {'F_Cu', 'B_Cu'}: problems.append('hole %s lacks a pad on %s' % (h, {'F_Cu','B_Cu'} - layers))
    for i in touching[1:]: parent[find(i)] = find(touching[0])
    ring = min(prims[i][3] for i in touching) - drill / 2 if touching else 0
    if ring < 0.3: problems.append('annular ring %.3f mm at %s' % (ring, h))
# expected nets from the netlist text and the placement in the BOM
net = json.load(open(os.path.join(d, 'project.json')))['net']
nodes = {}
for line in net.split('\n'):
    t = line.split('//')[0].split()
    if t: nodes[t[0]] = (t[1], t[2])
expected = {}
for r in csv.DictReader(open(os.path.join(d, 'bom.csv'))):
    name = 'V1' if r['Ref'] == 'J1' else r['Ref']
    x, y, rot, pitch = float(r['X1_mm']), float(r['Y1_mm']), int(r['Rotation_deg']) // 90, float(r['Pitch_mm'])
    dx, dy = [(1,0),(0,1),(-1,0),(0,-1)][rot]
    # X1,Y1 is pad 1 and the rotation points to pad 2. A diode has its cathode, the second netlist node, on pad 1.
    one, two = nodes[name][::-1] if name[0] == 'D' else nodes[name]
    if (r['Pin1'], r['Pin2']) != (one, two): problems.append('%s pins in the BOM %s do not match the netlist %s' % (r['Ref'], (r['Pin1'], r['Pin2']), (one, two)))
    expected[(round(x, 3), round(y, 3))] = one
    expected[(round(x + dx * pitch, 3), round(y + dy * pitch, 3))] = two
if len(expected) != len(holes): problems.append('%d pads expected, %d holes drilled' % (len(expected), len(holes)))
group = {}
for i, P in enumerate(prims):
    if P[1] == P[2]:
        key = (round(P[1][0], 3), round(P[1][1], 3))
        if key not in expected: problems.append('copper pad at %s is not in the parts list' % (key,)); continue
        group.setdefault(find(i), set()).add(expected[key])
for g, names in group.items():
    if len(names) > 1: problems.append('SHORT between nets %s' % sorted(names))
by_net = {}
for g, names in group.items():
    for n in names: by_net.setdefault(n, set()).add(g)
for n, gs in by_net.items():
    if len(gs) > 1: problems.append('OPEN: net %s is in %d separate copper islands' % (n, len(gs)))
for i, P in enumerate(prims):
    if find(i) not in group: problems.append('floating copper on %s near %s' % (P[0], P[1]))
clear = min([v for (i, j), v in gap.items() if find(i) != find(j)] or [float('inf')])
edge = [(float(a)/1e6, float(b)/1e6) for a, b in re.findall(r'X(-?\d+)Y(-?\d+)D0[12]', open(os.path.join(d, 'board-Edge_Cuts.gbr')).read())]
xs, ys = [p[0] for p in edge], [p[1] for p in edge]
margin = min(min(P[1][0], P[2][0]) - P[3] - min(xs) for P in prims), min(max(xs) - max(P[1][0], P[2][0]) - P[3] for P in prims), min(min(P[1][1], P[2][1]) - P[3] - min(ys) for P in prims), min(max(ys) - max(P[1][1], P[2][1]) - P[3] for P in prims)
for layer in ('F_Mask', 'B_Mask'):
    fl, _ = gerber(os.path.join(d, 'board-%s.gbr' % layer))
    if sorted(p for p, _ in fl) != sorted(holes): problems.append(layer + ' openings do not match the holes')
print(json.dumps({'case': os.path.basename(d), 'pads': len(expected), 'holes': len(holes), 'nets': len(by_net), 'copper_islands': len(group),
  'board_mm': [max(xs) - min(xs), max(ys) - min(ys)], 'min_clearance_mm': round(clear, 4), 'min_edge_margin_mm': round(min(margin), 4),
  'back_segments': sum(1 for P in prims if P[0] == 'B_Cu' and P[1] != P[2]), 'problems': problems}))
