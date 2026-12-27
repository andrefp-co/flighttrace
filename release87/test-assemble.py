"""Smoke-test the optional assembler using tiny stand-ins, without proprietary data."""
import hashlib
import json
from pathlib import Path
import tempfile
from types import SimpleNamespace
import zipfile
import assemble


def digest(data):
    return hashlib.sha256(data).hexdigest()


with tempfile.TemporaryDirectory() as temp:
    root = Path(temp)
    # Keep the actual source code and solver configuration in the checkout read-only.
    private = root / 'inputs'
    private.mkdir()
    archives = [root / name for name in ['a.zip', 'b.zip']]
    for archive in archives:
        with zipfile.ZipFile(archive, 'w') as z:
            z.writestr('pkg/README.md', b'Sample')
    names = ['integrate', 'strips', 'project']
    studio = ("    update87()\n            update87()\n"
              "if(!rev87 || rev87.revision!==revision) return '<p>Reopen the current revision to refresh Continuum.</p>'\n")
    snippets = {'r14-properties.js': ''.join('function ' + name + '(input) {return input}\n' for name in names),
                'r14-dynamics.js': 'function solve(A,b) { const m = A.map((r,i) => [...r, b[i]])\n return m }\n',
                'r14-studio.js': studio, 'continuum-build.js': 'globalThis.ContinuumBuild="fixture"\n'}
    manifest = dict(sha256=[digest(a.read_bytes()) for a in archives],
                    roots=['pkg', 'pkg'], copyFromContinuum=[], new=[],
                    shared=['section87.js', 'revision87.js'], changes={
                        name: dict(sha256=digest(code.encode()), lines=[dict(add=[code])])
                        for name, code in snippets.items()
                    })
    for name in ['START.md', 'study87.js']:
        (private / name).write_bytes((assemble.HERE / name).read_bytes())
    (private / 'merge.json').write_text(json.dumps(manifest))
    assemble.HERE = private
    stamps = []
    for enabled in (False, True):
        dest = root / str(enabled)
        options = SimpleNamespace(studio=archives[0], continuum=archives[1],
                                  output=dest, studies=enabled)
        assemble.build(options)
        stamps.append((dest / 'continuum-build.js').read_bytes())
        assert ('FTStudy87' in (dest / 'section87.js').read_text()) == enabled
        assert ('rev87=undefined' in (dest / 'r14-studio.js').read_text()) == enabled
        assert (dest / 'r14-properties.js').read_text().count('scope.kernel') == (1 if enabled else 0)
        assert ('ft87Linear' in (dest / 'r14-dynamics.js').read_text()) == enabled
        for line in (dest / 'SHA256SUMS').read_text().splitlines():
            expected, name = line.split('  ', 1)
            assert digest((dest / name).read_bytes()) == expected
    assert stamps[0] != stamps[1]
    archives[0].write_bytes(b'changed input')
    options.output = root / 'reject'
    try:
        assemble.build(options)
        raise AssertionError('modified input accepted')
    except ValueError as error:
        assert 'Wrong input version' in str(error)
    assert not options.output.exists()
