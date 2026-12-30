"""Rebuild FlightTrace 94 locally from a pinned 93 engineering archive.
No downloads. Never run this with an untrusted checkout or dependency tree.
"""
import argparse
import hashlib
import json
from pathlib import Path, PurePosixPath
import subprocess
import sys
import tempfile
import zipfile

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
ARCHIVE = '611e0a1668e247fd587ea65f6556ecbf9d473e7fe0ddc42225fcac4af919a414'


def require(valid, name):
    if not valid:
        raise ValueError(name)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def child(root, name):
    names = PurePosixPath(name)
    require(names.parts and not names.is_absolute() and '..' not in names.parts and
            ':' not in name and '\\' not in name, 'Invalid path')
    p = root / names
    require(p.resolve().is_relative_to(root.resolve()), 'Invalid path')
    return p


def patch(source, change):
    require(digest(source) == change['before'], 'Base file mismatch')
    original = source.decode()
    chunks = []
    for op in change['ops']:
        if isinstance(op, str):
            chunks.append(op)
        else:
            start, end = op
            require(0 <= start < end <= len(original), 'Invalid source range')
            chunks.append(original[start:end])
    data = ''.join(chunks).encode()
    require(digest(data) == change['after'], 'Patched file mismatch')
    return data


def inventory(dest):
    lines = []
    for file in sorted(dest.rglob('*')):
        if file.is_file() and file != dest / 'SHA256SUMS':
            lines.append(digest(file.read_bytes()) + '  ' + file.relative_to(dest).as_posix() + '\n')
    return ''.join(lines)


def build(source, output):
    cfg = json.loads((HERE / 'merge.json').read_bytes())
    require(not output.is_symlink(), 'Choose a new directory')
    source, output = source.resolve(), output.resolve()
    require(not output.exists() and not output.is_relative_to(ROOT),
            'Use an empty new path outside the checkout')
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=output.parent) as stage:
        dest = Path(stage) / 'FlightTrace-94'
        dest.mkdir(mode=0o700)
        with source.open('rb') as f:
            require(hashlib.file_digest(f, 'sha256').hexdigest() == ARCHIVE,
                    'Expected the original FlightTrace-93-Engineering.zip')
            f.seek(0)
            with zipfile.ZipFile(f) as z:
                for entry in z.infolist():
                    name = entry.filename
                    require(name.startswith('FlightTrace-93/'), 'Unexpected archive layout')
                    key = name.split('/', 1)[1]
                    if entry.is_dir() or key == 'SHA256SUMS':
                        continue
                    if key.startswith('validation93/'):
                        if not key.startswith(('validation93/portable/', 'validation93/xr93-',
                                               'validation93/verify-replay.cjs')):
                            continue
                        key = 'validation94/' + key[len('validation93/'):]
                    path = child(dest, key)
                    path.parent.mkdir(parents=True, exist_ok=True)
                    with path.open('xb') as target:
                        target.write(z.read(entry))
        for name, change in cfg['changes'].items():
            file = child(dest, name)
            file.write_bytes(patch(file.read_bytes(), change))
        for name, record in cfg['additions'].items():
            public = child(ROOT if record['shared'] else HERE / 'additions', name)
            data = public.read_bytes()
            require(digest(data) == record['sha256'], 'Checkout differs for ' + name)
            file = child(dest, name)
            file.parent.mkdir(parents=True, exist_ok=True)
            with file.open('xb') as target:
                target.write(data)
        subprocess.run(['node', 'tools/build-cold88.cjs', '--check'], cwd=dest, check=True)
        subprocess.run([sys.executable, '-B', 'tools/stamp-research.py'], cwd=dest, check=True)
        for name, expected in cfg['generated'].items():
            require(digest(child(dest, name).read_bytes()) == expected,
                    'Generated file mismatch. Check the Node version and the source inputs. ' + name)
        (dest / 'SHA256SUMS').write_text(inventory(dest), encoding='utf-8', newline='\n')
        require(not output.exists() and not output.is_symlink(), 'Destination is occupied')
        dest.rename(output)
    print('Built the local 94 engineering tree in', output)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    build(args.source, args.output)
