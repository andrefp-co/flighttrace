"""Verify a release candidate before any upload. This tool never publishes files."""
import argparse
import base64
import gzip
import hashlib
import io
import json
import os
from pathlib import Path
import re
import stat
import subprocess
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / 'portable/web.zip'
STAGED = ROOT / 'node_modules/.cache/flighttrace-assets'
LIMIT = 64 * 1024 * 1024
MANIFEST = set(json.loads((ROOT / 'tools/public-assets.json').read_text(encoding='utf8')))
GENERATED = {'_headers','_routes.json','_worker.js','404.html','studio.html','server-notices.txt'}
BUNDLES = json.loads((ROOT / 'tools/browser-groups.json').read_text(encoding='utf8'))
STATIC = 'static/v' + str(BUNDLES['version']) + '/'
GENERATED.update(STATIC + name + '.' + ext for name in BUNDLES['pages'] for ext in ['js', 'css'])
GENERATED.update(STATIC + name + '.js' for name in [*BUNDLES['groups'], *BUNDLES['hubGroups']])
SENSITIVE = re.compile(
    rb'-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----|'
    rb'(?:gh[pousr]_|github_pat_|sk-(?:proj-)?|AIza|xox[baprs]-|[rs]k_live_|whsec_)[A-Za-z0-9_-]{24,}|'
    rb'(?:AKIA|ASIA)[A-Z0-9]{16}|eyJ[\w-]{10,}\.eyJ[\w-]{10,}\.[\w-]{10,}|'
    rb'(?i:(?:api[_-]?key|client[_-]?secret|access[_-]?token|secret[_-]?key|(?<!new-)password)\b["\x27]?\s*[:=]\s*["\x27][A-Za-z0-9_./+=-]{14,}["\x27])'
)


def check_name(name):
    path = Path(name)
    if (not name or '\\' in name or name.startswith('/') or ':' in name or
            any(not p or p.startswith('.') for p in name.rstrip('/').split('/')) or
            path.suffix.lower() in {'.env','.pem','.key','.p12','.log','.pfx','.map'}):
        raise ValueError('Unsafe archive name')


def scan(name, data, depth=0, budget=None):
    if budget is None:
        budget = [LIMIT * 3]
    budget[0] -= len(data)
    if depth > 4 or len(data)>LIMIT or budget[0]<0:
        raise ValueError('Archive scan budget exceeded')
    if SENSITIVE.search(data):
        raise ValueError('Possible credential in '+name)
    if data.startswith(b'PK\x03\x04'):
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            if len(z.infolist()) > 2000 or len(set(z.namelist())) != len(z.infolist()):
                raise ValueError('Invalid archive member count')
            for entry in z.infolist():
                check_name(entry.filename)
                if stat.S_ISLNK(entry.external_attr >> 16) or entry.file_size > min(LIMIT,budget[0]):
                    raise ValueError('Unsafe archive member')
                if not entry.is_dir():
                    scan(entry.filename, z.read(entry),depth+1,budget)
    elif data.startswith(b'\x1f\x8b'):
        with gzip.GzipFile(fileobj=io.BytesIO(data)) as stream:
            scan(name+' (gzip)',stream.read(LIMIT+1),depth+1,budget)
    elif name.endswith(('.mjs','.js','.css')):
        for payload in re.findall(rb'sourceMappingURL=data:[^,\r\n]*base64,([a-zA-Z0-9/+]+=*)',data):
            scan(name+' (map)',base64.b64decode(payload,validate=True),depth+1,budget)


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def verify_zip(path, expected):
    if path.stat().st_size > LIMIT:
        raise ValueError('Unexpected release size')
    with zipfile.ZipFile(path) as z:
        if set(z.namelist())!=expected:
            raise ValueError('Contents differ from release manifest')
    scan(str(path.name),path.read_bytes())


def pages(dest):
    if dest.suffix!='.zip' or STAGED in dest.resolve().parents:
        raise ValueError('Choose .zip outside the staging folder')
    subprocess.run(['node','tools/stage-pages.cjs'],check=True,cwd=ROOT)
    paths = MANIFEST | GENERATED
    if set(p.relative_to(STAGED).as_posix() for p in STAGED.rglob('*') if p.is_file()) != paths:
        raise ValueError('Unreviewed Pages files or missing output')
    dest.parent.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory(dir=dest.parent) as tmp:
        temp=Path(tmp)/dest.name
        with zipfile.ZipFile(temp,'w') as z:
            for name in sorted(paths):
                p=STAGED/name
                if p.resolve(strict=True)!=p or not p.is_file():
                    raise ValueError('Unexpected link in staging area')
                member=zipfile.ZipInfo(name,(2026,1,1,0,0,0))
                member.create_system=3
                member.external_attr=0o100644 << 16
                z.writestr(member,p.read_bytes(),compress_type=zipfile.ZIP_DEFLATED)
        verify_zip(temp,paths)
        os.replace(temp,dest)
    print('Pages ZIP checked',dest.name,digest(dest))


def desktop(directory):
    verify_zip(WEB,MANIFEST)
    releases = []
    for system in ['linux','windows']:
        binary=directory/('flighttrace'+('.exe' if system=='windows' else ''))
        package=directory/('FlightTrace-'+system+'-x64.zip')
        verify_zip(package,{binary.name,'START.md','GO-LICENSE.txt','LICENSE','RELEASE.md'})
        with zipfile.ZipFile(package) as z:
            executable=z.read(binary.name)
            if executable != binary.read_bytes() or WEB.read_bytes() not in executable:
                raise ValueError('Desktop archive differs from reviewed build')
        releases.extend([binary,package])
    pages_file=directory/'FlightTrace-pages.zip'
    if pages_file.exists():
        verify_zip(pages_file,MANIFEST|GENERATED)
        releases.append(pages_file)
    else:
        raise ValueError('Missing required Pages candidate')
    return releases


def verify(directory, source):
    # Require the original SWORT repository and exact workflow. A local checksum
    # alone cannot establish authorship. No unsigned fallback is available.
    if not re.fullmatch(r'[a-f0-9]{40}', source or ''):
        raise ValueError('Specify --source-digest with the independently reviewed source commit')
    files = ['flighttrace','FlightTrace-linux-x64.zip','flighttrace.exe',
             'FlightTrace-windows-x64.zip','FlightTrace-pages.zip']
    for filename in ['SHA256SUMS', *files]:
        asset=directory/filename
        if asset.is_symlink() or not asset.is_file() or asset.stat().st_size > LIMIT:
            raise ValueError('Missing or unsafe release file')
        subprocess.run(['gh','attestation','verify',str(asset.absolute()),'--repo','andrefp-co/flighttrace',
                        '--signer-workflow','andrefp-co/flighttrace/.github/workflows/release.yml',
                        '--source-digest',source,'--deny-self-hosted-runners'],check=True)
    expected=''.join(digest(directory/name)+'  '+name+'\n' for name in files)
    if (directory/'SHA256SUMS').read_bytes()!=expected.encode('ascii'):
        raise ValueError('Signed checksums do not match all candidate files')
    print('Verified hosted build provenance and checksums for commit',source)


if __name__ == '__main__':
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument('command',choices=['pages','checksums','verify'])
    cli.add_argument('path',type=Path)
    cli.add_argument('--source-digest',help='Trusted full source commit ID for verify')
    args=cli.parse_args()
    if args.command=='pages':
        pages(args.path)
    elif args.command=='checksums':
        files=desktop(args.path)
        target=args.path/'SHA256SUMS'
        with target.open('x',encoding='ascii',newline='\n') as output:
            output.writelines(digest(f)+'  '+f.name+'\n' for f in files)
        print('Scanned',len(files),'files. Checksums require signed attestations before release.')
    else:
        verify(args.path,args.source_digest)
