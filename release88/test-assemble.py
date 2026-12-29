"""Smoke-test both local assembly profiles using synthetic files only."""
from pathlib import Path
import json
import tempfile
import unittest
import zipfile

import assemble as a


class AssemblyTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.temp = Path(tmp.name)
        self.original = a.ROOT, a.HERE
        self.addCleanup(self.restore)
        a.ROOT = self.temp / 'checkout'
        a.HERE = a.ROOT / 'release88'
        self.source = self.temp / 'private'
        self.archive = self.temp / 'private.zip'
        files = {name: b'base' for name in a.FILES}
        files.update({
            'hub.html': b'FLIGHTTRACE 87',
            'desktop-worker.js': b'const cacheName = prefix + version\nconst sourceFiles = `\n`',
            'index.html': b'FlightTrace 87',
            'api/studio.cjs': b"  glb: 'model/gltf-binary',\nfile === '/data/article-14-source.zip' || ['xr87.js','r14-studio.js']",
            'tools/stamp-research.py': (
                b"from pathlib import Path\n"
                b"Path('continuum-build.js').write_text(str(['section87.js']))\n"),
        })
        with zipfile.ZipFile(self.archive, 'w') as z:
            for name, data in files.items():
                a.store(self.source, name, data)
                z.writestr('FlightTrace-87/' + name, data)
        config = {
            'archive': a.digest(self.archive.read_bytes()),
            'trees': {a.digest(a.inventory(self.source)): 'engineering'},
            'changes': {name: dict(before=a.digest(b'base'), after=a.digest(b'base88'),
                                   ops=[[0, 4], '88']) for name in a.FILES},
            'seeded': a.digest(b'base88seed'),
            'public': {},
        }
        for name in a.SHARED + a.ADDITIONS:
            data = b'fixture'
            if name == 'tools/build-cold88.cjs':
                data = b"require('node:fs').appendFileSync('r14-properties.js','seed')"
            a.store(a.ROOT if name in a.SHARED else a.HERE / 'additions', name, data)
            config['public'][name] = a.digest(data)
        a.store(a.HERE, 'merge.json', json.dumps(config).encode())

    def restore(self):
        a.ROOT, a.HERE = self.original

    def test_both_inputs(self):
        for n, path in enumerate((self.source, self.archive)):
            out = self.temp / str(n)
            a.build(path, out)
            self.assertEqual((out / 'SHA256SUMS').read_bytes(), a.inventory(out))
            self.assertIn('continuum-ui.css', (out / 'desktop-worker.js').read_text())
            self.assertIn('88-continuum-', (out / 'desktop-worker.js').read_text())
            self.assertIn('geometry88.js', (out / 'api/studio.cjs').read_text())
            self.assertIn('geometry88.js', (out / 'continuum-build.js').read_text())
            self.assertEqual((out / 'hub.html').read_text(), 'FLIGHTTRACE 88')
            self.assertEqual((out / 'index.html').read_text(), 'FlightTrace 88')
            self.assertEqual((out / 'r14-properties.js').read_text(), 'base88seed')
            with self.assertRaises(ValueError):
                a.build(path, out)

    def test_rejects_unknown_inputs(self):
        self.archive.write_bytes(b'changed')
        a.store(self.source, 'unrecognized', b'data')
        for path in (self.archive, self.source):
            out = self.temp / 'reject'
            with self.assertRaises(ValueError):
                a.build(path, out)
            self.assertFalse(out.exists())

    def test_rejects_changed_builder(self):
        a.store(a.HERE / 'additions', 'tools/build-cold88.cjs', b'unknown')
        out = self.temp / 'reject'
        with self.assertRaisesRegex(ValueError, 'Public file mismatch'):
            a.build(self.source, out)
        self.assertFalse(out.exists())

    def test_rejects_unsafe_paths_and_bad_patch(self):
        for out in (a.ROOT / 'private', self.source / 'private'):
            with self.assertRaises(ValueError):
                a.build(self.source, out)
        for name in ('', '../a', '.git/a', '/a', 'x/../a', 'x\\a', 'x:y', 'a\nb'):
            with self.assertRaises(ValueError):
                a.child(a.ROOT, name)
        for ops in ([[0, 5]], [[-1, 4]], ['incorrect']):
            with self.assertRaises(ValueError):
                a.patch(b'base', dict(before=a.digest(b'base'), after=a.digest(b'base'), ops=ops))


if __name__ == '__main__':
    unittest.main()
