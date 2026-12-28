import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from zipfile import ZipFile

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from serve_workbench import launch_info
from inspect_disk import firmware


class PlayerTests(unittest.TestCase):
    def test_local_capabilities(self):
        with tempfile.TemporaryDirectory() as tmp, patch("serve_workbench.SAE", Path(tmp)):
            root = Path(tmp)
            game = root / "example"
            game.mkdir()
            harness = root / "tests/browser/harness.js"
            harness.parent.mkdir(parents=True)
            harness.touch()

            def info():
                return launch_info({"id": "example"}, root, root)

            self.assertNotIn("engine", info())
            self.assertNotIn("disks", info())
            (game / "engine.html").touch()
            self.assertEqual(info()["engine"], "/library/example/engine.html")
            with ZipFile(root / "kick13.zip", "w") as archive:
                archive.writestr("kick.rom", bytes(524288))
            self.assertEqual(len(firmware(root / "kick13.zip")), 262144)
            with ZipFile(root / "example.zip", "w") as archive:
                for i in range(2):
                    archive.writestr(f"{i}.ADF", bytes(901120))
            self.assertEqual(info()["disks"], 2)
