"""Reconstruct the loader directory and execute the matched Turrican II depackers."""
import argparse
import hashlib
import json
from pathlib import Path
import struct

from inspect_disk import disks as disk_members

DISKS = (
    "eec620b2f31adbec37cde9a6cf8e04742c4613637745aeb1b05c293eafe7a682",
    "4b9b4628da27c872de1a67d6033062b1e789251236658a5b8fe5ee6e23f1c8c1",
)


def digest(blob):
    return hashlib.sha256(blob).hexdigest()


def depack(blob, main, loader, pp20=False):
    import machine68k as m68k

    machine = m68k.Machine(m68k.CPUType.M68000, 2048)
    ram, cpu = machine.mem, machine.cpu
    packed, dest, scratch = 0x80000, 0x100000, 0x180000
    try:
        # MAIN's loader calls $dcc with A0=packed, A1=output, A2=scratch.
        # The boot loader's $605ac PowerPacker routine uses A1=end and A2=output.
        if pp20:
            ram.w_block(0x60000, loader)
            pc = 0x605ac
            out_len = int.from_bytes(blob[-4:-1], "big")
            a1, a2 = packed + len(blob), dest
        else:
            ram.w_block(0xc0, main)
            pc = 0xdcc
            out_len = int.from_bytes(blob[:4], "big")
            a1, a2 = dest, scratch
        if not 0 < out_len < 0x70000:
            raise ValueError(f"invalid unpacked length {out_len}")
        ram.w_block(packed, blob)
        cpu.w_reg(m68k.Register.A0, packed)
        cpu.w_reg(m68k.Register.A1, a1)
        cpu.w_reg(m68k.Register.A2, a2)
        end = machine.create_execute_end("depacker returned")
        trap = machine.traps.alloc(lambda *_: end)
        ram.w16(0x1e0000, 0xa000 | trap)
        ram.w32(0x1ffff0, 0x1e0000)
        cpu.w_sp(0x1ffff0)
        cpu.w_pc(pc)
        if machine.execute(300000000).result != end:
            raise ValueError(f"depacker did not return, PC {cpu.r_pc():#x}")
        return bytes(ram.r_block(dest, out_len))
    finally:
        machine.cleanup()


def extract(disks, folder):
    if tuple(map(digest, disks)) != DISKS:
        raise ValueError("Turrican II disk revision or disk order mismatch")
    folder.mkdir(parents=True, exist_ok=True)
    records = []
    main = disks[0][0x6cf0:0x272c8]
    loader = disks[0][0x400:0xc00]
    for i in range(30):
        entry = 0x1600 + 16 * i
        tag, address, length, flags = struct.unpack_from(">4sIII", disks[0], entry)
        tag = tag.decode("ascii")
        disk, offset = int(address >> 24 == 255), address & 0xffffff
        packed = disks[disk][offset:offset + length]
        codec = "raw" if tag in ("MAIN", "MUS0") else "PP20" if tag == "RA-I" else "T2"
        data = packed if codec == "raw" else depack(packed, main, loader, pp20=codec == "PP20")
        name = tag + ".bin"
        (folder / name).write_bytes(data)
        records.append(dict(name=tag, file=name, disk=disk, offset=offset, length=length,
                            directory_offset=entry, flags=flags, codec=codec,
                            packed_sha256=digest(packed), size=len(data), sha256=digest(data)))
    (folder / "banks.json").write_text(json.dumps(records, indent=2) + "\n")
    return records


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("archive", type=Path)
    p.add_argument("--out", type=Path, required=True)
    a = p.parse_args()
    extract([d for _, d in disk_members(a.archive)], a.out)
