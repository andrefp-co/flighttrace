"""Offline public checks. No private inputs or native engines required."""
from pathlib import Path
import json
import tempfile
import unittest
import zipfile
from assemble import ROOT, HERE, child, build, patch, digest


class Assembly(unittest.TestCase):
    def test_payload(self):
        manifest = json.loads((HERE / 'merge.json').read_bytes())
        for name, entry in manifest['additions'].items():
            root = ROOT if entry['shared'] else HERE / 'additions'
            p = child(root, name)
            self.assertEqual(digest(p.read_bytes()), entry['sha256'], name)
            self.assertNotIn(p.suffix, {'.zip', '.bin', '.stl', '.glb', '.wasm'})

    def test_ranges(self):
        change = dict(before=digest(b'abcdef'), after=digest(b'abcZef'), ops=[[0, 3], 'Z', [4, 6]])
        self.assertEqual(patch(b'abcdef', change), b'abcZef')
        with self.assertRaises(ValueError):
            patch(b'abcdeF', change)
        with self.assertRaises(ValueError):
            patch(b'abcdef', {**change, 'ops': [[1, 9]]})
        with self.assertRaises(ValueError):
            child(ROOT, '../outside')

    def test_untrusted_zip(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            f = root / 'wrong.zip'
            with zipfile.ZipFile(f, 'w') as z:
                z.writestr('FlightTrace-89/index.html', 'wrong')
            with self.assertRaises(ValueError):
                build(f, root / 'out')
            self.assertFalse((root / 'out').exists())
            with self.assertRaises(ValueError):
                build(f, HERE)


if __name__ == '__main__':
    unittest.main()
