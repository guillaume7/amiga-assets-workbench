"""Decode the six Turrican II music banks, menu selectors and native effect commands."""
from array import array
import argparse
import ctypes
from ctypes.util import find_library
import hashlib
import json
import os
from pathlib import Path
import re
import struct
import sys
import tempfile
import wave

RATE = 22050
MENU_PAGES = (0x595E, 0x5A18, 0x5AD8, 0x5BBC, 0x5CED, 0x5DA5, 0x5E6B)
SELECTORS = (None, 0x57CE, 0x57EE, 0x580E, 0x582E, 0x584E)


def u32(data, offset):
    return struct.unpack_from(">I", data, offset)[0]


def sha(data):
    return hashlib.sha256(data).hexdigest()


def source_ref(bank):
    return dict(disk=bank["disk"], source="raw", offset=bank["offset"], length=bank["length"])


def split_bank(banks, world, data):
    if world:
        level = (banks / f"L{world}-1.bin").read_bytes()
        smpl_addr, mdat_addr = struct.unpack_from(">II", level, 12)
        end = len(data)
    else:
        intro = (banks / "INTR.bin").read_bytes()
        mdat_addr, smpl_addr = u32(intro, 0x3FC), u32(intro, 0x402)
        # INTR clears the player's BSS at $418c2 and calls its HUNK_CODE at $3f522.
        end = 0x3F522 - 32 - smpl_addr
        if data[end:end + 4] != bytes.fromhex("000003f3"):
            raise ValueError("title player HUNK header mismatch")
    offset = mdat_addr - smpl_addr
    if data[offset:offset + 10] != b"TFMX-SONG ":
        raise ValueError(f"MUS{world} loader does not point to a TFMX score")
    return data[offset:end], data[:offset]


def menu(intro, world):
    page = intro[MENU_PAGES[world]:MENU_PAGES[world+1]]
    titles = re.findall(rb" ([1-6])  - ([ -~]+)", page)
    result = {}
    for key, label in titles:
        i = int(key) - 1
        selector = i if not world else struct.unpack_from(">H", intro, SELECTORS[world] + 2*i)[0]
        if selector >= 32:
            raise ValueError("invalid music menu selector")
        result[selector] = label.decode("ascii").strip().title()
    return result


def pack_track(score, samples, selector):
    """The TFMX-MOD container can select the original slot without renumbering subtunes."""
    start = 20 + len(score)
    return (b"TFMX-MOD" + struct.pack("<III", start, start + len(samples), 0)
            + score + samples + struct.pack("<BHHH", 0, 1, 0, selector))


class Decoder:
    def __init__(self):
        path = os.environ.get("TFMX_DECODER_LIBRARY") or find_library("tfmxaudiodecoder")
        if not path:
            raise RuntimeError("Set TFMX_DECODER_LIBRARY to the libtfmxaudiodecoder shared library")
        self.lib = ctypes.CDLL(path)
        ptr, integer = ctypes.c_void_p, ctypes.c_int
        for name, result, args in (
            ("new", ptr, []), ("delete", None, [ptr]), ("init", integer, [ptr, ptr, integer, integer]),
            ("duration", ctypes.c_uint32, [ptr]), ("mixer_init", None, [ptr] + [integer] * 5),
            ("buffer_fill", None, [ptr, ptr, integer]),
        ):
            fn = getattr(self.lib, "tfmxdec_" + name)
            fn.argtypes, fn.restype = args, result

    def render(self, blob, destination, cap=None):
        obj = self.lib.tfmxdec_new()
        try:
            if not self.lib.tfmxdec_init(obj, blob, len(blob), 0):
                raise ValueError("TFMX decoder rejected the recovered module")
            ms = self.lib.tfmxdec_duration(obj)
            if ms > 900000 and cap is None:
                raise ValueError(f"unresolved TFMX duration of {ms} ms")
            self.lib.tfmxdec_mixer_init(obj, RATE, 16, 2, 0, 75)
            frames = max(1, RATE * (min(ms, cap) if cap else ms) // 1000)
            buffer = ctypes.create_string_buffer(16384)
            audible = False
            with wave.open(str(destination), "wb") as stream:
                stream.setparams((2, 2, RATE, 0, "NONE", "PCM"))
                while frames:
                    count = min(frames, len(buffer) // 4)
                    self.lib.tfmxdec_buffer_fill(obj, buffer, count * 4)
                    chunk = buffer.raw[:count*4]
                    if sys.byteorder == "big":
                        words = array("h", chunk)
                        words.byteswap()
                        chunk = words.tobytes()
                    audible |= chunk.count(0) != len(chunk)
                    stream.writeframesraw(chunk)
                    frames -= count
            return ms, audible
        finally:
            self.lib.tfmxdec_delete(obj)


def play_effect(main, bank, selector, ticks=150):
    """Invoke the original four-channel effect API at a nominal PAL game tick."""
    import machine68k as m68k
    from player_audio import Voice

    machine = m68k.Machine(m68k.CPUType.M68000, 1024)
    ram, cpu = machine.mem, machine.cpu
    returned = machine.create_execute_end("return")
    voices = [Voice() for _ in range(4)]

    def write(address, value):
        if address == 0xDFF096:
            for i, voice in enumerate(voices):
                if value & (1 << i):
                    enabled = bool(value & 0x8000)
                    if enabled and not voice.enabled:
                        voice.latch(ram)
                        voice.position = 0.0
                    voice.enabled = enabled
        elif 0xDFF0A0 <= address < 0xDFF0E0:
            i, register = divmod(address - 0xDFF0A0, 16)
            voice = voices[i]
            if register == 0:
                voice.address = value & 0xFFFFFE
            elif register == 4:
                voice.words = value
            elif register == 6:
                voice.period = value
            elif register == 8:
                voice.volume = value & 127

    def call(pc, d0=None):
        if d0 is not None:
            cpu.w_reg(m68k.Register.D0, d0)
        ram.w32(0xEFFFC, 0x400)
        cpu.w_sp(0xEFFFC)
        cpu.w_pc(pc)
        if machine.execute(300000).result != returned:
            raise ValueError(f"Turrican II callback at {pc:#x} did not return")

    try:
        ram.w_block(0xC0, main)
        ram.w_block(0x40000, bank)
        trap = machine.traps.alloc(lambda *_: returned)
        ram.w16(0x400, 0xA000 | trap)
        ram.set_special_range_write_funcs(0xDF0000, 1, write, write, write)
        ram.set_special_range_read_funcs(0xDF0000, 1, *([lambda _: 0] * 3))
        ram.set_special_range_read_funcs(0xBF0000, 1, *([lambda _: 0] * 3))
        ram.set_special_range_write_funcs(0xBF0000, 1, *([lambda *_: None] * 3))
        cpu.w_reg(m68k.Register.D1, 0x40000)
        call(0x1F024, 0x40000 + bank.index(b"TFMX-SONG "))
        call(0x1F018)
        call(0x1F01C, 0xFF)
        call(0x1F04C, selector)
        samples = array("h")
        for _ in range(ticks):
            call(0x1F014)
            frame = [0] * (RATE // 50)
            for voice in voices:
                voice.mix(ram, frame)
            samples.extend(frame)
        last = next((i for i in range(len(samples)-1, -1, -1) if samples[i]), -1)
        if sys.byteorder == "big":
            samples.byteswap()
        return samples[:min(len(samples), last + 1 + RATE // 25)].tobytes() if last >= 0 else b""
    finally:
        machine.cleanup()


def title_probe(score, command):
    # The title uses its own seven-channel mixer. Sequence just the dispatched
    # note (INTR +$4108/+4158) with its instrument, key and detune intact.
    data = bytearray(score)
    tracks, patterns = struct.unpack_from(">II", data, 0x1D0)
    # Use a spare pattern index; retain pattern zero for decoder variant detection.
    pattern_slot = 1
    struct.pack_into(">I", data, patterns + 4*pattern_slot, len(data))
    data.extend(command + bytes.fromhex("f3ff0000 f0000000"))
    data[tracks:tracks + 16] = bytes([pattern_slot, 0]) + bytes.fromhex("ff00") * 7
    for offset in (0x100, 0x140, 0x180):
        struct.pack_into(">H", data, offset, 0)
    return bytes(data)


def audio_assets(banks, output):
    banks, output = Path(banks), Path(output)
    records = {b["name"]: b for b in json.loads((banks/"banks.json").read_text())}
    intro = (banks/"INTR.bin").read_bytes()
    main = (banks/"MAIN.bin").read_bytes()
    if sha(main) != "1c5f135d8cd7ad60ccd98a89076ad87cba35cbd3b141a77df7be712f66cf4a2c":
        raise ValueError("unsupported Turrican II resident player revision")
    decoder = Decoder()
    entries, effects = [], {}
    for world in range(6):
        name = f"MUS{world}"
        bank = (banks / records[name]["file"]).read_bytes()
        score, samples = split_bank(banks, world, bank)
        # Preserve the two loader-selected spans independently of the replay wrapper.
        score_file = f"mdat.mus{world}"
        sample_file = f"smpl.mus{world}"
        (output/score_file).write_bytes(score)
        (output/sample_file).write_bytes(samples)
        parts = [{"label": f"{name} score", "file": score_file},
                 {"label": f"{name} samples", "file": sample_file}]
        track_offset = u32(score, 0x1D0)
        titles = menu(intro, world)
        slots = list(titles)
        seen = set()
        for sel in range(32):
            step, end, speed = [struct.unpack_from(">H", score, o + sel*2)[0] for o in (0x100,0x140,0x180)]
            if 0 < step <= end < 0x1FF and (step,end,speed) not in seen and sel not in slots:
                slots.append(sel)
            seen.add((step,end,speed))
        for sel in slots:
            label = titles.get(sel, f"World {world} · cue {sel:02d}")
            key = f"tfmx-{world}-{sel:02d}"
            blob = pack_track(score, samples, sel)
            (output/(key+".tfmx")).write_bytes(blob)
            ms, audible = decoder.render(blob, output/(key+".wav"))
            if not audible:
                raise ValueError(f"silent song: {label}")
            entries.append(dict(category="Music", label=label, file=key+".tfmx", sha256=sha(blob),
                                description=f"{name} · TFMX selector {sel} · score at bank +{len(samples):#x} · "
                                            f"stereo replay, {ms/1000:.2f} seconds.",
                                sources=[source_ref(records[name])], previews=[key+".wav"], downloads=parts))
        for sel in range((track_offset - 0x200) // 8):
            begin = 0x200 + 8*sel
            descriptor = score[begin:begin+8]
            key = f"sfx-{world}-{sel:02d}"
            cat = "Intro" if not world else f"World {world}"
            if not world and sel == 17:
                # The two observed INTR call sites request 0..15 and 16.
                continue
            if world:
                pcm = play_effect(main, bank, sel)
                # Same numeric slot can resolve to different macros/samples across worlds.
                fingerprint = (sel, sha(pcm) if pcm else descriptor.hex())
                if fingerprint in effects:
                    item = effects[fingerprint]
                    item["sources"].append(source_ref(records[name]))
                    item["variants"].append(dict(bank=name, command=descriptor.hex(), bank_offset=len(samples)+begin))
                    continue
                previews = []
                if pcm:
                    with wave.open(str(output/(key+".wav")), "wb") as wav:
                        wav.setparams((1,2,RATE,0,"NONE","PCM"))
                        wav.writeframes(pcm)
                    previews.append(key+".wav")
                info = "Resident 68000 effect dispatch, isolated mono audition up to 3 seconds, nominal 50 Hz."
                if not pcm:
                    info = "No audible output during the isolated 3-second dispatch."
            else:
                blob = pack_track(title_probe(score, descriptor[:4]), samples, 0)
                _, audible = decoder.render(blob, output/(key+".wav"), cap=3000)
                previews = [key+".wav"] if audible else []
                info = "Intro effect note and macro, isolated 3-second TFMX audition."
            item = dict(category="Sound effects" if previews else "Effect commands",
                        label=f"{cat} · effect {sel:02d}", file=key+".json",
                        description=info, sources=[source_ref(records[name])], previews=previews, downloads=parts,
                        variants=[dict(bank=name, command=descriptor.hex(), bank_offset=len(samples)+begin)])
            if world:
                effects[fingerprint] = item
            entries.append(item)
    # MAIN $630 synthesizes a loader tune header and relocates its only waveform.
    start = 0x1EC40 - 0xC0
    score = bytearray(256) + main[start+32:start+32+820]
    score[:10] = b"TFMX-SONG "
    samples = bytes(0x404) + main[start:start+32]
    blob = pack_track(score, samples, 0)
    (output/"loader.tfmx").write_bytes(blob)
    _, audible = decoder.render(blob, output/"loader.wav")
    if not audible:
        raise ValueError("silent loader tune")
    entries.append(dict(category="Music", label="Disk loader", file="loader.tfmx", sha256=sha(blob),
                        description="MAIN $630 relocates 32 sample bytes and 205 score longwords. "
                                    "Replay uses zero-initialized scratch RAM and a reconstructed TFMX header.",
                        sources=[source_ref(records["MAIN"])], previews=["loader.wav"]))
    for item in entries:
        if "variants" in item:
            variants = item.pop("variants")
            if len(variants) > 1:
                worlds = ", ".join(v["bank"][-1] for v in variants)
                item["label"] = item["label"].replace("World " + worlds[0], "Worlds " + worlds)
            raw = (json.dumps(variants, indent=2) + "\n").encode()
            (output/item["file"]).write_bytes(raw)
            item["sha256"] = sha(raw)
    return entries


def publish(banks, gallery):
    """Render privately, then replace the collection descriptor after its assets exist."""
    from turrican_publisher import export as publisher

    descriptor = gallery / "game.json"
    expected = "dde1df7493ef4b27fa89fb5dc7936199dc368ef114f6da51fac71bda698a624b"
    from turrican_banks import DISKS
    gallery_info = json.loads(descriptor.read_text())
    if gallery_info.get("input_sha256") != expected and gallery_info.get("disk_sha256") != list(DISKS):
        raise ValueError("the gallery must contain the matched Turrican II ZIP import")
    records = {b["name"]: b for b in json.loads((banks/"banks.json").read_text())}
    for r in records.values():
        if sha((banks/r["file"]).read_bytes()) != r["sha256"]:
            raise ValueError(f"source hash mismatch for {r['name']}")
    with tempfile.TemporaryDirectory(dir=gallery.parent) as tmp:
        stage = Path(tmp)
        entries = audio_assets(banks, stage)
        entries.extend(publisher(banks, stage, records))
        (stage/"RA-I.bin").write_bytes((banks/"RA-I.bin").read_bytes())
        manifest = json.loads(descriptor.read_text())
        keys = {(item["category"], item["label"], item["file"]) for item in entries}
        manifest["assets"] = [a for a in manifest["assets"]
                              if (a["category"], a["label"], a["file"]) not in keys] + entries
        for item in entries:
            for name in [item["file"], *item["previews"]]:
                if not (stage/name).is_file():
                    raise ValueError(f"missing exported file {name}")
        for asset in stage.iterdir():
            asset.replace(gallery / asset.name)
        new_descriptor = stage / "game.json"
        new_descriptor.write_text(json.dumps(manifest, indent=2) + "\n")
        new_descriptor.replace(descriptor)
    return entries


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("banks", type=Path, help="directory produced by turrican_banks.py")
    parser.add_argument("gallery", type=Path, help="existing Turrican II gallery")
    args = parser.parse_args()
    entries = publish(args.banks, args.gallery)
    for category in ("Music", "Sound effects", "Effect commands"):
        print(category, sum(item["category"] == category for item in entries))
