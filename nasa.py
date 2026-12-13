"""Run with the DASHlink NPZ and metadata CSV, in that order."""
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


clusters = []
for name, width in [('global', 80), ('ordered', 240), ('sorted', 240)]:
    if name == 'sorted':
        X[:, 80:] = np.sort(X[:, 80:].reshape(-1, 8, 20), axis=1).reshape(len(X), -1)
    model = ExtraTreesClassifier(n_estimators=64, min_samples_leaf=3, class_weight='balanced',
                                 random_state=seed, n_jobs=2)
    model.fit(X[train, :width], y[train])
    results[name] = {}
    for split, mask in [('test', test), ('stress', stress)]:
        pred = model.predict(X[mask, :width])
        cm = confusion_matrix(y[mask], pred, labels=range(4))
        results[name][split] = dict(matrix=cm.tolist(), **metrics(cm))
        if split == 'test':
            clusters.append(np.stack([confusion_matrix(y[mask][m], pred[m], labels=range(4))
                                      for g in results['testGroups'] for m in [groups[mask] == g]]))
    print(name, results[name], file=sys.stderr, flush=True)
k = len(results['testGroups'])
draw = np.random.default_rng(seed).integers(k, size=(2000, k))
a, b, c = [metrics(c[draw].sum(1)) for c in clusters]
results['delta95'] = {key: np.percentile(b[key]-a[key], [2.5, 97.5]).tolist() for key in a}
results['orderDelta95'] = {key: np.percentile(b[key]-c[key], [2.5, 97.5]).tolist() for key in b}
print(json.dumps(results, indent=2, allow_nan=False))
