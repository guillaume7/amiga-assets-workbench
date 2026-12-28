import sys
import unittest
from pathlib import Path
from struct import pack

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from engine import analyze, analyze_file


def load_file(code):
    assert len(code) % 4 == 0
    words = len(code) // 4
    return pack(">8I", 1011, 0, 1, 0, 0, words, 1001, words) + code + pack(">I", 1010)


class EngineTests(unittest.TestCase):
    def test_checksums_and_pc_relative_address(self):
        boot = bytearray(1024)
        boot[:24] = bytes.fromhex("444f5300000000000000037043fa00024e75646f732e6c69")
        boot[24:30] = b"brary\0"
        boot[14:16] = pack(">H", 4)
        total = sum(int.from_bytes(boot[i:i+4], "big") for i in range(0, 1024, 4))
        checksum = 0xffffffff - (total % 0xffffffff)
        boot[4:8] = pack(">I", checksum)
        result = analyze(boot)
        self.assertEqual(result["boot_entry_offset"], 12)
        self.assertEqual(result["entry_pc_relative_lea"]["string"], "dos.library")
        boot[-1] ^= 1
        self.assertNotIn("boot_entry_offset", analyze(boot))

    def test_short_and_non_dos(self):
        self.assertEqual(analyze(b"DOS")["status"], "short_boot_block")
        self.assertEqual(analyze(bytes(1024))["status"], "unrecognized_boot_signature")

    def test_hardware_patterns(self):
        data = load_file(bytes.fromhex("33fc7fff00dff096 4df900dff000 3d7c0020009c"))
        result = analyze_file(data + bytes.fromhex("33fc000000dff09a"))
        self.assertEqual(result["file_offset"], 32)
        first, second = result["hardware"]["sites"]
        self.assertEqual(first["register"], "DMACON")
        self.assertEqual(second["following_write"]["register"], "INTREQ")
        self.assertEqual(second["following_write"]["file_offset"], 46)

    def test_header_bounds(self):
        file = load_file(bytes(12))
        self.assertIsNone(analyze_file(bytes(64)))
        for length in range(4, 44):
            self.assertNotEqual(analyze_file(file[:length])["status"], "first_code")
