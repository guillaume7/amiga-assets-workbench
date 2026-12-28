"""Inventory code-referenced assets in the unpacked IK+ revision."""
import argparse
import hashlib
import json
from pathlib import Path
import struct
import tempfile

from paula import write_preview

BASE = 0x600
DIGEST = "0040eb10593d1c8884506f952e6659c530554c3550498071c9e9fa0828d8f863"


def inspect(data):
    if hashlib.sha256(data).hexdigest() != DIGEST:
        raise ValueError("expected the documented IK+ stage from ik_unpack.py")

    def u16(address):
        return struct.unpack_from(">H", data, address - BASE)[0]

    def u32(address):
        return struct.unpack_from(">I", data, address - BASE)[0]

    def span(address, length):
        offset = address - BASE
        if offset < 0 or offset + length > len(data):
            raise ValueError(f"unmapped span at {address:#x}")
        return dict(address=address, offset=offset, length=length,
                    sha256=hashlib.sha256(data[offset:offset + length]).hexdigest())

    samples = []
    for slot in range(18):
        start = u32(0x342ca + 4 * slot)
        end = u32(0x3434a + 4 * slot)
        words = ((end - start) >> 1) & 0x7ffe
        samples.append(dict(slot=slot, data=span((0x343ca + start) & ~1, words * 2),
                            table_length=end - start, default_period=0x166, volume=64))

    banks = [span(u32(site), 200 * 160) for site in (0x1bda, 0x1be4, 0x1bee)]
    frames = []
    for name, row, height, count in (("draw_19b58", 0, 14, 20),
                                     ("draw_19b58_alternate", 14, 14, 20),
                                     ("draw_199ba", 31, 4, 12)):
        frames.append(dict(site=name, bank_address=0x1ca5c, first_row=row, rows=height,
                           columns=count, width=16, column_source_stride=8, row_stride=160,
                           layout="per 16-pixel column, four big-endian plane words"))

    state_bases = [0xd5d4, 0xd612, 0xd650, 0xd68e]
    orders = []
    patterns = set()
    for channel, state in enumerate(state_bases):
        start = u32(state + 0x1e)
        address = start
        while u32(address):
            patterns.add(u32(address))
            address += 4
        orders.append(dict(channel=channel, state_address=state, data=span(start, address + 4 - start),
                           count=(address - start) // 4))

    commands = {4: 4, 12: 4, 16: 8, 20: 12, 24: 0, 28: 0, 32: 2, 36: 0, 40: 0}
    instruments = set()
    pattern_records = []
    for start in sorted(patterns):
        address, notes = start, 0
        while True:
            op = u16(address)
            address += 2
            if op > 100:
                notes += 1
                address += 2  # period followed by duration
            elif op in (0, 8):
                break
            else:
                if op == 4:
                    instruments.add(u32(address))
                address += commands[op]
        pattern_records.append(dict(data=span(start, address - start), notes=notes))

    descriptors = []
    for address in sorted(instruments):
        mode = u16(address)
        descriptor = dict(data=span(address, 14 if mode else 8), mode=mode)
        for label, field in ([("attack", 2), ("repeat", 8)] if mode else [("sample", 2)]):
            pointer, words = u32(address + field), u16(address + field + 4)
            descriptor[label] = dict(stored_pointer=pointer, data=span(pointer & ~1, 2 * words))
        descriptors.append(descriptor)

    return dict(stage_sha256=DIGEST, base=BASE, sfx=samples, graphics_banks=banks,
                frame_groups=frames, music=dict(orders=orders, patterns=pattern_records,
                instruments=descriptors),
                period_note="AUD3PER starts at 358. State byte $678 == 7 keeps 358; "
                            "state 5 computes 420 - 2*byte[$69c] + (byte[$608] & 7) "
                            "in 16-bit arithmetic. Other states "
                            "use two masked subroutine returns, 314 + (a & 63) + (b & 15).")


def export(stage, report, destination):
    def save(name, span):
        start = span["offset"]
        (destination / name).write_bytes(stage[start:start + span["length"]])
        span["file"] = name

    for row in report["sfx"]:
        save(f"sfx-{row['slot']:02d}.s8", row["data"])
        raw = destination / row["data"]["file"]
        row["wav_preview"] = write_preview(raw.with_suffix(".wav"), raw.read_bytes(), row["default_period"])
    for bank in report["graphics_banks"]:
        save(f"bank-{bank['address']:05x}.bin", bank)
    for group in ("orders", "patterns", "instruments"):
        for record in report["music"][group]:
            span = record["data"]
            save(f"{group}-{span['address']:05x}.bin", span)
            for key in ("sample", "attack", "repeat"):
                if key in record:
                    sample = record[key]["data"]
                    save(f"instrument-{sample['address']:05x}-{sample['length']}.s8", sample)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("stage", type=Path)
    parser.add_argument("--out", type=Path, help="new directory for native asset ranges and manifest")
    args = parser.parse_args()
    try:
        stage = args.stage.read_bytes()
        report = inspect(stage)
        if args.out:
            if args.out.exists():
                parser.error("output already exists")
            with tempfile.TemporaryDirectory(dir=args.out.parent) as tmp:
                destination = Path(tmp) / "resources"
                destination.mkdir()
                export(stage, report, destination)
                (destination / "manifest.json").write_text(json.dumps(report, indent=2) + "\n")
                destination.rename(args.out)
            print(args.out / "manifest.json")
        else:
            print(json.dumps(report, indent=2))
    except (ValueError, OSError) as exc:
        parser.exit(1, f"{exc}\n")
