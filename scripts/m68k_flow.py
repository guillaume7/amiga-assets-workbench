"""Static direct control-flow inspection of one contiguous MC68000 image."""
from collections import deque
from hashlib import sha256

import capstone
from capstone import m68k_const as m68k

from engine import CUSTOM, REGISTERS


# Add graphics registers to the boot scanner's table for subsystem lookups.
GRAPHICS_REGISTERS = {
    0x002: "DMACONR", 0x01c: "INTENAR", 0x01e: "INTREQR",
    0x044: "BLTAFWM", 0x046: "BLTALWM",
    0x060: "BLTCMOD", 0x062: "BLTBMOD", 0x064: "BLTAMOD", 0x066: "BLTDMOD",
    0x104: "BPLCON2", 0x108: "BPL1MOD", 0x10a: "BPL2MOD",
}
for start, symbol in ((0x048, "BLTC"), (0x04c, "BLTB"),
                      (0x050, "BLTA"), (0x054, "BLTD")):
    GRAPHICS_REGISTERS[start] = symbol + "PTH"
    GRAPHICS_REGISTERS[start + 2] = symbol + "PTL"
for index in range(8):
    for start, symbol in ((0x0e0, f"BPL{index + 1}"), (0x120, f"SPR{index}")):
        GRAPHICS_REGISTERS[start + 4 * index] = symbol + "PTH"
        GRAPHICS_REGISTERS[start + 4 * index + 2] = symbol + "PTL"
    for displacement, suffix in enumerate(("POS", "CTL", "DATA", "DATB")):
        GRAPHICS_REGISTERS[0x140 + 8 * index + 2 * displacement] = f"SPR{index}{suffix}"


def absolute(operand):
    if operand.address_mode == m68k.M68K_AM_ABSOLUTE_DATA_LONG:
        return operand.imm & 0xffffffff
    if operand.address_mode == m68k.M68K_AM_ABSOLUTE_DATA_SHORT:
        signed_word = ((operand.imm & 0xffff) ^ 0x8000) - 0x8000
        return signed_word & 0xffffffff
    return None


def references(instruction):
    """Report direct effective addresses and their Amiga hardware identities."""
    addresses, hardware = [], []
    name = instruction.mnemonic.split(".")[0]
    for index, operand in enumerate(instruction.operands):
        address = absolute(operand)
        mode = "absolute"
        if operand.address_mode == m68k.M68K_AM_PCI_DISP and name in ("lea", "pea", "jmp", "jsr"):
            address = (instruction.address + 2 + operand.mem.disp) & 0xffffffff
            mode = "pc_relative"
        if address is None:
            continue
        addresses.append(dict(operand=index, mode=mode, address=address))
        bus = address & 0xffffff
        if CUSTOM <= bus < CUSTOM + 512:
            register = REGISTERS.get(bus - CUSTOM) or GRAPHICS_REGISTERS.get(bus - CUSTOM)
            hardware.append(dict(operand=index, address=address, bus_address=bus,
                                 chip="custom", register=register))
        elif bus & 0xfff0ff in (0xbfe001, 0xbfd000):
            hardware.append(dict(operand=index, address=address, bus_address=bus,
                                 chip="CIA-A" if bus & 1 else "CIA-B",
                                 register_index=(bus >> 8) & 15))
    return addresses, hardware


def successors(instruction):
    """Emit direct or unknown edges. A call continuation assumes a possible return."""
    pc = instruction.address
    next_pc = (pc + instruction.size) & 0xffffffff
    name = instruction.mnemonic.split(".")[0]
    operands = instruction.operands
    if operands and operands[-1].address_mode == m68k.M68K_AM_BRANCH_DISPLACEMENT:
        target = (pc + 2 + operands[-1].br_disp.disp) & 0xffffffff
        if name == "bsr":
            return [("call", target), ("continuation", next_pc)]
        if name == "bra":
            return [("jump", target)]
        return [("branch", target), ("fallthrough", next_pc)]
    if name in ("jmp", "jsr"):
        operand = operands[0]
        target = absolute(operand)
        if operand.address_mode == m68k.M68K_AM_PCI_DISP:
            target = (pc + 2 + operand.mem.disp) & 0xffffffff
        if name == "jsr":
            return [("call", target), ("continuation", next_pc)]
        return [("jump", target)]
    if name in ("rts", "rtr", "rte"):
        return [("return", None)]
    if name in ("trap", "illegal", "stop"):
        return [(name, None)]
    if name in ("trapv", "chk"):
        return [("exception", None), ("fallthrough", next_pc)]
    return [("next", next_pc)]


def inspect_flow(data: bytes, base: int, entry: int, limit: int) -> dict:
    """Follow statically resolved edges from entry using 32-bit logical addresses."""
    if base < 0 or base + len(data) > 2**32:
        raise ValueError("mapped image must fit the 32-bit logical address space")
    if entry % 2 or not base <= entry < base + len(data):
        raise ValueError("entry must be even and inside the image")
    if limit < 1:
        raise ValueError("instruction limit must be positive")
    decoder = capstone.Cs(capstone.CS_ARCH_M68K,
                          capstone.CS_MODE_BIG_ENDIAN | capstone.CS_MODE_M68K_000)
    decoder.detail = True
    queue = deque([entry])
    discovered = {entry}
    leaders = {entry}
    records = {}
    edges, stops = [], []
    while queue and len(records) < limit:
        pc = queue.popleft()
        offset = pc - base
        # Capstone 5 substitutes $aa bytes for missing extension words and
        # reports a clipped size. Decode with lookahead, then check real extent.
        window = data[offset:offset + 24]
        ins = next(decoder.disasm(window.ljust(24, b"\0"), pc, count=1), None)
        if ins is None or not ins.id or ins.size > len(window) or len(window) < 2:
            reason = "undecodable"
            if len(window) < 2 or (ins and ins.size > len(window)):
                reason = "truncated"
            stops.append(dict(address=pc, offset=offset, reason=reason))
            continue
        refs, hardware = references(ins)
        records[pc] = dict(address=pc, offset=offset, bytes=ins.bytes.hex(),
                           mnemonic=ins.mnemonic, operands=ins.op_str,
                           references=refs, hardware=hardware)
        for kind, target in successors(ins):
            edges.append(dict(source=pc, kind=kind, target=target))
            if target is None:
                continue
            if kind != "next":
                leaders.add(target)
            if target not in discovered:
                discovered.add(target)
                if base <= target < base + len(data) and not target % 2:
                    queue.append(target)
                else:
                    reason = "odd_target" if target % 2 else "outside_image"
                    stops.append(dict(address=target, reason=reason))

    # Group after traversal so a backward branch can split an existing run.
    blocks = []
    for address in sorted(records):
        end = address + len(records[address]["bytes"]) // 2
        if not blocks or address in leaders or address != blocks[-1]["end_exclusive"]:
            blocks.append(dict(start=address, end_exclusive=end, instruction_count=1))
        else:
            blocks[-1]["end_exclusive"] = end
            blocks[-1]["instruction_count"] += 1
    return dict(architecture="MC68000", decoder=f"capstone {capstone.__version__}",
                sha256=sha256(data).hexdigest(), image_bytes=len(data), base=base,
                entry=entry, limit=limit, instructions=list(records.values()),
                blocks=blocks, edges=edges, stops=stops, pending=list(queue),
                limitations=["Direct static flow from the selected entry only.",
                             "Indirect transfers, exception vectors and register-based hardware addresses are unresolved.",
                             "Call continuation edges assume the call may return."])
