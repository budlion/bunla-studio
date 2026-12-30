"""Offline release boundary tests. No keychain or account access."""
from pathlib import Path
import plistlib
import runpy
import sys
import unittest

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root / "scripts"))
from mac_artifact import TEMPO_ID, PLAY_ID, capabilities, executable

describe = runpy.run_path(str(root / "scripts/mac-installer.py"))["describe"]


class TempoRelease(unittest.TestCase):
    def test_stable_only(self):
        name = "Bunla-Tempo-1.0.0-macOS-arm64.zip"
        self.assertEqual(describe(name, True), (
            "1.0.0", "1.0.0.4.0", "Bunla Tempo.app", TEMPO_ID, name[:-3] + "pkg"))
        for invalid in ("1.0.0-beta.1", "1.0", "01.0.0"):
            with self.assertRaises(ValueError):
                describe(name.replace("1.0.0", invalid), True)
        with self.assertRaises(ValueError):
            describe(name.replace(".zip", "-unsigned.zip"), True)

    def test_sandbox(self):
        self.assertNotEqual(PLAY_ID, TEMPO_ID)
        self.assertEqual(executable(TEMPO_ID), "Bunla Tempo")
        expected = {"com.apple.security.app-sandbox": True,
                    "com.apple.security.network.client": True}
        self.assertEqual(capabilities(TEMPO_ID), expected)
        grants = root / "Tempo/Apple/DeveloperID.entitlements"
        self.assertEqual(plistlib.loads(grants.read_bytes()), expected)


if __name__ == "__main__":
    unittest.main()
