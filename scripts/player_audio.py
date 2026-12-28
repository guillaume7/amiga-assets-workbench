"""Render a bounded audition by running the recovered player's own 68000 routines."""

import argparse
from array import array
import hashlib
import json
from pathlib import Path
import sys
import tempfile
import wave

import machine68k as m68k

from ik_assets import DIGEST

RATE = 22050
CLOCK = 3546895
TICKS = 50
DOW = "017d93c197d3acbb8c932cef004d3d07a935ada2a297052e3b02572715a42734"


class Voice:
    def __init__(self):
        self.address = self.words = self.period = self.volume = 0
        self.enabled = False
        self.position = 0.0
        self.block = b""

    def latch(self, ram):
        length = (self.words or 65536) * 2
        if self.address + length > ram.get_ram_size_bytes():
            raise ValueError(f"unmapped DMA range at {self.address:#x}")
        self.block = ram.r_block(self.address, length)

    def mix(self, ram, samples):
        if not self.enabled or not self.period or not self.block:
            return
        step = CLOCK / (RATE * self.period)
        volume = min(self.volume, 64)
        pos = self.position
        block = self.block
        for i in range(len(samples)):
            if pos >= len(block):
                pos -= len(block)
                self.latch(ram)
                block = self.block
                pos %= len(block)
            byte = block[int(pos)]
            samples[i] += (byte if byte < 128 else byte - 256) * volume
            pos += step
        self.position = pos


def render(data, game, selector, ticks, file):
    ik = game == "ik-plus"
    if hashlib.sha256(data).hexdigest() != (DIGEST if ik else DOW):
        raise ValueError("player image revision mismatch")
    machine = m68k.Machine(m68k.CPUType.M68000, 1024)
    ram, cpu = machine.mem, machine.cpu
    voices = [Voice() for _ in range(4)]
    end = machine.create_execute_end("subroutine returned")
    trap = machine.traps.alloc(lambda *_: end)
    ram.w16(0x400, 0xA000 | trap)
    ram.w_block(0x600 if ik else 0x51762, data)

    def write(address, value):
        if address == 0xDFF096:
            for i, v in enumerate(voices):
                if not value & 1 << i:
                    continue
                enabled = bool(value & 0x8000)
                if enabled and not v.enabled:
                    v.latch(ram)
                    v.position = 0.0
                v.enabled = enabled
        elif 0xDFF0A0 <= address < 0xDFF0E0:
            channel, offset = divmod(address - 0xDFF0A0, 16)
            v = voices[channel]
            if offset == 0:
                v.address = value & 0xFFFFFE
            elif offset == 4:
                v.words = value
            elif offset == 6:
                v.period = value
            elif offset == 8:
                v.volume = value & 127

    def call(pc):
        ram.w32(0xEFFFC, 0x400)
        cpu.w_sp(0xEFFFC)
        cpu.w_pc(pc)
        if machine.execute(300000).result != end:
            raise ValueError(f"player did not return from {pc:#x}")

    try:
        # Both known players write sample pointers with MOVE.L.
        ram.set_special_range_write_funcs(0xDF0000, 1, write, write, write)
        ram.set_special_range_read_funcs(
            0xBF0000, 1, lambda _: 0, lambda _: 0, lambda _: 0
        )
        ram.set_special_range_write_funcs(
            0xBF0000, 1, lambda *_: None, lambda *_: None, lambda *_: None
        )
        if ik:
            ram.w16(0x626, 16)
        else:
            cpu.w_reg(m68k.Register.D0, selector)
            call(0x51762)
        with wave.open(str(file), "wb") as stream:
            stream.setparams((2, 2, RATE, 0, "NONE", "uncompressed"))
            for _ in range(ticks):
                call(0xD284 if ik else 0x51770)
                left, right = [0] * (RATE // TICKS), [0] * (RATE // TICKS)
                for i, voice in enumerate(voices):
                    voice.mix(ram, left if i in (0, 3) else right)
                frame = array("h", (v for pair in zip(left, right) for v in pair))
                if sys.byteorder != "little":
                    frame.byteswap()
                stream.writeframesraw(frame.tobytes())
    finally:
        machine.cleanup()


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("collection", type=Path)
    p.add_argument("--max-seconds", type=int, default=600)
    args = p.parse_args()
    if not 1 <= args.max_seconds <= 3600:
        p.error("choose a positive audition limit up to 3600 seconds")
    for game in ["ik-plus", "dogs-of-war"]:
        folder = args.collection / game
        if not (folder / "score.json").is_file():
            continue
        source = (
            folder / "ik-stage2.bin"
            if game == "ik-plus"
            else folder / "music-transfer.bin"
        )
        data = source.read_bytes()
        score = json.loads((folder / "score.json").read_text())
        for track in score["tracks"]:
            ticks = min(
                args.max_seconds * TICKS,
                max(e["start"] + e["duration"] for e in track["events"]),
            )
            name = f"player-{track['id']}.wav"
            with tempfile.TemporaryDirectory(dir=folder) as tmp:
                path = Path(tmp) / name
                render(data, game, track["id"], ticks, path)
                path.replace(folder / name)
            track["player_audio"] = dict(file=name, ticks=ticks, assumed_hz=TICKS)
            print(game, name, ticks, flush=True)
        (folder / "score.json").write_text(
            json.dumps(score, separators=(",", ":")) + "\n"
        )
