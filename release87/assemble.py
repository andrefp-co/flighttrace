"""Build a private FlightTrace 87 Studio locally from two original, unmodified ZIPs.

No downloads, shell commands, background work or credential access. Use a new
output directory outside the checkout. Never add the assembled tree to Git.
"""
import argparse
import hashlib
import json
import re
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
        # Apply the experimental browser profile only after authenticating every
        # original merge. Node, ordinary editor calls and full controls retain
        # the direct kernels. The study closes over its own verified CAD load.
        if args.studies:
            props = (dest / 'r14-properties.js').read_text(encoding='utf8')
            for name in ['project']:
                key = 'function ' + name + '('
                require(props.count(key) == 1, 'Study entry point changed in ' + name)
                body = ('function ' + name + '(...args) {\n'
                        '    const scope = globalThis.FTStudy87\n'
                        '    if (!scope) return ft87' + name + '(...args)\n'
                        '    return scope.kernel("' + name + '",ft87' + name + ',args)\n'
                        '  }\n  function ft87' + name + '(')
                props = props.replace(key, body)
            store('r14-properties.js', props.encode())
            # Match the augmented-matrix helper only in the pinned dynamics
            # source. Unknown shapes keep the original direct solver.
            dynamics = (dest / 'r14-dynamics.js').read_text(encoding='utf8')
            solver = re.compile(
                r'function\s+(\w+)\s*\(\s*(\w+)\s*,\s*(\w+)\s*\)\s*\{\s*'
                r'(?:const|let)\s+\w+\s*=\s*\2\.map\(\s*\(\s*(\w+)\s*,\s*(\w+)\s*\)'
                r'\s*=>\s*\[\s*\.\.\.\4\s*,\s*\3\[\5\]\s*\]')
            matches = list(solver.finditer(dynamics))
            if len(matches) == 1:
                m = matches[0]
                linear_header = dynamics[m.start():m.start(1)] + 'ft87Linear'
                wrapper = ('function ' + m[1] + '(a,b) {\n'
                           '    const scope = globalThis.FTStudy87\n'
                           '    if (!scope) return ft87Linear(a,b)\n'
                           '    return scope.kernel("solve",ft87Linear,[a,b])\n'
                           '  }\n  ')
                store('r14-dynamics.js', (dynamics[:m.start()] + wrapper +
                      linear_header + dynamics[m.end(1):]).encode())
            else:
                print('Study assembly retained the direct solver. Check solver structure before timing.')
            store('section87.js', (dest / 'section87.js').read_bytes() +
                  b'\nif (typeof window !== "undefined") {\n' +
                  (HERE / 'study87.js').read_bytes() + b'\n}\n')
            ui = (dest / 'r14-studio.js').read_text(encoding='utf8')
            eager = 'update87()\n'
            prompt = "if(!rev87 || rev87.revision!==revision) return '<p>Reopen the current revision to refresh Continuum.</p>'"
            require(ui.count(eager) == 2 and ui.count(prompt) == 1, 'Review entry points changed')
            ui = ui.replace(eager, 'rev87=undefined\n').replace(prompt,
                'if(!rev87 || rev87.revision!==revision) update87()')
            ui = ui.replace('What changed in this revision?', 'What changed since the last review?')
            store('r14-studio.js', ui.encode())
        # Bind the original validated solver identity to the actual shared
        # sources. A revised section implementation needs a distinct stamp.
        stamp = hashlib.sha256((dest / 'continuum-build.js').read_bytes())
        for name in ['section87.js','revision87.js','r14-properties.js','r14-studio.js','r14-dynamics.js']:
            stamp.update(hashlib.sha256((dest / name).read_bytes()).digest())
        store('continuum-build.js', f"globalThis.ContinuumBuild='{stamp.hexdigest()}'\n".encode())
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
    parser.add_argument('--studies', action='store_true',
                        help='Opt into the experimental browser API and defer the review until opened.')
    build(parser.parse_args())

