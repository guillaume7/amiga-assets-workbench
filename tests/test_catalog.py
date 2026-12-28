import os
from pathlib import Path
import tempfile
import sys
import unittest
from unittest.mock import patch
import zipfile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT / "scripts"))
from catalog import GAMES, identify, ingest, disassemble


class CatalogTests(unittest.TestCase):
    def test_unknown_revision_cannot_choose_adapter_by_filename(self):
        with tempfile.TemporaryDirectory() as tmp:
            archive = Path(tmp)/"DogsOfWar.zip"
            with zipfile.ZipFile(archive,"w",zipfile.ZIP_DEFLATED) as z:
                z.writestr("../../escaped.adf", bytes(901120))
            with self.assertRaisesRegex(ValueError,"Unknown disk revision"):
                ingest(archive,Path(tmp)/"library")
            self.assertEqual(list(Path(tmp).iterdir()),[archive])

    def test_incomplete_and_reversed_sets(self):
        first,second = GAMES["turrican-ii"]["sha256"]
        with patch("catalog.disks",return_value=[("x",first)]),patch("catalog.digest",side_effect=lambda x:x):
            with self.assertRaisesRegex(ValueError,"Incomplete"):
                identify(None)
        with patch("catalog.disks",return_value=[("x",second),("y",first)]),patch("catalog.digest",side_effect=lambda x:x):
            profiles,images=identify(None)
            self.assertEqual(profiles[0]["id"],"turrican-ii")
            self.assertEqual([images[k] for k in profiles[0]["sha256"]],[first,second])

    def test_failed_import_never_publishes(self):
        with tempfile.TemporaryDirectory() as tmp,patch("catalog.identify",return_value=([GAMES["ik-plus"]],{})), \
                patch("catalog.extract",side_effect=ValueError("broken")):
            with self.assertRaisesRegex(ValueError,"broken"):
                ingest(None,Path(tmp))
            self.assertFalse(list(Path(tmp).iterdir()))

    def test_disassembly_coordinate_systems(self):
        try:
            import capstone
        except ImportError:
            self.skipTest("capstone required")
        for system,entry in [("CPU addresses","0x102"),("stage offsets","0x2")]:
            p=dict(base="0x100",coordinates=system,code={"test":entry})
            result=disassemble(p,bytes.fromhex("00004e75"))["test"]
            self.assertEqual(result["instructions"][0]["offset"],2)
            self.assertEqual(result["instructions"][0]["mnemonic"],"rts")

    @unittest.skipUnless(os.environ.get("DOW_ZIP"),"set DOW_ZIP for local integration test")
    def test_owned_disk_roundtrip(self):
        import json
        with tempfile.TemporaryDirectory() as tmp:
            folder=Path(tmp)/"dogs-of-war"
            for status in ("imported","already present"):
                result=ingest(Path(os.environ["DOW_ZIP"]),Path(tmp),False)
                self.assertEqual(result[0]["status"],status)
            visual=json.loads((folder/"visual.json").read_text())
            sections=[s for m in visual["missions"] for s in m["sections"]]
            self.assertEqual(len(sections),40)
            self.assertTrue(all(len(s)==108 for s in sections))
            self.assertTrue((folder/"disassembly.json").is_file())
            self.assertFalse((folder/"shooter.wasm").exists())
