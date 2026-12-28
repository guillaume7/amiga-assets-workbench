"""Recover engine-selected resources from the documented Dogs of War disk revision."""
import argparse
import hashlib
import json
from pathlib import Path
import struct
import tempfile

from dow_stage import DISK, reconstruct
from inspect_disk import disks
from paula import write_preview


def transfer(image, cylinder, head, count):
    if head not in (0, 1) or count < 1 or not 0 <= cylinder <= 80 - count:
        raise ValueError("invalid fixed-head transfer")
    return b"".join(image[(2*c+head)*5632:(2*c+head)*5632+5120]
                    for c in range(cylinder, cylinder + count))


def crc16(data):
    crc = 0
    for byte in data:
        crc ^= byte
        for _ in range(8):
            crc = (crc >> 1) ^ (0xa001 if crc & 1 else 0)
    return crc


def arc_member(carrier):
    """ARC squeezed (method 4) using its Huffman tree, then DLE run expansion."""
    if carrier[:2] != b"\x1a\x04":
        raise ValueError("expected ARC method 4")
    packed, _, _, crc, size = struct.unpack_from("<IHHHI", carrier, 15)
    if packed < 2 or packed > len(carrier)-29 or size > 1_000_000:
        raise ValueError("invalid ARC lengths")
    data = carrier[29:29+packed]
    count, = struct.unpack_from("<H", data)
    if not 1 <= count <= 256 or 2 + count*4 > len(data):
        raise ValueError("invalid ARC tree")
    tree = list(struct.iter_unpack("<hh", data[2:2+count*4]))
    node, escape = 0, False
    output = bytearray()
    for byte in data[2+count*4:]:
        for shift in range(8):
            node = tree[node][(byte >> shift) & 1]
            if not -257 <= node < count:
                raise ValueError("invalid ARC node")
            if node >= 0:
                continue
            value = -node-1
            node = 0
            if value == 256:
                if escape or len(output) != size or crc16(output) != crc:
                    raise ValueError("ARC length, escape or CRC mismatch")
                return bytes(output), {"stored_name": carrier[2:15].split(b"\0")[0].decode("ascii"),
                                       "packed_bytes": packed, "crc16": f"{crc:04x}"}
            if escape:
                if value:
                    if not output:
                        raise ValueError("empty ARC run")
                    output.extend([output[-1]]*(value-1))
                else:
                    output.append(144)
                escape = False
            elif value == 144:
                escape = True
            else:
                output.append(value)
            if len(output) > size:
                raise ValueError("ARC output exceeds declared length")
    raise ValueError("missing ARC end symbol")


def initial_events(body):
    """Trace the first event stream until a special command needs another handler."""
    # 0x654e reads a word at body+8 after the segment counter advances to zero.
    start, = struct.unpack_from(">h", body, 8)
    if not 0 <= start < len(body):
        raise ValueError("first event stream outside mission body")
    pos = start
    events = []
    while pos < len(body):
        trigger = body[pos]
        if trigger == 0xff:
            reason = "end_marker"
            break
        if pos + 2 > len(body):
            raise ValueError("missing event opcode")
        opcode = body[pos + 1]
        if opcode >= 0xea:
            reason = f"special_command_0x{opcode:02x}"
            break
        if pos + 4 > len(body):
            raise ValueError("short ordinary event")
        x, y = body[pos + 2:pos + 4]
        # The two signed-extension thresholds differ in the MC68000 routine.
        events.append(dict(body_offset=pos, trigger=trigger, opcode=opcode,
                           d5=100 + (x-256 if x > 0xbf else x),
                           d6=100 + (y-256 if y > 0xb0 else y)))
        pos += 4
    else:
        reason = "declared_body_end"
    return dict(body_offset=start, ordinary_events=events, stop=reason, stop_offset=pos)


def recover(image, destination=None):
    stage = reconstruct(image)
    records = []

    def record(name, data, **evidence):
        row = dict(file=name, size=len(data), sha256=hashlib.sha256(data).hexdigest(), **evidence)
        records.append(row)
        if destination:
            (destination / name).write_bytes(data)

    def descriptor(at):
        c, h, n = struct.unpack_from(">3H", stage, at)
        return transfer(image, c, h, n), dict(descriptor_offset=at, cylinder=c, head=h, cylinders=n)

    for slot, at in enumerate([0xd71e, 0xdffc, 0xe006, 0xe010]):
        bank, source = descriptor(at)
        member, details = arc_member(bank)
        record(f"graphics-{slot}.bin", member, **details, **source)

    # $982e loads the world map and shop together. $a6e6 copies 4000 groups.
    record("shop.bin", transfer(image, 66, 0, 13)[0x189c:0x189c+32000],
           cylinder=66, head=0, cylinders=13, disk_bank_offset=0x189c, cpu_start=0x62de8)
    sample_bank, source = descriptor(0xd728)
    sample_base, = struct.unpack_from(">I", stage, 0xd72e)
    for slot in range(9):
        start, stop = struct.unpack_from(">II", stage, 0x8e3a+8*slot)
        offset = start - sample_base
        if not 28 <= offset < stop-sample_base <= len(sample_bank):
            raise ValueError("invalid sound range")
        # CD0E toggles bit 7 after loading the bank. Paula receives signed PCM.
        pcm = bytes(b ^ 128 for b in sample_bank[offset:stop-sample_base])
        record(f"sfx-{slot}.s8", pcm, cpu_start=start, cpu_end=stop, disk_bank_offset=offset,
               paula_period=0x2bb, pointer_entry=0x8e3a+8*slot, **source)

        if destination:
            records[-1]["wav_preview"] = write_preview(destination / f"sfx-{slot}.wav", pcm, 0x2bb)

    music, source = descriptor(0xd732)
    record("music-transfer.bin", music, **source, cpu_start=0x51762,
           boundary="whole transfer, includes player code; exact song spans unknown")

    # Stage 0xc33e sets up a separate transfer for the presentation routine.
    presentation = transfer(image, 13, 0, 17)
    record("presentation.bin", presentation, cylinder=13, head=0, cylinders=17,
           cpu_start=0x6154c, boundary="whole presentation transfer")
    first = 0x75d1e - 0x6154c
    pcm = bytes(b ^ 128 for b in presentation[first:first + 2 * 0x571])
    record("presentation.s8", pcm, cpu_start=0x75d1e, disk_bank_offset=first,
           paula_period=0x1f3, cylinder=13, head=0, cylinders=17)
    if destination:
        records[-1]["wav_preview"] = write_preview(destination / "presentation.wav", pcm, 0x1f3)

    terrain_names = []
    for slot in range(3):
        data, source = descriptor(0xe062 + slot*6)
        declared, = struct.unpack_from(">I", data, 2)
        if data[:2] != b"\x60\x1a" or declared != 0x1188:
            raise ValueError("unexpected graphics header")
        name = f"graphics-small-{slot}.bin"
        record(name, data[28:28+declared], **source, disk_bank_offset=28)
        terrain_names.append(name)

    for slot in range(12):
        at = 0xdf46+8*slot
        bg, graphic, layout, flags = struct.unpack_from(">4H", stage, at)
        data, source = descriptor(0xe0c8+6*(layout-1))
        declared = struct.unpack_from(">I", data, 2)[0] if data[:2] == b"\x60\x1a" else None
        name = f"mission-{slot:02d}.bin"
        info = dict(mission_row_offset=at, selector=layout, background=f"graphics-{bg+1}.bin",
                    small_graphic=terrain_names[graphic], parameter_word=flags, **source)
        if declared is not None:
            if 28+declared > len(data):
                raise ValueError("layout length exceeds transfer")
            info["declared_body_bytes"] = declared
            info["initial_event_stream"] = initial_events(data[28:28+declared])
            info["first_table_words"] = list(struct.unpack_from(">11H", data, 28))
        record(name, data, **info, boundary="whole engine-selected disk transfer")
    return {"disk_sha256": DISK, "coordinate_system": "offsets in corrected first stage",
            "resources": records}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("--out", type=Path, help="new directory for resources and manifest")
    args = parser.parse_args()
    for _, image in disks(args.archive):
        if hashlib.sha256(image).hexdigest() != DISK:
            continue
        if args.out:
            if args.out.exists():
                parser.error("output already exists")
            with tempfile.TemporaryDirectory(dir=args.out.parent) as tmp:
                stage = Path(tmp)/"resources"
                stage.mkdir()
                manifest = recover(image, stage)
                (stage/"manifest.json").write_text(json.dumps(manifest, indent=2)+"\n")
                stage.rename(args.out)
            print(args.out/"manifest.json")
        else:
            print(json.dumps(recover(image), indent=2))
        return
    parser.error("matching disk revision absent")


if __name__ == "__main__":
    main()
