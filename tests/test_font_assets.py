"""Production asset delivery, including the inline Cloud Run binary round trip."""
import ast
import base64
import gzip
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import unittest

from app.server import dispatch

ROOT = Path(__file__).resolve().parents[1]


class FontAssetTests(unittest.TestCase):
    def test_same_origin_font_delivery_matches_pinned_originals(self):
        manifest = json.loads((ROOT / 'data/fonts.json').read_text())
        for asset in manifest['files']:
            with self.subTest(path=asset['path']):
                status, kind, content = dispatch('GET', '/' + asset['path'].removeprefix('static/'))
                self.assertEqual(status, 200)
                self.assertIn(kind, ('font/ttf', 'application/x-font-ttf', 'application/octet-stream'))
                self.assertEqual(content[:4], b'\x00\x01\x00\x00')
                self.assertEqual(hashlib.sha256(content).hexdigest(), asset['sha256'])
        for family in ('RussoOne', 'Orbitron', 'TitilliumWeb'):
            status, _, content = dispatch('GET', f'/fonts/{family}-OFL.txt')
            self.assertEqual(status, 200)
            self.assertIn(b'SIL OPEN FONT LICENSE', content)

    def test_inline_deployment_reconstructs_binary_fonts_and_licenses(self):
        # A deployed snapshot must retain actual binary bytes, not UTF-8 font data.
        # The bundle is built in CI before packaging; source checkout can reuse it.
        bundle = ROOT / 'static/scene-engine.bundle.js'
        made_stub = not bundle.exists()
        if made_stub:
            bundle.write_text('// packaging-only fixture; removed after this test\n')
        try:
            subprocess.run([sys.executable, str(ROOT / 'scripts/package_function.py')], cwd=ROOT,
                           check=True, capture_output=True)
            tree = ast.parse((ROOT / 'artifacts/function/main.py').read_text())
            values = {node.targets[0].id: ast.literal_eval(node.value)
                      for node in tree.body if isinstance(node, ast.Assign)
                      and isinstance(node.targets[0], ast.Name)
                      and node.targets[0].id in ('PAYLOAD', 'DIGEST')}
            blob = base64.b64decode(values['PAYLOAD'], validate=True)
            self.assertEqual(hashlib.sha256(blob).hexdigest(), values['DIGEST'])
            snapshot = json.loads(gzip.decompress(blob))
            for asset in [*(ROOT / 'static/fonts').iterdir(), *(ROOT / 'static/assets').glob('what-if-*.png')]:
                record = snapshot[str(asset.relative_to(ROOT))]
                restored = base64.b64decode(record['base64'], validate=True) if isinstance(record, dict) else record.encode()
                expected = asset.read_bytes() if asset.suffix in ('.ttf', '.png') else asset.read_text().encode()
                self.assertEqual(restored, expected, asset.name)
        finally:
            if made_stub:
                bundle.unlink()

    def test_logo_pngs_and_if_favicon_are_served(self):
        for name in ('dark', 'light'):
            status, kind, content = dispatch('GET', f'/assets/what-if-{name}.png')
            self.assertEqual((status, kind), (200, 'image/png'))
            self.assertEqual(content[:8], b'\x89PNG\r\n\x1a\n')
            self.assertEqual(content, (ROOT / f'static/assets/what-if-{name}.png').read_bytes())
        status, _, content = dispatch('GET', '/mark.svg')
        self.assertEqual(status, 200)
        self.assertIn(b'data-glyph="i"', content)
        self.assertIn(b'data-glyph="f"', content)
        self.assertNotIn(b'data-glyph="question"', content)
