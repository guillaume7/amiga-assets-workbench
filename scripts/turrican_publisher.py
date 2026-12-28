"""Render the embedded Rainbow Arts presentation using the RA-I routines and blits."""
from array import array
import hashlib
from pathlib import Path
import struct
import sys
import wave
import zlib

import machine68k as m68k
from media import _png_chunk
from player_audio import Voice, RATE, TICKS

# One planar byte becomes eight byte-sized palette indices in display order.
EXPAND = [int.from_bytes(bytes((n >> i) & 1 for i in range(7, -1, -1)), "big") for n in range(256)]
SCREEN = 0x383c8
WIDTH, HEIGHT = 320, 220


def screen_pixels(data, width, height):
    size = width * height // 8
    if width % 8 or len(data) != 4 * size:
        raise ValueError("invalid four-plane image")
    planes = [memoryview(data)[i*size:(i+1)*size] for i in range(4)]
    return b"".join((EXPAND[a] | (EXPAND[b] << 1) | (EXPAND[c] << 2) |
                     (EXPAND[d] << 3)).to_bytes(8, "big") for a,b,c,d in zip(*planes))


def png(frames, width, height, palette, step=1):
    """Emit indexed PNG or APNG from equal-sized images and PAL tick delays."""
    out = bytearray(b"\x89PNG\r\n\x1a\n")
    out.extend(_png_chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 3, 0, 0, 0)))
    out.extend(_png_chunk(b"PLTE", palette))
    animated = len(frames) > 1
    if animated:
        out.extend(_png_chunk(b"acTL",struct.pack(">II",len(frames),0)))
    seq = 0
    for i, frame in enumerate(frames):
        if animated:
            out.extend(_png_chunk(b"fcTL", struct.pack(">IIIIIHHBB",seq,width,height,0,0,step,50,0,0)))
            seq += 1
        data = zlib.compress(b"".join(b"\0" + frame[y:y+width] for y in range(0,len(frame),width)))
        if i:
            out.extend(_png_chunk(b"fdAT", struct.pack(">I",seq)+data))
            seq += 1
        else:
            out.extend(_png_chunk(b"IDAT",data))
    out.extend(_png_chunk(b"IEND",b""))
    return out


class Publisher:
    def __init__(self, bank):
        self.machine = m68k.Machine(m68k.CPUType.M68000, 1024)
        self.ram, self.cpu = self.machine.mem, self.machine.cpu
        self.ram.w_block(0x30000, bank)
        self.end = self.machine.create_execute_end("return")
        trap = self.machine.traps.alloc(lambda *_: self.end)
        self.ram.w16(0xff000, 0xa000 | trap)
        self.regs = {}
        self.voices = [Voice(),Voice()]
        # machine68k stores C callbacks. Keep the Python callables alive through execution.
        self.read_custom = (lambda _: 0, lambda addr: 0xf000 if addr == 0xdff006 else 0, lambda _: 0)
        self.write_custom = (self.write_byte, self.write, self.write)
        self.read_cia = (lambda _: 255, lambda _: 65535, lambda _: 0xffffffff)
        self.write_cia = (lambda *_: None,) * 3
        self.ram.set_special_range_read_funcs(0xdf0000, 1, *self.read_custom)
        self.ram.set_special_range_write_funcs(0xdf0000, 1, *self.write_custom)
        self.ram.set_special_range_read_funcs(0xbf0000, 1, *self.read_cia)
        self.ram.set_special_range_write_funcs(0xbf0000, 1, *self.write_cia)

    def write_byte(self,address,value):
        if address in (0xdff0a9,0xdff0b9):
            self.write(address-1,value)

    def write(self,address,value):
        reg = address - 0xdff000
        self.regs[reg] = value
        if reg == 0x58:
            self.blit(value)
        elif reg == 0x96:
            for channel, voice in enumerate(self.voices):
                if value & (1 << channel):
                    enabled = bool(value & 0x8000)
                    if enabled and not voice.enabled:
                        voice.latch(self.ram)
                        voice.position = 0.0
                    voice.enabled = enabled
        elif 0xa0 <= reg < 0xc0:
            channel, offset = divmod(reg - 0xa0, 16)
            voice = self.voices[channel]
            if offset == 0:
                voice.address = value
            elif offset == 4:
                voice.words = value
            elif offset == 6:
                voice.period = value
            elif offset == 8:
                voice.volume = min(value & 127, 64)

    def blit(self,size):
        regs,ram = self.regs,self.ram
        columns, rows = size & 63, size >> 6
        mode = regs[0x40] & 0xff
        if mode not in (0xaa,0xf0,0xca):
            raise ValueError(f"unrecognized publisher blit {mode:#x}")
        sources = {0xaa:(0x48,), 0xf0:(0x50,), 0xca:(0x48,0x4c,0x50)}[mode]
        pointers = {reg:regs[reg] for reg in (*sources,0x54)}
        previous_a = previous_b = 0
        for _ in range(rows):
            for x in range(columns):
                if mode == 0xaa:
                    result = ram.r16(pointers[0x48])
                else:
                    a = ram.r16(pointers[0x50])
                    if x==0:a &= regs.get(0x44,0xffff)
                    if x==columns-1:a &= regs.get(0x46,0xffff)
                    sa = ((previous_a << 16 | a) >> (regs[0x40] >> 12)) & 0xffff
                    previous_a = a
                    if mode == 0xf0:
                        result = sa
                    else:
                        b = ram.r16(pointers[0x4c])
                        sb = ((previous_b << 16 | b) >> (regs[0x42] >> 12)) & 0xffff
                        previous_b = b
                        result = (sa & sb) | (~sa & ram.r16(pointers[0x48]))
                ram.w16(pointers[0x54], result)
                for reg in pointers:
                    pointers[reg] += 2
            for reg,mod in ((0x48,0x60),(0x4c,0x62),(0x50,0x64),(0x54,0x66)):
                if reg in pointers:
                    value = regs.get(mod,0)
                    pointers[reg] += value - (0x10000 if value & 0x8000 else 0)
        regs.update(pointers)

    def call(self, pc, interrupt=False):
        self.cpu.w_sr(0x2000)
        stack=0xff100
        if interrupt:
            self.ram.w16(stack,0x2000)
            self.ram.w32(stack+2,0xff000)
        else:
            self.ram.w32(stack,0xff000)
        self.cpu.w_sp(stack)
        self.cpu.w_pc(pc)
        if self.machine.execute(5000000).result != self.end:
            raise ValueError(f"publisher routine {pc:#x} did not return")

    def audio(self):
        channels = [[0] * (RATE//TICKS) for _ in self.voices]
        for voice, channel in zip(self.voices,channels):
            voice.mix(self.ram,channel)
        samples = array("h", (v for pair in zip(*channels) for v in pair))
        if sys.byteorder != "little":
            samples.byteswap()
        return samples.tobytes()


def export(banks, folder, records):
    record = records["RA-I"]
    bank = (banks / record["file"]).read_bytes()
    if hashlib.sha256(bank).hexdigest() != "cd61b86391d100f1a6752a7d1adc031f8f5560ad948962906e3ed86c05ecd467":
        raise ValueError("RA-I presentation revision mismatch")
    palette = bytearray()
    for i in range(16):
        color = struct.unpack_from(">H", bank, 0xddc+4*i)[0]
        palette.extend(((color >> shift) & 15)*17 for shift in (8,4,0))
    publisher = Publisher(bank)
    frames, spark, audio = [], [], bytearray()
    try:
        # The boot loader skips RA-I's entry in this disk revision. Call the module's
        # own initializer and drive its installed level-3 interrupt at nominal PAL speed.
        publisher.call(0x3016a)
        for t in range(550):
            handler = publisher.ram.r32(0x6c)
            if handler not in (0x3025a,0x302b0):
                raise ValueError(f"unexpected publisher vector {handler:#x}")
            publisher.call(handler, interrupt=True)
            audio.extend(publisher.audio())
            if t % 5 == 0 or t == 549:
                raw = publisher.ram.r_block(SCREEN, 4*40*220)
                frames.append(screen_pixels(raw,WIDTH,HEIGHT))
    finally:
        publisher.machine.cleanup()
    for i in range(10):
        start = 0xe80 + i * 448
        spark.append(screen_pixels(bank[start:start+448],32,28))
    paths = ["publisher-card.png","publisher-sequence.png","publisher-spark.png","publisher-effects.wav"]
    for path, data in zip(paths,[png(frames[-1:],WIDTH,HEIGHT,palette),
                                 png(frames[:-1],WIDTH,HEIGHT,palette,5),png(spark,32,28,palette)]):
        (folder/path).write_bytes(data)
    with wave.open(str(folder/paths[3]),"wb") as wav:
        wav.setparams((2,2,RATE,0,"NONE","uncompressed"))
        wav.writeframes(audio)
    source = dict(disk=record["disk"],source="raw",offset=record["offset"],length=record["length"])
    return [dict(category=category,label=label,file=record["file"],sources=[source],
                 description=description,previews=[file])
            for category,label,file,description in (
                ("Artwork","Rainbow Arts publisher card",paths[0],"Final four-plane image from the embedded publisher module."),
                ("Animation","Rainbow Arts publisher sequence",paths[1],"The RA-I module's display interrupt and blits, sampled every fifth nominal PAL tick. The boot branch in this revision skips the presentation."),
                ("Animation","Publisher sparkle",paths[2],"Ten source poses from RA-I +$e80. Each pose has four planes of 32 × 28 pixels."),
                ("Sound effects","Rainbow Arts publisher effects",paths[3],"Two Paula channels driven by the embedded presentation. Nominal 50 Hz updates and a fixed beam position for its noise modulation."))]
