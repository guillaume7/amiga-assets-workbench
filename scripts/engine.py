"""Static facts from a classic boot block or a reconstructed Amiga load file."""
import hashlib
import struct

BOOT_BYTES = 1024
CUSTOM = 0xDFF000
MAX_SITES = 128
MASK32 = 0xFFFFFFFF


def longword(data, offset):
    return struct.unpack_from(">I", data, offset)[0]


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def analyze(data: bytes) -> dict:
    """Describe the first two sectors. Offsets in this result are disk offsets."""
    boot = data[:BOOT_BYTES]
    result = {"boot_bytes": len(boot), "boot_sha256": sha256(boot)}
    if len(boot) != BOOT_BYTES:
        return {**result, "status": "short_boot_block"}
    total = sum(value for value, in struct.iter_unpack(">I", boot))
    while total > MASK32:
        total = (total & MASK32) + (total >> 32)
    result.update(signature_hex=boot[:4].hex(), checksum_valid=total == MASK32,
                  stored_checksum=longword(boot, 4))
    if boot[:3] != b"DOS":
        return {**result, "status": "unrecognized_boot_signature"}
    result.update(status="dos_header", dos_type=boot[3], root_block_field=longword(boot, 8))
    if result["checksum_valid"]:
        result["boot_entry_offset"] = 12
    # LEA d16(PC),An at the documented entry often points to an OS resident name.
    opcode, displacement = struct.unpack_from(">Hh", boot, 12)
    if opcode & 0xF1FF == 0x41FA:
        target = 14 + displacement
        result["entry_pc_relative_lea"] = {"register": f"a{(opcode >> 9) & 7}",
                                            "target_disk_offset": target}
        if 0 <= target < BOOT_BYTES and boot.startswith(b"dos.library\0", target):
            result["entry_pc_relative_lea"]["string"] = "dos.library"
    return result


REGISTERS = {
    0x024: "DSKLEN", 0x040: "BLTCON0", 0x042: "BLTCON1", 0x058: "BLTSIZE",
    0x080: "COP1LCH", 0x082: "COP1LCL", 0x084: "COP2LCH", 0x086: "COP2LCL",
    0x088: "COPJMP1", 0x08A: "COPJMP2", 0x096: "DMACON", 0x09A: "INTENA",
    0x09C: "INTREQ", 0x09E: "ADKCON", 0x100: "BPLCON0", 0x102: "BPLCON1",
}
for channel in range(4):
    for index, suffix in enumerate(("LCH", "LCL", "LEN", "PER", "VOL", "DAT")):
        REGISTERS[0xA0 + 16 * channel + 2 * index] = f"AUD{channel}{suffix}"
for color in range(32):
    REGISTERS[0x180 + 2 * color] = f"COLOR{color:02d}"


def hardware_sites(data, start, end):
    """Match selected aligned opcodes in one CODE body. No reachability implied."""
    total = 0
    sites = []
    for pos in range(start, end - 5, 2):
        op = struct.unpack_from(">H", data, pos)[0]
        if op == 0x33FC and pos + 8 <= end:
            value, addr = struct.unpack_from(">HI", data, pos + 2)
            register = REGISTERS.get(addr - CUSTOM)
            if register is None:
                continue
            site = {"encoding": "move.w #imm,abs.l", "register": register,
                    "immediate": value, "address": addr}
        elif op & 0xF1FF == 0x41F9 and longword(data, pos + 2) == CUSTOM:
            base = (op >> 9) & 7
            site = {"encoding": "lea abs.l,An", "address": CUSTOM, "base_register": f"a{base}"}
            # Only propagate into the immediately following instruction.
            if pos + 12 <= end:
                next_op, value, disp = struct.unpack_from(">HHh", data, pos + 6)
                if next_op == (0x317C | base << 9) and disp in REGISTERS:
                    site["following_write"] = {"file_offset": pos + 6, "register": REGISTERS[disp],
                                               "immediate": value, "address": CUSTOM + disp}
        else:
            continue
        total += 1
        if len(sites) < MAX_SITES:
            sites.append({"file_offset": pos, **site})
    return {"total_candidates": total, "sites": sites}


def analyze_file(data: bytes):
    """Inspect the first segment of a load file, returning None for other files."""
    if data[:4] != b"\x00\x00\x03\xf3":
        return None
    result = {"format": "HUNK_HEADER", "sha256": sha256(data)}
    pos = 4
    try:
        # Resident-library names are length-prefixed arrays of longwords.
        while True:
            words = longword(data, pos)
            pos += 4
            if words == 0:
                break
            pos += words * 4
        table, first, last = struct.unpack_from(">III", data, pos)
        pos += 12
        if first > last or last >= table or (last - first + 1) > (len(data) - pos) // 4:
            return {**result, "status": "invalid_hunk_table"}
        result["first_hunk"] = first
        result["last_hunk"] = last
        for index in range(first, last + 1):
            flags_size = longword(data, pos)
            pos += 4
            if index == first:
                allocation = (flags_size & 0x3FFFFFFF) * 4
            if flags_size >> 30 == 3:
                pos += 4  # extended allocation flags
        kind, words = struct.unpack_from(">II", data, pos)
        pos += 8
    except struct.error:
        return {**result, "status": "truncated_header"}
    if kind != 1001:
        return {**result, "status": "unsupported_first_record", "record_id": kind}
    length = words * 4
    if length > allocation or length > len(data) - pos:
        return {**result, "status": "invalid_first_code_length"}
    return {**result, "status": "first_code", "file_offset": pos, "byte_length": length,
            "hardware": hardware_sites(data, pos, pos + length)}
