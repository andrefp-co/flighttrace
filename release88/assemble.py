"""Assemble FlightTrace 88 in a new private folder outside this checkout.

Use an unmodified 87 site source directory or the original 87 engineering ZIP.
Reads local files only. Runs the pinned Node seed builder and Python stamp tool.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import subprocess
import sys
import tempfile
import zipfile

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
SKIP = {'.git', 'node_modules', 'validation87', 'validation88', '__pycache__', '.DS_Store'}
FILES = ('r14-mesh.js', 'r14-properties.js', 'studio.js', 'r14-pilot.js',
         'r14-cadview.js', 'r14-world.js', 'r14-lab.js', 'r14-studio.js')
SHARED = ('section87.js', 'tests/section87.test.cjs', 'geometry88.js', 'tests/geometry88.test.cjs')
ADDITIONS = ('tools/build-cold88.cjs', 'tools/cold88.cjs', 'tools/measure88.cjs', 'tests/cold88.test.cjs',
             'tools/check-display88.py', 'tools/pressure88.py', 'compiler/test_pressure88.py',
             'tests/xr-geometry88.test.cjs', 'docs/GEOMETRY-88.md', 'docs/COLD-88.md')


def require(ok, message):
    if not ok:
        raise ValueError(message)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def child(root, name):
    path = PurePosixPath(name)
    require(path.parts and path.as_posix() == name and not path.is_absolute()
            and not {'..', '.git'}.intersection(path.parts)
            and not any(c in name for c in ('\\', ':', '\n', '\r', '\x00')), 'Invalid relative path')
    file = root.joinpath(*path.parts)
    require(file.resolve().is_relative_to(root.resolve()), 'Unsafe path')
    return file


def ignored(name):
    return name == 'SHA256SUMS' or bool(SKIP.intersection(PurePosixPath(name).parts))


def files(root):
    for path in root.iterdir():
        if path.name in SKIP:
            continue
        require(not path.is_symlink(), 'Unexpected symlink in source tree')
        if path.is_dir():
            yield from files(path)
        else:
            require(path.is_file(), 'Unexpected special file in source tree')
            yield path


def inventory(root):
    lines = []
    for p in sorted(files(root)):
        name = p.relative_to(root).as_posix()
        if not ignored(name):
            child(root, name)
            lines.append(digest(p.read_bytes()) + '  ' + name + '\n')
    return ''.join(lines).encode()


def store(root, name, data):
    file = child(root, name)
    file.parent.mkdir(parents=True, exist_ok=True)
    file.write_bytes(data)


def copy_source(source, dest, manifest):
    if source.is_dir():
        for path in files(source):
            name = path.relative_to(source).as_posix()
            if not ignored(name):
                store(dest, name, path.read_bytes())
        version = digest(inventory(dest))
        require(version in manifest['trees'], 'Unrecognized 87 source tree. Use a clean, supported build.')
        return manifest['trees'][version]
    with source.open('rb') as file:
        require(hashlib.file_digest(file, 'sha256').hexdigest() == manifest['archive'],
                'Wrong ZIP. Use the original FlightTrace-87-Engineering.zip.')
        file.seek(0)
        with zipfile.ZipFile(file) as archive:
            for item in archive.infolist():
                if item.is_dir():
                    continue
                require(item.filename.startswith('FlightTrace-87/'), 'Unexpected archive layout')
                name = item.filename.removeprefix('FlightTrace-87/')
                if not ignored(name):
                    store(dest, name, archive.read(item))
    require(manifest['trees'].get(digest(inventory(dest))) == 'engineering', 'Wrong archive contents')
    return 'engineering'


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


def build(source, output):
    cfg = json.loads((HERE / 'merge.json').read_bytes())
    require(not output.is_symlink(), 'Invalid output')
    source, output = source.resolve(), output.resolve()
    require(not output.exists(), 'Choose a new output directory.')
    require(not output.is_relative_to(ROOT) and not output.is_relative_to(source),
            'Write private builds outside the checkout and source tree.')
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=output.parent) as scratch:
        dest = Path(scratch) / 'FlightTrace-88'
        dest.mkdir(mode=0o700)
        profile = copy_source(source, dest, cfg)
        for name in FILES:
            store(dest, name, patch((dest / name).read_bytes(), cfg['changes'][name]))
        for name in SHARED + ADDITIONS:
            data = child(ROOT if name in SHARED else HERE / 'additions', name).read_bytes()
            require(digest(data) == cfg['public'][name], 'Public file mismatch for ' + name)
            store(dest, name, data)

        for name in ('index.html', 'hub.html'):
            page = (dest / name).read_bytes()
            updated = page.replace(b'FlightTrace 87', b'FlightTrace 88').replace(b'FLIGHTTRACE 87', b'FLIGHTTRACE 88')
            require(updated != page, 'Missing version label in ' + name)
            store(dest, name, updated)
        # Pages emits its own hashed list. The offline source server still
        # needs the eight linked Hub dependencies and a distinct cache key.
        worker = (dest / 'desktop-worker.js').read_bytes()
        worker = worker.replace(b"prefix + '87-continuum-' + version", b"prefix + version")
        require(worker.count(b'const cacheName = prefix + version') == 1, 'Unexpected cache name')
        worker = worker.replace(b'const cacheName = prefix + version',
                                b'const cacheName = prefix + "88-continuum-" + version')
        if b'continuum-ui.css' not in worker:
            assets = (b'continuum-ui.css continuum-ui.js continuum-manual.js lift-path.js '
                      b'flight-power.js power-review.js power-desk.js power-desk.css')
            require(worker.count(b'const sourceFiles = `') == 1, 'Unexpected offline manifest')
            worker = worker.replace(b'const sourceFiles = `', b'const sourceFiles = `\n  ' + assets)
        store(dest, 'desktop-worker.js', worker)
        server = (dest / 'api/studio.cjs').read_bytes()
        private = b"file === '/data/article-14-source.zip' ||"
        binary = b"  glb: 'model/gltf-binary',"
        require(server.count(private)==1 and server.count(binary)==1, 'Missing local asset gate')
        server = server.replace(private, private + b" file === '/data/xr88.bin' ||")
        server = server.replace(binary, binary + b"\n  bin: 'application/octet-stream',")
        needle = b"'xr87.js','r14-studio.js'"
        require(server.count(needle) == 1, 'Unexpected script list')
        store(dest, 'api/studio.cjs', server.replace(needle, b"'xr87.js','geometry88.js','r14-studio.js'"))
        stamp = (dest / 'tools/stamp-research.py').read_bytes()
        require(stamp.count(b"'section87.js'") == 1, 'Unexpected build identity list')
        store(dest, 'tools/stamp-research.py',
              stamp.replace(b"'section87.js'", b"'section87.js','geometry88.js'"))

        # Run only the pinned builder, once, in this authenticated private tree.
        env = {key: os.environ[key] for key in ('PATH', 'SystemRoot') if key in os.environ}
        subprocess.run(['node', 'tools/build-cold88.cjs', '--write'], cwd=dest, env=env, check=True)
        require(digest((dest / 'r14-properties.js').read_bytes()) == cfg['seeded'],
                'Generated XR seed differs from the reference. Check the Node version and source data.')
        subprocess.run([sys.executable, '-I', '-B', 'tools/stamp-research.py'], cwd=dest, env=env, check=True)
        store(dest, 'SHA256SUMS', inventory(dest))
        require(not output.exists() and not output.is_symlink(), 'Output already exists')
        dest.rename(output)
    print(f'Assembled FlightTrace 88 from the 87 {profile} profile in {output}.')


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('source', type=Path, help='87 source root or FlightTrace-87-Engineering.zip')
    cli.add_argument('output', type=Path, help='New directory outside the public checkout')
    args = cli.parse_args()
    build(args.source, args.output)
