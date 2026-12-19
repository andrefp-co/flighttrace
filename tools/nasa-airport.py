"""DASHlink extension. Run with the same pinned NPZ and CSV as tools/nasa.py."""
import hashlib
import json
import sys
import zipfile

import numpy as np
import pandas as pd
from sklearn.ensemble import ExtraTreesClassifier
from sklearn.metrics import confusion_matrix

seed = 7319
archive, metadata = sys.argv[1:]
for path, digest in [(archive, 'c5807fe88e34b838e669d385e50e967c14032c0843c8b3cf915642480393d6a2'),
                     (metadata, 'aa464d2badc19553cea0cda419cb2c31277f9520728ace13a6278714b37bdc2e')]:
    with open(path, 'rb') as f:
        if hashlib.file_digest(f, 'sha256').hexdigest() != digest:
            raise ValueError('Unexpected input ' + path)
df = pd.read_csv(metadata)
groups = df.flight_record.astype(str).str[:3].astype(int).to_numpy()
y = np.load(archive)['label'].astype(int)
assert df.flight_record.is_unique and np.array_equal(df.data_instance, np.arange(len(y)))
assert np.array_equal(y, df.label)
stress = groups == 657
test = groups % 5 == 0
train = ~(stress | test)
features = []
with zipfile.ZipFile(archive).open('data.npy') as f:
    assert np.lib.format.read_magic(f) == (1, 0)
    shape, order, dtype = np.lib.format.read_array_header_1_0(f)
    assert shape == (len(y), 160, 20) and not order
    for offset in range(0, len(y), 512):
        x = np.frombuffer(f.read(512*3200*dtype.itemsize), dtype).reshape(-1, 160, 20)
        assert np.isfinite(x).all()
        bins = x.reshape(-1, 8, 20, 20).mean(axis=2).reshape(len(x), -1)
        features.append(np.hstack([x.mean(1), x.std(1), x.min(1), x.max(1), bins]).astype('f'))
X = np.vstack(features)
results = {'train': np.bincount(y[train]).tolist(), 'testGroups': np.unique(groups[test]).tolist()}
print(results, file=sys.stderr, flush=True)


def metrics(cm):
    support = cm.sum(-1)
    tp = np.diagonal(cm, axis1=-2, axis2=-1)
    return dict(accuracy=tp.sum(-1)/support.sum(-1), balanced=(tp/support).mean(-1),
                macroF1=(2*tp/(support+cm.sum(-2))).mean(-1))


# Follow-up exploratory analysis. Use only the two busiest arrivals in the
# training data to define the site holdout. Keep prefix and site disjoint.
site = df.arrival_airport
picked = site[train].value_counts().index[:2].tolist()
assert picked == ['KMSP', 'KDTW']
selected = site.isin(picked).to_numpy()
target = test & selected
outside = train & ~selected
assert not set(site[target]).intersection(site[outside])
assert not set(groups[target]).intersection(groups[outside])
rng = np.random.default_rng(seed)
matched = np.zeros(len(y), dtype=bool)
for c in range(4):
    pool = np.flatnonzero(train & (y == c))
    n = int(np.sum(outside & (y == c)))
    matched[rng.choice(pool, size=n, replace=False)] = True
assert np.array_equal(np.bincount(y[matched]), np.bincount(y[outside]))
results.update({
    'sites': picked,
    'testArrivalsSeenInTrain': int(site[test].isin(site[train]).sum()),
    'totalTest': int(test.sum()),
    'stressArrivalsSeenInTrain': int(site[stress].isin(site[train]).sum()),
    'totalStress': int(stress.sum()),
    'targetSupport': np.bincount(y[target]).tolist(),
    'seeds': [seed],
})
for key, include in [('excluded', outside), ('matched', matched), ('full', train)]:
    model = ExtraTreesClassifier(n_estimators=64, min_samples_leaf=3,
                                 class_weight='balanced', random_state=seed, n_jobs=2)
    model.fit(X[include], y[include])
    results[key] = {'trainingCounts': np.bincount(y[include]).tolist(),
                    'siteWindowsInTrain': int(np.sum(include & selected))}
    for code in ['combined', *picked]:
        mask = target if code == 'combined' else target & (site == code).to_numpy()
        pred = model.predict(X[mask])
        cm = confusion_matrix(y[mask], pred, labels=range(4))
        results[key][code] = dict(matrix=cm.tolist(), **metrics(cm))
    print(key, results[key]['combined'], file=sys.stderr, flush=True)
print(json.dumps(results, indent=2, allow_nan=False))
