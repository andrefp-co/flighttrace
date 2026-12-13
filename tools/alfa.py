"""Extract ALFA HUD telemetry and separate reference times to temporary JSON."""
import csv
import hashlib
import io
import json
import sys
import zipfile

with open(sys.argv[1], 'rb') as f:
    if hashlib.file_digest(f, 'md5').hexdigest() != '792c36aef2fd1fd19a91a53e3b3dcfdf':
        raise ValueError('Expected ALFA processed.zip v1')
z = zipfile.ZipFile(sys.argv[1])
records = []
channels = ['airspeed', 'groundspeed', 'throttle', 'climb']


def rows(name):
    return csv.DictReader(io.TextIOWrapper(z.open(name)))


for folder in sorted(n for n in z.namelist() if n.endswith('/') and 'carbon' in n):
    if folder.endswith('_no_ground_truth/'):
        continue
    files = [n for n in z.namelist() if n.startswith(folder)]
    hud, = [n for n in files if n.endswith('-mavros-vfr_hud.csv')]
    samples = sorted(rows(hud), key=lambda r: int(r['%time']))
    zero = int(samples[0]['%time'])
    t = [(int(r['%time'])-zero)/1e9 for r in samples]
    signals = {c: dict(t=t, gap=0.5, v=[float(r['field.'+c]) for r in samples]) for c in channels}
    labels = [int(r['%time']) for n in files if '-failure_status-' in n
              for r in rows(n) if float(r['field.data']) != 0]
    assert bool(labels) != folder.endswith('_no_failure/')
    onset = (min(labels)-zero)/1e9 if labels else None
    seq = folder.strip('/').split('/')[-1][8:]
    records.append(dict(id=seq, group=seq[:19], onset=onset, end=t[-1], signals=signals))
assert len(records) == 46
json.dump(records, sys.stdout, allow_nan=False)
