import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
try:
    from m68k_flow import inspect_flow
except ModuleNotFoundError as e:
    if e.name != "capstone":
        raise
    inspect_flow = None


@unittest.skipUnless(inspect_flow, "requires Capstone 5")
class FlowTests(unittest.TestCase):
    def flow(self, raw, limit=100):
        return inspect_flow(bytes.fromhex(raw), 0x1000, 0x1000, limit)

    def test_direct_and_computed_calls(self):
        r = self.flow("6104 4e90 4e75 4efa fffa")
        edges = [(e["source"], e["kind"], e["target"]) for e in r["edges"]]
        self.assertIn((0x1000, "call", 0x1006), edges)
        self.assertIn((0x1002, "call", None), edges)
        self.assertIn((0x1006, "jump", 0x1002), edges)
        self.assertIn((0x1002, "continuation", 0x1004), edges)

    def test_dbcc_and_limit(self):
        r = self.flow("4e71 51c8 fffc 4e75", limit=2)
        self.assertIn({"source": 0x1002, "kind": "branch", "target": 0x1000}, r["edges"])
        self.assertEqual(r["pending"], [0x1006])

    def test_clip_and_pseudo(self):
        for raw, reason in [("4e", "truncated"), ("4ef9 1234", "truncated"),
                            ("ffff", "undecodable")]:
            r = self.flow(raw)
            self.assertFalse(r["instructions"])
            self.assertEqual(r["stops"][0]["reason"], reason)

    def test_custom_chip_and_immediate(self):
        r = self.flow("203c 00df f096 33fc 0020 00df f096 4e75")
        self.assertEqual(r["instructions"][0]["hardware"], [])
        hit, = r["instructions"][1]["hardware"]
        self.assertEqual((hit["operand"], hit["register"]), (1, "DMACON"))

    def test_pc_relative_asset_pointer_is_not_a_jump(self):
        r = self.flow("41fa 0006 4e75 0000 dead")
        first = r["instructions"][0]
        self.assertEqual(first["references"], [{"operand": 0, "mode": "pc_relative", "address": 0x1008}])
        self.assertEqual([i["address"] for i in r["instructions"]], [0x1000, 0x1004])

    def test_absolute_short_and_indirect_index(self):
        self.assertEqual(self.flow("4ef8 8000")["edges"][0]["target"], 0xffff8000)
        self.assertIsNone(self.flow("4efb 0000")["edges"][0]["target"])
