import json
from pathlib import Path
import struct
import sys
import tempfile
import unittest
import zipfile

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from add_game import add_game
from serve_workbench import describe


def chunk(tag, data):
    return tag + struct.pack(">I", len(data)) + data + bytes(len(data) % 2)


def make_disk(path):
    header = struct.pack(">HHhhBBBBHBBhh", 16, 1, 0, 0, 1, 0, 0, 0, 0, 1, 1, 16, 1)
    picture = chunk(b"FORM", b"ILBM" + chunk(b"BMHD", header)
                    + chunk(b"CMAP", bytes.fromhex("000000ffffff")) + chunk(b"BODY", b"\xaa\x55"))
    sound = chunk(b"FORM", b"8SVX" + chunk(b"VHDR", struct.pack(">IIIHBBI", 4, 0, 0, 8000, 1, 0, 65536))
                  + chunk(b"BODY", b"\x00\x40\x80\xc0"))
    image = (picture + sound + picture).ljust(901120, b"\0")
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("disk.adf", image)


class GalleryTests(unittest.TestCase):
    def test_import_and_discover(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            archive = root / "example.zip"
            make_disk(archive)
            directory, count = add_game(archive, root / "collection", "example", "Example")
            self.assertEqual(count, 2)
            self.assertEqual(describe(directory), dict(id="example", title="Example", format="media"))
            art, sfx = json.loads((directory / "game.json").read_text())["assets"]
            self.assertEqual(len(art["sources"]), 2)
            self.assertEqual((directory / art["previews"][0]).read_bytes()[:4], b"\x89PNG")
            self.assertEqual((directory / sfx["previews"][0]).read_bytes()[:4], b"RIFF")
            with self.assertRaises(ValueError):
                add_game(archive, directory.parent, "example", "Again")
            with self.assertRaises(ValueError):
                add_game(archive, directory.parent, "../other", "Other")
