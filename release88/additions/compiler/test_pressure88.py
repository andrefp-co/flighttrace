"""Exercise a changed XR section against a different mesh and direct P2 solve."""
from pathlib import Path
from unittest.mock import patch
import sys
import unittest

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root / 'tools'))
import pressure88 as check
from pressure88 import C, F, packet
sys.path.insert(0, str(root / 'compiler/amr'))
from amr.reference import quadratic


class Review(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.design = check.p26()
        cls.poly = check.profile(cls.design)
        with patch.object(F, 'solve', side_effect=AssertionError('Solver called')), \
                patch.object(F, 'splu', side_effect=AssertionError('LU called')), \
                patch.object(F, 'make', side_effect=AssertionError('Remeshed')):
            cls.result = check.certify(cls.design)
            assert cls.result == check.certify(cls.design, cls.result['claim'])

    def test_changed(self):
        self.assertEqual(self.result['status'], 'pass')
        self.assertLess(self.result['radius'], .000065)
        self.assertGreater(self.result['certified'][0], -.03733082741814904)
        mesh, seed = check.transfer(self.poly)
        direct = packet.certify(mesh, seed, 64)
        self.assertGreater(direct['radius'], .000065)
        print('P26 +1 mm radius before and after correction', direct['radius'], self.result['radius'])

    def test_held(self):
        claim = self.result['claim']
        with self.assertRaisesRegex(ValueError, 'fresh enclosure'):
            check.certify(self.design, dict(claim, interval=[-.03745037840372735, -.03733082741814904]))
        with self.assertRaisesRegex(ValueError, 'current design'):
            check.certify(C.read(check.STOCK), claim)
        with self.assertRaisesRegex(ValueError, 'Excessive'):
            check.certify(self.design, dict(claim, interval=[-1, 1]))
        bad = C.read(check.STOCK)
        bad['edits']['P31'] = {'move': [0, 0, 1]}
        with self.assertRaisesRegex(ValueError, 'Folded'):
            check.certify(bad)

    def test_remeshed(self):
        # Separate reference only. No such calls belong to the receiving path.
        mesh = F.make(self.poly, phase=1)
        for _ in range(6):
            _, indicator, _ = F.solve(mesh)
            mesh = F.adapt(mesh, indicator)
        ref = quadratic(mesh)
        print('Direct quadratic reference on a different mesh', ref)
        lo, hi = self.result['certified']
        self.assertTrue(lo <= ref['J'] <= hi)


if __name__ == '__main__':
    unittest.main(verbosity=2)
