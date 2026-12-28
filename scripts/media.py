"""Carve contiguous four-channel tracker modules and EA IFF media from bytes."""
from __future__ import annotations

import json
import re
import struct
import wave
import zlib
from pathlib import Path


def _word(data, pos):
    return int.from_bytes(data[pos:pos + 2], "big")


def _long(data, pos):
    return int.from_bytes(data[pos:pos + 4], "big")


def _chunks(data, start, end):
    """Yield (tag, payload start, payload end), checking IFF word alignment."""
    while start < end:
        if start + 8 > end:
            raise ValueError("short IFF chunk header")
        size = _long(data, start + 4)
        after = start + 8 + size
        padded = after + size % 2
        if padded > end:
            raise ValueError("IFF chunk exceeds parent")
        yield data[start:start + 4], start + 8, after
        start = padded


def _mod(data, signature):
    start = signature - 1080
    if start < 0:
        return None
    order_count = data[start + 950]
    if not 1 <= order_count <= 128:
        return None
    orders = data[start + 952:start + 952 + order_count]
    if max(orders) > 127:
        return None
    patterns = max(orders) + 1
    sample_bytes = 0
    for pos in range(start + 20, start + 950, 30):
        if data[pos + 24] > 15 or data[pos + 25] > 64:
            return None
        sample_bytes += 2 * _word(data, pos + 22)
    length = 1084 + 1024 * patterns + sample_bytes
    if start + length > len(data):
        return None
    return dict(kind="mod", offset=start, length=length, patterns=patterns,
                orders=order_count, sample_bytes=sample_bytes,
                signature=data[signature:signature + 4].decode("ascii"))


def _iff(data, start):
    end = start + 8 + _long(data, start + 4)
    form = data[start + 8:start + 12]
    if form not in (b"ILBM", b"8SVX", b"ANIM") or end > len(data):
        return None
    tags = {}
    frames = 0
    try:
        for tag, a, b in _chunks(data, start + 12, end):
            tags[tag] = (a, b)
            if tag == b"FORM" and data[a:a + 4] == b"ILBM":
                child = dict((t, (x, y)) for t, x, y in _chunks(data, a + 4, b))
                if b"BODY" not in child and b"DLTA" not in child:
                    return None
                frames += 1
    except ValueError:
        return None
    result = dict(kind=form.decode().lower(), offset=start, length=end - start)
    if form == b"ANIM":
        if not frames:
            return None
        result["frames"] = frames
    else:
        hdr, required = (b"BMHD", 20) if form == b"ILBM" else (b"VHDR", 20)
        a, b = tags.get(hdr, (0, 0))
        if b - a < required or b"BODY" not in tags:
            return None
        if form == b"ILBM":
            result.update(width=_word(data, a), height=_word(data, a + 2),
                          planes=data[a + 8], compression=data[a + 10])
            if not all(result[key] for key in ("width", "height", "planes")):
                return None
        else:
            result.update(rate=_word(data, a + 12), compression=data[a + 15])
    return result


def scan(data: bytes) -> list[dict]:
    """Report contiguous candidates. Nested ANIM frames belong to their container."""
    records = []
    position = 0
    while (start := data.find(b"FORM", position)) >= 0:
        record = _iff(data, start)
        if record:
            records.append(record)
            position = start + record["length"]
        else:
            position = start + 4
    for match in re.finditer(rb"M\.K\.|M!K!|4CHN|FLT4", data):
        record = _mod(data, match.start())
        if record:
            records.append(record)
    return sorted(records, key=lambda record: record["offset"])


def _row(body, pos, width, compressed):
    if not compressed:
        if pos + width > len(body):
            raise ValueError("short planar row")
        return body[pos:pos + width], pos + width
    row = bytearray()
    while len(row) < width:
        if pos >= len(body):
            raise ValueError("short ByteRun1 row")
        control = body[pos]
        pos += 1
        if control == 128:
            continue
        literal = control < 128
        count = control + 1 if literal else 257 - control
        used = count if literal else 1
        if pos + used > len(body) or len(row) + count > width:
            raise ValueError("invalid ByteRun1 row")
        row.extend(body[pos:pos + used] * (1 if literal else count))
        pos += used
    return row, pos


def _png_chunk(tag, payload):
    return struct.pack(">I", len(payload)) + tag + payload + struct.pack(">I", zlib.crc32(tag + payload))


def _image(chunks):
    h = chunks[b"BMHD"]
    if len(h) < 20:
        raise ValueError("short BMHD")
    width, height = struct.unpack_from(">HH", h)
    planes, mask, compression = h[8:11]
    mode = _long(chunks.get(b"CAMG", b""), 0)
    if (width * height > 2_000_000 or not width or not height or
            not 1 <= planes <= 8 or compression > 1 or mask > 2):
        raise ValueError("unsupported bitmap dimensions, planes, mask or compression")
    if mode & 0x800 or any(t in chunks for t in (b"PCHG", b"SHAM", b"CTBL")):
        raise ValueError("HAM or scanline palette preview unsupported")
    cmap = chunks.get(b"CMAP", b"")
    palette = [bytes(cmap[i:i + 3]) for i in range(0, len(cmap) - 2, 3)]
    if mode & 0x80 and planes == 6 and len(palette) >= 32:
        palette = palette[:32] + [bytes(c // 2 for c in rgb) for rgb in palette[:32]]
    if not palette:
        raise ValueError("no stored palette")
    transparent = _word(h, 12)
    stride = 2 * ((width + 15) // 16)
    pos = 0
    pixels = bytearray()
    for _ in range(height):
        rows = []
        for _ in range(planes + (mask == 1)):
            row, pos = _row(chunks[b"BODY"], pos, stride, compression)
            rows.append(row)
        pixels.append(0)
        for x in range(width):
            byte, bit = x // 8, 1 << (7 - x % 8)
            index = sum(1 << plane for plane in range(planes) if rows[plane][byte] & bit)
            if index >= len(palette):
                raise ValueError("color index outside stored palette")
            pixels.extend(palette[index])
            invisible = (mask == 1 and not (rows[-1][byte] & bit)) or (mask == 2 and index == transparent)
            pixels.append(0 if invisible else 255)
    header = struct.pack(">2I5B", width, height, 8, 6, 0, 0, 0)
    return (b"\x89PNG\r\n\x1a\n" + _png_chunk(b"IHDR", header) +
            _png_chunk(b"IDAT", zlib.compress(pixels)) + _png_chunk(b"IEND", b""))


def _fields(blob):
    return {tag: blob[a:b] for tag, a, b in _chunks(blob, 12, len(blob))}


def _preview(chunks, path):
    try:
        pixels = _image(chunks)
    except ValueError as exc:
        return str(exc)
    path.write_bytes(pixels)
    return "decoded"


def export(data: bytes, record: dict, directory: Path) -> None:
    """Save original candidate bytes and available previews to a fresh asset directory."""
    kind = record["kind"]
    if kind not in {"mod", "8svx", "ilbm", "anim"}:
        raise ValueError("unsupported media kind")
    start = record["offset"]
    blob = data[start:start + record["length"]]
    (directory / f"asset.{kind}").write_bytes(blob)
    details = {}
    if kind == "mod":
        pos = 1084 + record["patterns"] * 1024
        details["samples"] = []
        for index in range(31):
            header = 20 + 30 * index
            size = 2 * _word(blob, header + 22)
            if size:
                name = f"sample-{index + 1:02d}.s8"
                (directory / name).write_bytes(blob[pos:pos + size])
                details["samples"].append(dict(slot=index + 1, file=name, length=size,
                                               offset=pos, volume=blob[header + 25]))
                pos += size
    elif kind == "ilbm":
        details["preview"] = _preview(_fields(blob), directory / "preview.png")
    elif kind == "8svx":
        chunks = _fields(blob)
        hdr = chunks[b"VHDR"]
        channel = _long(chunks.get(b"CHAN", b""), 0)
        rate = _word(hdr, 12)
        if hdr[15] == 0 and hdr[14] == 1 and channel in (0, 2, 4) and rate:
            with wave.open(str(directory / "preview.wav"), "wb") as wav:
                wav.setparams((1, 1, rate, 0, "NONE", "not compressed"))
                wav.writeframes(bytes(b ^ 128 for b in chunks[b"BODY"]))
            details["preview"] = "decoded"
        else:
            details["preview"] = "requires single-octave uncompressed mono PCM and a positive rate"
    else:
        frames = []
        for tag, a, b in _chunks(blob, 12, len(blob)):
            if tag != b"FORM" or blob[a:a + 4] != b"ILBM":
                continue
            filename = f"frame-{len(frames):04d}"
            frame = blob[a - 8:b]
            (directory / (filename + ".ilbm")).write_bytes(frame)
            fields = _fields(frame)
            anhd = fields.get(b"ANHD", b"")
            info = dict(file=filename + ".ilbm", offset=a - 8, length=len(frame))
            if len(anhd) >= 20:
                info.update(operation=anhd[0], relative_ticks=_long(anhd, 14),
                            interleave=anhd[18])
            if {b"BMHD", b"BODY"}.issubset(fields) and info.get("operation", 0) == 0:
                info["preview"] = _preview(fields, directory / (filename + ".png"))
            else:
                info["preview"] = "dependent frame retained for replay"
            frames.append(info)
        details["frames"] = frames
    (directory / "media.json").write_text(json.dumps(details, indent=2) + "\n", encoding="utf-8")
