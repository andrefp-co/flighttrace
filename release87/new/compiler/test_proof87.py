"""Run from compiler/ with python3 -B -m unittest -v test_proof87."""
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'tools'))
import proof87 as P
from amr import study as F


class TestBridge(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.design = Path(tmp.name) / 'recipe.json'
        self.original = P.C.read(P.STOCK)

    def write(self, part, edit):
        self.original['edits'][part] = edit
        self.design.write_text(json.dumps(self.original))

    def test_new_build_matches_legacy_extraction_and_enclosure(self):
        reference = F.extract()
        self.assertEqual(P.digest(reference), P.SECTION)
        polygon, d = P.project(None)
        self.assertEqual(d['checked_repairs'], 9)
        self.assertEqual(d['segments'], 1897)
        self.assertEqual(d['parts'], 96)
        self.assertEqual(polygon.tobytes(), F.envelope(reference).tobytes())
        s = P.C.read(P.COMPILER / 'examples/adaptive.json')
        w = P.C.read(P.COMPILER / 'sharp/xr.json.gz')
        with patch.object(F, 'solve', side_effect=AssertionError('Solver invoked')), \
             patch.object(F, 'splu', side_effect=AssertionError('Matrix factorization invoked')):
            review = P.check_current(s, polygon, w)
        legacy = P.stock.verify(s, w, P.TARGET)
        self.assertEqual(review, {k: legacy[k] for k in review})
        with self.assertRaisesRegex(ValueError, 'Evidence differs'):
            P.check_current(s, polygon, dict(w, sweeps=32))
        with self.assertRaisesRegex(ValueError, 'Evidence differs'):
            P.check_current(s, polygon, dict(w, result={'lower': -1, 'upper': 1}))
        with self.assertRaisesRegex(ValueError, 'Evidence differs'):
            P.check_current(dict(s, radius='0.000012'), polygon, w)

    def test_off_plane_move(self):
        self.write('P1', {'move': [0, 0, 1]})
        result = P.run('verify', self.design)
        self.assertNotEqual(result['geometry']['design_sha256'], P.DESIGN)
        self.assertEqual(result['interval'], P.TARGET)

    def test_existing_intersection_changes(self):
        self.write('P31', {'move': [0, 0, 1]})
        with self.assertRaisesRegex(ValueError, 'section changed'):
            P.project(self.design)

    def test_new_intersection(self):
        self.write('P51', {'move': [0, -128.45718383789062, 0]})
        with self.assertRaisesRegex(ValueError, 'gained intersections'):
            P.project(self.design)

    def test_missing_intersection(self):
        self.write('P26', {'omit': True})
        with self.assertRaisesRegex(ValueError, 'lost intersections'):
            P.project(self.design)

    def test_bad_source(self):
        self.original['sourceSha256'] = '0' * 64
        self.design.write_text(json.dumps(self.original))
        with self.assertRaisesRegex(ValueError, 'different R14 source'):
            P.project(self.design)

    def test_ambiguous_recipe(self):
        self.design.write_text('{"edits":{},"edits":{}}')
        with self.assertRaisesRegex(ValueError, 'Duplicate key'):
            P.project(self.design)

    def test_original_linear_packet_pinned(self):
        w = P.C.read(P.COMPILER / 'results/adaptive-packet.json.gz', 64*2**20)
        self.assertEqual(P.digest(w), P.LINEAR)
        self.assertEqual([w['result']['lower'], w['result']['upper']], P.TARGET)


if __name__ == '__main__':
    unittest.main()
