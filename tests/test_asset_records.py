import struct
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from dow_assets import initial_events, transfer


class AssetRecords(unittest.TestCase):
    def test_event_reader_respects_axis_thresholds_and_special_command(self):
        data = bytearray(10)
        struct.pack_into(">h", data, 8, 10)
        data.extend(bytes([9, 3, 0xbf, 0xb1, 10, 0xfc]))
        record = initial_events(data)
        self.assertEqual(record["ordinary_events"], [
            dict(body_offset=10, trigger=9, opcode=3, d5=291, d6=21)])
        self.assertEqual(record["stop_offset"], 14)
        self.assertEqual(record["stop"], "special_command_0xfc")

    def test_fixed_head_transfer_omits_eleventh_sector(self):
        disk = b"".join(bytes([n]) * 512 for n in range(44))
        payload = transfer(disk, 0, 1, 2)
        self.assertEqual(len(payload), 10240)
        self.assertEqual(list(payload[::512]), [*range(11,21), *range(33,43)])
