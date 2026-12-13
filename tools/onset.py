"""Cross-fitted, retrospective ALFA onset ranker. No file time or ID features."""
import sys
import json
import numpy as np
from sklearn.ensemble import ExtraTreesClassifier

mode = sys.argv[3] if len(sys.argv)>3 else "parent"
assert mode in ("day", "motion", "parent", "compact")
data = json.load(open(sys.argv[1]))
report = json.load(open(sys.argv[2]))
records = report['records']
assert [d['id'] for d in data] == [d['id'] for d in records]
offset = np.array([-4, -2, -1, 0, 1, 2, 4])
features, targets, groups, grids = [], [], [], []
for d, r in zip(data, records):
    grid = np.arange(4, d['end']-4, .25)
    times = grid[:, None] + offset
    samples = np.stack([np.interp(times, s['t'], s['v']) for s in d['signals'].values()], axis=2)
    if mode == "motion":
        samples = samples[:, :, [0, 1, 3]]
    delta = np.diff(samples, axis=1)
    features.append(np.concatenate([samples, delta], axis=1).reshape(len(grid), -1))
    targets.append(abs(grid-d['onset']) <= 1 if d['onset'] is not None else np.zeros(len(grid), bool))
    groups.extend([d['group'][:10 if mode == 'day' else 19]]*len(grid))
    grids.append(grid)
    r['trace'] = [[round(t, 5) for t in d['signals']['airspeed']['t']]] + [
        [round(v, 4) for v in s['v']] for s in d['signals'].values()]

X, y, groups = np.vstack(features), np.concatenate(targets), np.array(groups)
scores = np.zeros(len(y))
def classifier():
    compact = mode == 'compact'
    return ExtraTreesClassifier(n_estimators=16 if compact else 64, max_depth=10 if compact else None,
                                min_samples_leaf=3, class_weight='balanced', random_state=7319)


if mode == 'parent':
    model = classifier().fit(X, y)
    trees = []
    for estimator in model.estimators_:
        t = estimator.tree_
        trees.append([[int(t.feature[i]), float(t.threshold[i]), int(t.children_right[i])]
                      if t.feature[i] >= 0 else [float(t.value[i, 0, 1])]
                      for i in range(t.node_count)])
    with open('data/model.js', 'w') as f:
        f.write('const onsetModel = '+json.dumps(trees, separators=(',', ':'))+'\n')
    print(model.predict_proba(X[:5])[:, 1], file=sys.stderr)

for g in np.unique(groups):
    test = groups == g
    clf = classifier()
    clf.fit(X[~test], y[~test])
    scores[test] = clf.predict_proba(X[test])[:, 1]

rng = np.random.default_rng(7319)
for r, grid in zip(records, grids):
    s, scores = scores[:len(grid)], scores[len(grid):]
    r['learned'] = []
    for i in np.argsort(-s, kind='stable'):
        if all(abs(grid[i]-p) >= 2 for p in r['learned']):
            r['learned'].append(float(grid[i]))
        if len(r['learned']) == 3:
            break
assert not len(scores)
events = [r for r in records if r['onset'] is not None]


def hit(r, key, shift=0):
    return int(min(abs(t-r['onset']+shift) for t in r[key]) <= 2)


parents = sorted(set(r['group'] for r in events))
draw = rng.integers(len(parents), size=(2000, len(parents)))
totals = report['totals']
totals['learned'] = dict(hits=sum(hit(r, 'learned') for r in events),
                         placebo=sum(hit(r, 'learned', 30) for r in events),
                         controls=len(records)-len(events))
for key in ['picks', 'prior']:
    counts = np.array([[sum(hit(r, 'learned')-hit(r, key) for r in events if r['group']==g),
                        sum(r['group']==g for r in events)] for g in parents])
    num, den = counts[draw].sum(1).T
    totals['learned'][key+'95'] = np.percentile(num/den, [2.5, 97.5]).tolist()
print(json.dumps(totals), file=sys.stderr)
print('const alfa = '+json.dumps(report, separators=(',', ':'), allow_nan=False))
