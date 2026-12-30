"""The site and the local files must run the same six applications."""
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest


WEBSITE = Path(__file__).resolve().parents[1]
PRODUCTS = WEBSITE.parent / "Products"


class Standalone(unittest.TestCase):
    def test_hosted_dependencies_match_offline_builds(self):
        with TemporaryDirectory() as directory:
            out = Path(directory)
            command = [sys.executable, "-B", str(PRODUCTS / "build.py")]
            subprocess.run([*command, str(out)], check=True)
            subprocess.run([*command, "--web", str(out / "studio")], check=True)
            child = (WEBSITE / "studio/suite-child.js").read_text()
            for app in ("Sketch", "Set", "Remote", "Review", "Sessions", "Reel"):
                with self.subTest(app=app):
                    local = (out / (app + ".html")).read_text()
                    self.assertEqual((PRODUCTS / ("Studio" + app + ".html")).read_bytes(), (out / (app + ".html")).read_bytes())
                    self.assertNotIn('<script src=', local)
                    self.assertNotIn('rel="stylesheet"', local)
                    self.assertEqual(local.count(child), 1)
                    slug = app.lower()
                    tile = WEBSITE / 'public' / 'assets' / 'night' / (slug + '.webp')
                    if app in ('Sketch', 'Set'):
                        self.assertEqual(tile.read_bytes(), (WEBSITE / 'studio' / 'icons' / tile.name).read_bytes())
                    self.assertEqual(local.count('data:image/webp;base64,'), 2)
                    generated = app not in ("Sketch", "Set")
                    root = (out if generated else WEBSITE) / "studio"
                    page = (root / (slug + ".html")).read_text()
                    self.assertNotIn('<script>', page)
                    self.assertNotIn('<style>', page)
                    self.assertEqual(page.count('src="suite-child.js"'), 1)
                    self.assertIn(f'src="{slug}.js"', page)
                    self.assertIn(f'href="{slug}.css"', page)
                    for ext in (".css", ".js"):
                        self.assertIn((root / (slug + ext)).read_text(), local)
                    if generated:
                        self.assertIn("script-src 'self';", page)
                        self.assertNotIn("script-src 'unsafe-inline'", page)
