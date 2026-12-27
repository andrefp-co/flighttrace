"""Independent controls and failure behavior for the FlightTrace 89 XR section."""

from pathlib import Path
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]/'tools'))
import adapt89 as A
from adapt89 import C, F, np, P


class AdaptiveSection(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.stock = C.read(P.STOCK)
        cls.poly = P.profile(cls.stock)
        cls.mesh = F.make(cls.poly)

    def test_xr_controls(self):
        results = []
        for design in (self.stock, P.p26()):
            result = A.run(design, controls=True)
            results.append(result)
            comparison = result['comparison']
            ref = comparison['quadratic_reference']
            prior = comparison['p1_marking']
            coarse, fine = comparison['uniform']
            self.assertEqual(result['status'], 'pass')
            self.assertEqual(result['budget'], coarse['nodes'])
            self.assertLessEqual(result['nodes'], result['budget'])
            self.assertLess(result['radius'], 1e-5)
            self.assertLess(result['radius'] * 4, coarse['radius'])
            self.assertLess(result['radius'], prior['radius'])
            self.assertTrue(fine['meets_target'])
            self.assertLess(result['nodes'] * 3, fine['nodes'])
            for case in (result, coarse, fine, prior):
                lo, hi = case['interval']
                self.assertLess(lo, ref['J'])
                self.assertLess(ref['J'], hi)
            print(result['design'][:12], result['nodes'], result['radius'], ref)
        self.assertNotEqual(results[0]['polygon'], results[1]['polygon'])
        self.assertLess(results[0]['interval'][1], results[1]['interval'][0])

    def test_prefix_closure_cost(self):
        mesh = self.mesh
        generator = np.random.default_rng(89)
        for scores in (np.ones(len(mesh.t)), generator.random(len(mesh.t))):
            for room in (0, 2, 3, 5, 8, 37, 113, 400, 1000):
                order = np.argsort(-scores, kind='stable')
                marks, count = A.select(mesh, scores, len(mesh.xy)+room, fraction=1.)
                self.assertTrue(np.array_equal(marks, order[:len(marks)]))
                self.assertLessEqual(count, room)
                if count:
                    self.assertEqual(len(F.refine(mesh, marks).xy), len(mesh.xy)+count)
                next_mesh = F.refine(mesh, order[:len(marks)+1])
                self.assertGreater(len(next_mesh.xy), len(mesh.xy)+room)

    def test_score_tracks_bound(self):
        _, _, fields = F.solve(self.mesh)
        value = A.score(self.mesh, fields).sum()
        checked = A.lift.certify(self.mesh, fields, A.SWEEPS)
        self.assertAlmostEqual(value, checked['radius'], delta=1e-10)

    def test_false_prediction_cannot_release(self):
        # Spoof a zero predicted radius while no refinement can fit.
        with patch.object(A, 'score', return_value=np.zeros(len(self.mesh.t))):
            held = A.refine(self.mesh, A.Fraction(1, 10**8), len(self.mesh.xy))
        self.assertFalse(held['meets_target'])
        self.assertGreater(held['radius'], 1e-8)

    def test_budget_and_validation(self):
        result = A.run(self.stock, radius='1e-8', budget=len(self.mesh.xy))
        self.assertEqual(result['status'], 'hold')
        self.assertGreater(result['radius'], 1e-8)
        for radius in ('-1', '0', 'nan', 'inf'):
            with self.assertRaises(ValueError):
                A.run(self.stock, radius=radius)
        invalid = self.poly.copy()
        invalid[1, 20] = invalid[2, 20]
        with self.assertRaisesRegex(ValueError, 'boundary'):
            A.check_polygon(invalid)
        bad = C.read(P.STOCK)
        bad['edits']['P26'] = {'omit': True}
        with self.assertRaises(ValueError):
            A.run(bad)


if __name__ == '__main__':
    unittest.main(verbosity=2)
