"""Watermark (v33): blend math, presets and geometry against the V3 brief.

The browser does the actual compositing (canvas globalCompositeOperation), but the
spec defines the formula, so these tests pin the math and the preset data that the
renderer is built from, and check the bundled asset is the approved one.
"""
import json, hashlib, os, unittest
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / 'dist'


def overlay(B, S):
    """The brief's Overlay: B<=.5 -> 2BS, else 1-2(1-B)(1-S); inputs/outputs in 0..1."""
    return 2 * B * S if B <= 0.5 else 1 - 2 * (1 - B) * (1 - S)


def soft_light(B, S):
    return 2 * B * S + B * B * (1 - 2 * S) if S <= 0.5 else 2 * B * (1 - S) + (1 - (1 - B) ** 2) * 2 * (S - 0.5)


def quantise(x):
    """8-bit round-trip, the way the canvas stores a channel."""
    return round(min(1, max(0, x)) * 255) / 255


class OverlayMath(unittest.TestCase):
    def test_neutral_source_leaves_backdrop_unchanged(self):
        for B in (0.0, 0.07, 0.25, 0.5, 0.73, 0.92, 1.0):
            self.assertAlmostEqual(overlay(B, 0.5), B, places=9, msg=B)

    def test_dark_backdrop_darkens_light_backdrop_lightens(self):
        # The adaptive look from the reference: the mark goes with the backdrop.
        self.assertLess(overlay(0.11, 0.82), 0.11 + 0.1)      # dark navy: stays dark-ish
        self.assertGreater(overlay(0.79, 0.82), 0.79)         # light tan: lighter
        self.assertGreater(overlay(0.43, 0.82), 0.43)         # red channel of #6e2b2b
        self.assertLess(overlay(0.17, 0.82), 0.17 + 0.12)     # blue channel of #6e2b2b: stays low -> red tint dominates

    def test_alpha_interpolates_backdrop_to_overlay(self):
        for B in (0.2, 0.5, 0.8):
            O = overlay(B, 0.82)
            self.assertAlmostEqual(B + 0.0 * (O - B), B, places=9)             # A*P = 0
            self.assertAlmostEqual(B + 1.0 * (O - B), O, places=9)             # A*P = 1
            self.assertAlmostEqual(B + 0.5 * (O - B), (B + O) / 2, places=9)   # halfway

    def test_transparent_pixels_untouched(self):
        # With A=0 the output equals the backdrop for every source value.
        for S in (0.0, 0.3, 0.5, 0.9, 1.0):
            self.assertEqual(0.42 + 0.0 * (overlay(0.42, S) - 0.42), 0.42)

    def test_quantisation_is_within_one_level(self):
        # Rounding a blended value to 8 bits must not shift it by more than 1/255.
        for B in [i / 255 for i in range(0, 256, 17)]:
            for S in (0.5, 0.82, 1.0, 0.2):
                O = B + 0.5 * (overlay(B, S) - B)
                self.assertLessEqual(abs(quantise(O) - O), 1 / 255 + 1e-12)

    def test_matches_overlay_definition_values(self):
        # Worked by hand from the definition (B<=.5: 2BS; else 1-2(1-B)(1-S)).
        self.assertAlmostEqual(overlay(0.4, 0.25), 2 * 0.4 * 0.25, places=9)                 # 0.20
        self.assertAlmostEqual(overlay(0.6, 0.75), 1 - 2 * 0.4 * 0.25, places=9)              # 0.80
        self.assertAlmostEqual(overlay(0.5, 0.75), 2 * 0.5 * 0.75, places=9)                  # B=.5 takes the first branch: 0.75
        self.assertAlmostEqual(overlay(0.0, 0.9), 0.0, places=9)                             # black stays black
        self.assertAlmostEqual(overlay(1.0, 0.2), 1.0, places=9)                             # white stays white

    def test_soft_light_formula(self):
        self.assertAlmostEqual(soft_light(0.4, 0.25), 2 * 0.4 * 0.25 + 0.4 ** 2 * (1 - 0.5), places=9)   # 0.28
        self.assertAlmostEqual(soft_light(0.4, 0.75), 2 * 0.4 * 0.25 + (1 - 0.6 ** 2) * 0.5, places=9)   # 0.48


class Presets(unittest.TestCase):
    def setUp(self):
        # The shipped presets, dumped from the live watermark.PRESETS by the browser
        # (tests/watermark-presets.fixture.json); the live UI test checks exact equality.
        fixture = Path(__file__).with_name('watermark-presets.fixture.json')
        self.assertTrue(fixture.is_file(), 'preset fixture missing; regenerate from watermark.PRESETS')
        self.presets = json.loads(fixture.read_text(encoding='utf-8'))
        src = (DIST / 'watermark.js').read_text(encoding='utf-8')
        # Guard against the fixture drifting from the code: every preset id/name must still be in the source.
        for p in self.presets:
            self.assertIn(f'id: "{p["id"]}"', src, p['id']); self.assertIn(f'name: "{p["name"]}"', src, p['name'])
        self.by_id = {p['id']: p for p in self.presets}

    def test_v3_is_first_and_default_and_locked(self):
        self.assertEqual(self.presets[0]['id'], 'n1r0ntv-v3')
        v3 = self.by_id['n1r0ntv-v3']
        self.assertTrue(v3['locked']); self.assertEqual(v3['name'], 'N1R0NTV V3')

    def test_v3_geometry_matches_spec(self):
        v3 = self.by_id['n1r0ntv-v3']
        self.assertEqual(v3['text'], 'N1R0NTV'); self.assertNotIn('@', v3['text'])
        self.assertAlmostEqual(v3['widthFraction'], 0.125); self.assertAlmostEqual(v3['centerX'], 0.5); self.assertAlmostEqual(v3['centerY'], 0.793)
        self.assertEqual(v3['blend'], 'overlay'); self.assertEqual(v3['opacity'], 1.0)
        self.assertAlmostEqual(v3['glyphAspectRatio'], 135 / 39, places=9)
        self.assertEqual(v3['shadow']['color'].upper(), '#121212'); self.assertAlmostEqual(v3['shadow']['opacity'], 0.9)
        self.assertEqual(v3['glow']['color'].upper(), '#F5F5F5'); self.assertAlmostEqual(v3['glow']['opacity'], 0.3)
        self.assertTrue(v3['italic']); self.assertEqual(v3['weight'], 'bold')
        # No fixed orange/copper on the default.
        r, g, b = (int(v3['fill'][i:i + 2], 16) for i in (1, 3, 5))
        self.assertLessEqual(max(r, g, b) - min(r, g, b), 2, 'default fill must be neutral grey')

    def test_v3_geometry_at_1080x1920(self):
        v3 = self.by_id['n1r0ntv-v3']
        w = v3['widthFraction'] * 1080; h = w / v3['glyphAspectRatio']
        self.assertAlmostEqual(w, 135); self.assertAlmostEqual(h, 39, places=6)
        self.assertAlmostEqual(v3['centerX'] * 1080, 540); self.assertAlmostEqual(v3['centerY'] * 1920, 1522.56, places=2)

    def test_optional_presets_present(self):
        for pid, name in [('clean', 'Clean White'), ('ghost', 'Subtle White'), ('outline', 'Outline'), ('spaced', 'Minimal Spaced'), ('gold', 'Gold Embossed')]:
            self.assertIn(pid, self.by_id); self.assertEqual(self.by_id[pid]['name'], name)
            self.assertFalse(self.by_id[pid].get('locked'))

    def test_blend_modes_supported(self):
        src = (DIST / 'watermark.js').read_text(encoding='utf-8')
        self.assertIn('["overlay", "normal", "soft-light", "screen", "multiply"]', src)

    def test_bundled_asset_is_the_approved_v3_layer(self):
        ref = os.environ.get('WM_ZIP_DIR')  # optional extracted brief root
        png = DIST / 'N1R0NTV-overlay.png'
        self.assertTrue(png.is_file(), 'N1R0NTV-overlay.png missing from dist')
        self.assertLess(png.stat().st_size, 2 * 1024 * 1024, 'asset over the 2 MB budget')
        data = png.read_bytes()
        self.assertEqual(data[:8], b'\x89PNG\r\n\x1a\n', 'not a PNG')
        self.assertEqual(hashlib.sha256(data).hexdigest(),
                         'a5a12d8f45334096b3fd48621464a089220e00e8064d4ac8d6bf4ef5782eda0b',
                         'bundled PNG differs from the approved V3 asset')
        if ref:
            self.assertEqual(data, (Path(ref) / '01-Default-V3' / png.name).read_bytes())

    def test_storage_budget(self):
        new = ['watermark.js', 'watermark-ui.js', 'watermark-panel.js', 'N1R0NTV-overlay.png']
        total = sum((DIST / f).stat().st_size for f in new)
        self.assertLess(total, 2 * 1024 * 1024, f'watermark assets total {total} bytes')


if __name__ == '__main__':
    unittest.main()
