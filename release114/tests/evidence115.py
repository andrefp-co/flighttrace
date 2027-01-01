"""XR-14. Verify the blank release evidence ledger and replay frozen XR113 tail data.

python evidence115.py SITE XR113/tail --rerun
Requires Node, NumPy and XR113/tail from the original study archive. Without
--rerun, verify the packaged matrix and plan only. No hardware is commanded.
--write creates a new blank template only, never overwrites an existing ledger.
"""
import argparse
import csv
import hashlib
import io
import math
import os
import shutil
import subprocess
import sys
import tempfile
from collections import Counter
from pathlib import Path

MODEL_FILES = ('run.cjs', 'modes.cjs', 'score.py', 'model/runway.js',
               'model/soakRunway.js', 'model/deltas.json')
MODEL = 'e1cb15a3376b995be17f225e5699b663ed47154f96c6e8a9163ea82117826662'
POLES = '0fe470baba75378ce9e56c8f5ea960558005d38e717ea2f48300baf4ab4e9c01'
PLAN = '25ffc1699906dddfffef90b2025ba17d45ccda04e5b2e1acee3331718d5b2544'


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def table(file, sha=None):
    raw = file.read_bytes()
    if sha:
        require(hashlib.sha256(raw).hexdigest() == sha, 'Different revision of ' + str(file))
    return list(csv.DictReader(io.StringIO(raw.decode('utf-8'))))


def replay(tail, expected):
    with tempfile.TemporaryDirectory() as temp:
        work = Path(temp)
        (work / 'model').mkdir()
        for name in MODEL_FILES:
            shutil.copyfile(tail / name, work / name)
        digests = [hashlib.sha256((work / f).read_bytes()).digest() for f in MODEL_FILES]
        require(hashlib.sha256(b''.join(digests)).hexdigest() == MODEL, 'XR113 source mismatch')
        with (work / 'roll.jsonl').open('wb') as log:
            subprocess.run(['node', 'run.cjs'], cwd=work, check=True, stdout=log)
        subprocess.run([sys.executable, 'score.py'], cwd=work, check=True,
                       env=dict(os.environ, OPENBLAS_NUM_THREADS='1'), stdout=subprocess.DEVNULL)
        result = table(work / 'poles.csv')
        require(len(result) == len(expected), 'Incomplete matrix')
        peak_error = 0
        for i, (a, b) in enumerate(zip(result, expected)):
            for key in ('kg', 'cgMm', 'Clb', 'Cnb', 'Cnr', 'maxRealPerS'):
                x, y = float(a.pop(key)), float(b[key])
                require(math.isfinite(x) and abs(x - y) <= 1e-9, f'Case {i} changed {key}')
                if key == 'maxRealPerS':
                    require((x >= 0) == (y >= 0), f'Case {i} changed stability class')
                    peak_error = max(peak_error, abs(x - y))
            require(a == {k: b[k] for k in a}, f'Case {i} identity or power status changed')
        print('Replayed', len(result), 'matrices. Maximum growth-rate error', peak_error)


def ledger(poles, plan):
    out = io.StringIO()
    writer = csv.writer(out, lineterminator='\n')
    writer.writerow('study_revision gate scope simulated_cases nondecaying_cases worst_real_per_s '
                    'planned_ground_points source_sha256 required_independent_evidence as_built_revision '
                    'test_utc calibration_record raw_trace_sha256 measured_status independent_reviewer '
                    'flight_release'.split())

    def row(gate, scope, evidence, cases=(), planned='', digest=''):
        summary = ['', '', '']
        if cases:
            vals = [float(r['maxRealPerS']) for r in cases]
            summary = [len(vals), sum(x >= 0 for x in vals), max(vals)]
            print(gate, summary)
        writer.writerow(['XR113', gate, scope, *summary, planned, digest, evidence,
                         '', '', '', '', '', '', 'HOLD'])

    groups = [('standard', 'original', 756), ('extended', 'extension', 432),
              ('additional', 'holdout', 864), ('humid', None, 513)]
    for name, group, count in groups:
        cases = [r for r in poles if r['finFraction'] == '1' and
                 (r['soak'] == 'True' if group is None else
                  r['soak'] == 'False' and r['group'] == group)]
        require(len(cases) == count, 'Missing full-fin cases in ' + name)
        row('lateral_' + name,
            'Frozen full-fin open-loop model at ' +
            ('55 C and 60% RH with ambient start' if group is None else '0/25/45/55 C with conditioned start'),
            'Measure lateral derivatives and control response on the identified configuration. '
            'Resolve nonnegative real parts and repeat the full analysis under independent review.',
            cases, digest=POLES)
    row('propulsion', 'Historical M105 plan in /xr/r23/c107/bench-plan.csv',
        'Reconcile plan with installed hardware. Record calibrated thrust, voltage, current, speed '
        'and temperature by case. Keep development and holdout evidence separate.',
        planned=len(plan), digest=PLAN)
    row('mass', 'Installed airframe and payload',
        'Identify each part revision. Independently measure mass, centre of gravity, inertia and control travel.')
    row('power', 'Pack, connectors, cooling and distribution',
        'Document installed ratings and verify voltage, current, thermal margins and fault isolation under load.')
    row('hil', 'XR-FC1 hardware in the loop',
        'Identify firmware and configuration hashes. Verify timing, sign, saturation, actuator faults and safe state.')
    row('height', 'Radar, LiDAR, camera and reference datum',
        'Compare synchronized live sensor logs to an independent calibrated height reference. '
        'Check shared bias, occlusion, latency, power loss and dropout.')
    row('structure', 'Wing, joints, gear, payload and propulsion attachments',
        'Record as-built clearances, inspected load paths and independently witnessed structural test results.')
    row('vibration', 'Installed airframe, propulsion and sensors',
        'Provide measured modal response, vibration records and an independent flutter review.')
    row('review', 'As-built configuration and all unresolved findings',
        'A qualified reviewer must assess all raw evidence and sign a separate disposition. '
        'This template cannot grant flight clearance.')
    return out.getvalue().encode('utf-8')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('site', type=Path)
    parser.add_argument('tail', type=Path)
    parser.add_argument('--rerun', action='store_true')
    parser.add_argument('--write', action='store_true')
    args = parser.parse_args()
    root = args.site / 'xr/r23'
    plan = table(root / 'c107/bench-plan.csv', PLAN)
    require(len(plan) == len({r['case'] for r in plan}) == 832, 'Missing or duplicate bench conditions')
    require(Counter(r['partition'] for r in plan) == {'development': 640, 'holdout': 192}, 'Plan split')
    poles = table(args.tail / 'poles.csv', POLES)
    unique = {tuple(r[k] for k in ('airC', 'soak', 'key', 'station', 'speed', 'finFraction')) for r in poles}
    require(len(poles) == len(unique) == 10260, 'Missing or duplicate stability conditions')
    if args.rerun:
        replay(args.tail, poles)
    path = root / 'c113/evidence115.csv'
    expected = ledger(poles, plan)
    if args.write:
        with path.open('xb') as stream:
            stream.write(expected)
    require(path.read_bytes() == expected, 'Release template changed. Review separately and preserve measurements.')
    print('XR-14 template verified. Hardware evidence blank. Flight HOLD.')


if __name__ == '__main__':
    main()
