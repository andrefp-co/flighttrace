"""Build deterministic desktop candidates from the same reviewed file list as Pages."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
import zipfile

here = Path(__file__).resolve().parent
root = here.parent


def manifest_files():
    names = json.loads((root / 'tools/public-assets.json').read_text(encoding='utf8'))
    if not isinstance(names, list) or not names or len(names) != len(set(names)):
        raise ValueError('Invalid public manifest')
    for name in names:
        if not re.fullmatch(r'[A-Za-z0-9_][A-Za-z0-9_.-]*(/[A-Za-z0-9_][A-Za-z0-9_.-]*)*', name):
            raise ValueError('Unsafe public path')
        source = root.joinpath(*name.split('/'))
        if (not source.is_file() or source.resolve(strict=True) != source or
                any(t.is_symlink() for t in (source, *source.parents) if t != root)):
            raise ValueError('Missing or unsafe public file ' + name)
        yield name, source


def add(z, name, data, mode=0o644):
    info = zipfile.ZipInfo(name, (2026, 1, 1, 0, 0, 0))
    info.create_system = 3
    info.external_attr = (0o100000 | mode) << 16
    info.compress_type = zipfile.ZIP_DEFLATED
    z.writestr(info, data)


def web():
    members = list(manifest_files())
    # Replace the destination atomically. Never write through a dangling link.
    with tempfile.TemporaryDirectory(dir=here) as tmp:
        staged = Path(tmp) / 'web.zip'
        with zipfile.ZipFile(staged, 'w') as archive:
            for name, source in members:
                add(archive, name, source.read_bytes())
        os.replace(staged, here / 'web.zip')


def build():
    out = Path(os.environ.get('FT_OUT',here/'out')).resolve()
    out.mkdir(exist_ok=True)
    goroot = Path(subprocess.check_output(['go','env','GOROOT'],text=True).strip())
    with tempfile.TemporaryDirectory(dir=out) as tmp:
        for system in ['linux','windows']:
            name = 'flighttrace' + ('.exe' if system == 'windows' else '')
            target = Path(tmp) / name
            subprocess.run(['go','build','-trimpath','-buildvcs=false','-ldflags=-s -w',
                            '-o',str(target),'main.go'], cwd=here, check=True,
                           env=dict(os.environ,CGO_ENABLED='0',GOOS=system,GOARCH='amd64'))
            path = out / ('FlightTrace-' + system + '-x64.zip')
            temp = Path(tmp) / path.name
            with zipfile.ZipFile(temp, 'w') as z:
                add(z,name,target.read_bytes(),0o755)
                add(z,'START.md',(root/'docs/CONSOLE.md').read_bytes())
                add(z,'RELEASE.md',(root/'docs/RELEASE.md').read_bytes())
                add(z,'GO-LICENSE.txt',(goroot/'LICENSE').read_bytes())
                add(z,'LICENSE',(root/'LICENSE').read_bytes())
            os.replace(temp, path)
            os.replace(target, out/name)
            print(path, hashlib.sha256(path.read_bytes()).hexdigest(), flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument('--unsigned-local',action='store_true',help='Developer build only. Never distribute as a signed release.')
    mode.add_argument('--ci-candidate',action='store_true',help='Staging only. CI must attest the resulting binary and archive before publishing.')
    mode.add_argument('--web-only',action='store_true',help='Stage the embedded public assets for tests')
    args = parser.parse_args()
    if args.ci_candidate and os.environ.get('GITHUB_ACTIONS') != 'true':
        parser.error('CI signing workflow required. For a local test use --unsigned-local.')
    web()
    if not args.web_only:
        build()
