"""Build a private FlightTrace 87 Studio locally from two original, unmodified ZIPs.

No downloads, shell commands, background work or credential access. Use a new
output directory outside the checkout. Never add the assembled tree to Git.
"""
import argparse
import hashlib
import json
import tempfile
import zipfile
from pathlib import Path, PurePosixPath

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent


def require(ok, message):
    if not ok:
        raise ValueError(message)


def child(root, name):
    path = PurePosixPath(name)
    require(name and not path.is_absolute() and not set(path.parts) & {'..', '.git'}
            and '\\' not in name and ':' not in name, 'Invalid relative file')
    dest = root.joinpath(*path.parts)
    require(dest.resolve().is_relative_to(root.resolve()), 'Invalid destination')
    return dest


def build(args):
    config = json.loads((HERE / 'merge.json').read_text(encoding='utf8'))
    output = args.output.resolve()
    require(not output.exists(), 'Choose a new output directory.')
    require(not output.is_relative_to(ROOT), 'Write private builds outside this checkout.')
    for i, path in enumerate([args.studio, args.continuum]):
        with path.open('rb') as f:
            require(hashlib.file_digest(f, 'sha256').hexdigest() == config['sha256'][i],
                    f'Wrong input version for {path.name}')
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=output.parent) as scratch, zipfile.ZipFile(args.studio) as base, zipfile.ZipFile(args.continuum) as ext:
        dest = Path(scratch) / 'FlightTrace-87'
        dest.mkdir()
        def store(name, data):
            file = child(dest, name)
            file.parent.mkdir(parents=True, exist_ok=True)
            file.write_bytes(data)

        def original(index, name):
            archive = [base, ext][index]
            key = config['roots'][index] + '/' + name
            return archive.read(key) if key in archive.NameToInfo else b''

        for entry in base.infolist():
            if not entry.is_dir():
                store(entry.filename.split('/', 1)[1], base.read(entry))
        for name in config['copyFromContinuum']:
            store(name, original(1, name))
        for name in config['new']:
            store(name, child(HERE / 'new', name).read_bytes())
        for name in config['shared']:
            store(name, child(ROOT, name).read_bytes())
        # Instructions contain original 87 additions plus [input, start, end]
        # slices of the two local sources. Reuse the original line endings.
        for name, entry in config['changes'].items():
            sources = [original(i, name).decode().splitlines(True) for i in range(2)]
            lines = []
            for op in entry['lines']:
                if isinstance(op, dict):
                    lines.extend(op['add'])
                else:
                    i, a, b = op
                    lines.extend(sources[i][a:b])
            data = ''.join(lines).encode()
            require(hashlib.sha256(data).hexdigest() == entry['sha256'], 'Merge failed for ' + name)
            store(name, data)
        for name in ['README.md','START-HERE.md']:
            store(name, (HERE / 'START.md').read_bytes() + b'\n\n---\n\n' + original(0, name))
        store('docs/FLIGHTTRACE-87.md', (ROOT / 'docs/FLIGHTTRACE-87.md').read_bytes())
        store('docs/timings87.json', (ROOT / 'docs/timings87.json').read_bytes())
        hashes = []
        for p in sorted(dest.rglob('*')):
            if p.is_file() and p != dest/'SHA256SUMS':
                hashes.append(hashlib.sha256(p.read_bytes()).hexdigest() + '  ' + p.relative_to(dest).as_posix())
        store('SHA256SUMS', ('\n'.join(hashes)+'\n').encode())
        require(not output.exists(), 'Output already exists.')
        dest.rename(output)
        print(f'Assembled {len(hashes)} files into {output}. Run node api/studio.cjs --offline from there.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('studio', type=Path, help='SWORT-86.6-Engineering.zip')
    parser.add_argument('continuum', type=Path, help='FlightTrace-86.5-Continuum-Private.zip')
    parser.add_argument('output', type=Path)
    build(parser.parse_args())

