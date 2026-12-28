"""Decode native sequence events in two identified Amiga game music images."""

import argparse
import hashlib
import heapq
import json
from pathlib import Path
import struct

from ik_assets import inspect as ik_assets


class Memory:
    def __init__(self, data, base):
        self.data = data
        self.base = base

    def read(self, address, fmt):
        offset = address - self.base
        if not 0 <= offset <= len(self.data) - struct.calcsize(fmt):
            raise ValueError(f"unmapped music field at {address:#x}")
        return struct.unpack_from(fmt, self.data, offset)[0]

    def word(self, address):
        return self.read(address, ">H")

    def long(self, address):
        return self.read(address, ">I")


def ik_score(data):
    inventory = ik_assets(data)
    mem = Memory(data, inventory["base"])
    music = inventory["music"]
    samples = []
    for instrument in music["instruments"]:
        initial = instrument.get("attack", instrument.get("sample"))["data"]
        repeat = instrument.get("repeat")

        def file(span):
            return f"instrument-{span['address']:05x}-{span['length']}.s8"

        sample = dict(
            id=instrument["data"]["address"],
            file=file(initial),
            offset=0,
            length=initial["length"],
            address=initial["address"],
        )
        if repeat:
            span = repeat["data"]
            sample.update(
                repeat_file=file(span), repeat_offset=0, repeat_length=span["length"]
            )
        samples.append(sample)
    lengths = {4: 4, 12: 4, 16: 8, 20: 12, 24: 0, 28: 0, 32: 2, 36: 0, 40: 0}
    events = []
    for order in music["orders"]:
        tick = 0
        instrument = None
        for index in range(order["count"]):
            address = mem.long(order["data"]["address"] + index * 4)
            while True:
                start = address
                opcode = mem.word(address)
                address += 2
                if opcode in (0, 8):
                    break
                if opcode > 100:
                    duration = mem.word(address)
                    events.append(
                        dict(
                            channel=order["channel"],
                            start=tick,
                            duration=duration,
                            period=opcode,
                            address=start,
                            sample=instrument,
                        )
                    )
                    tick += duration
                    address += 2
                else:
                    if opcode == 32:
                        tick += mem.word(address)
                    if opcode == 4:
                        instrument = mem.long(address)
                    address += lengths[opcode]
    return dict(
        samples=samples,
        tracks=[
            dict(
                id=0,
                label="Four-channel order lists",
                time_unit="sequencer steps",
                events=sorted(events, key=lambda e: (e["start"], e["channel"])),
            )
        ],
        limitations=[
            "One traversal of each initial order list. Periods are note-on values. "
            "Envelope, pitch modulation, SFX arbitration and exact wall-clock timing are unverified."
        ],
    )


BASE = 0x51762


def dow_score(data):
    expected = "017d93c197d3acbb8c932cef004d3d07a935ada2a297052e3b02572715a42734"
    if hashlib.sha256(data).hexdigest() != expected:
        raise ValueError("unrecognized Dogs of War music transfer")
    mem = Memory(data, BASE)
    samples = []
    address = 0x53076
    for index in range(10):
        length, divisor = mem.long(address), mem.word(address + 4)
        start = address + 6
        repeat = mem.read(0x51F3C + index * 12 + 4, ">i")
        sample = dict(
            id=index,
            address=start,
            file="music-transfer.bin",
            offset=start - BASE,
            length=length,
            period_multiplier=0x369E99 // divisor,
            declared_divisor=divisor,
        )
        if repeat >= 0:
            sample.update(
                repeat_offset=start - BASE + repeat, repeat_length=length - repeat
            )
        samples.append(sample)
        address = start + length

    def read_byte(address):
        return mem.read(address, ">B")

    def run_song(slot):
        record = 0x51FB4 + slot * 10
        tempo = read_byte(record)
        transpose = 0
        ready = [(0, i) for i in range(4)]
        voices = []
        events = []
        for i in range(4):
            order = BASE + mem.word(record + 2 + 2 * i)
            voices.append(
                dict(
                    order=order,
                    index=0,
                    pc=BASE + mem.word(order),
                    sample=None,
                    duration=None,
                    transpose=0,
                    visited=set(),
                    stop=None,
                )
            )
        # A player dispatch can change shared tempo/transpose before later channels.
        while ready:
            tick, channel = heapq.heappop(ready)
            s = voices[channel]
            for _ in range(4096):
                pc = s["pc"]
                op = read_byte(pc)
                s["pc"] += 1
                if op < 0x80:
                    sample, dur = s["sample"], s["duration"]
                    if sample is None or dur is None or dur < 1:
                        raise ValueError("note before sample or duration init")
                    index = (op + s["transpose"] + transpose) & 255
                    period = (
                        mem.word(0x51E5A + index * 2)
                        * samples[sample]["period_multiplier"]
                        >> 10
                    )
                    events.append(
                        dict(
                            channel=channel,
                            start=tick,
                            duration=dur,
                            period=period,
                            address=pc,
                            sample=sample,
                            note_index=index,
                        )
                    )
                    heapq.heappush(ready, (tick + dur, channel))
                    break
                if op >= 0xE0:
                    s["duration"] = (op - 0xDF) * tempo
                elif op >= 0xB0:
                    s["sample"] = op - 0xB0
                elif op >= 0x90:
                    continue  # envelope and arpeggio selectors take no stream operands
                elif op == 0x80:
                    s["index"] += 1
                    target = mem.word(s["order"] + 2 * s["index"])
                    if not target:
                        s["stop"] = "order loop"
                        break
                    s["pc"] = BASE + target
                elif op in (0x82, 0x83):
                    # Silence or rearm/hold. Neither dispatches a fresh note-on.
                    heapq.heappush(ready, (tick + s["duration"], channel))
                    break
                elif op == 0x84:
                    s["stop"] = "stop command"
                    ready.clear()
                    break
                elif op == 0x89:
                    order = BASE + mem.word(s["pc"])
                    key = (pc, order)
                    if key in s["visited"]:
                        s["stop"] = "order redirect loop"
                        break
                    s["visited"].add(key)
                    s.update(order=order, index=-1, pc=s["pc"] + 2)
                elif op in (0x81, 0x85, 0x86, 0x87, 0x88, 0x8A, 0x8B):
                    count = {
                        0x81: 2,
                        0x85: 1,
                        0x86: 2,
                        0x87: 0,
                        0x88: 1,
                        0x8A: 1,
                        0x8B: 1,
                    }[op]
                    if op == 0x85:
                        transpose = read_byte(s["pc"])
                    elif op == 0x88:
                        s["transpose"] = read_byte(s["pc"])
                    elif op == 0x8A:
                        tempo = read_byte(s["pc"])
                    s["pc"] += count
                else:
                    raise ValueError(f"unknown command {op:#x} at {pc:#x}")
            else:
                raise ValueError("zero-time command cycle")
        return dict(
            id=slot,
            label=f"Subtune {slot}",
            time_unit="sequencer steps",
            descriptor_address=record,
            events=events,
            ends=[s["stop"] or "global stop" for s in voices],
        )

    return dict(
        samples=samples,
        tracks=[run_song(i) for i in range(8)],
        limitations=[
            "Finite initial pass of each native selector. Pitch is the initial Paula period. "
            "Vibrato, slides, envelopes, held-note transitions, repeats and the interrupt rate "
            "need runtime verification."
        ],
    )


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("game", choices=["ik-plus", "dogs-of-war"])
    p.add_argument("source", type=Path)
    args = p.parse_args()
    data = args.source.read_bytes()
    result = (ik_score if args.game == "ik-plus" else dow_score)(data)
    result.update(
        version=1, game=args.game, source_sha256=hashlib.sha256(data).hexdigest()
    )
    print(json.dumps(result, separators=(",", ":")))
