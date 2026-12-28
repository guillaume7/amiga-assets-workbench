"""Decode the indexed graphics records of the matched Turrican II floppy banks."""
import hashlib
import json
from pathlib import Path
import struct
import zlib

from media import _png_chunk


LAYOUT = Path(__file__).resolve().parents[1] / "references/turrican-graphics.json"


def read_colors(data, offset, count):
    words = struct.unpack_from(f">{count}H", data, offset)
    if max(words) > 0xfff:
        raise ValueError(f"invalid OCS palette at {offset:#x}")
    return bytes(((word >> shift) & 15) * 17 for word in words for shift in (8, 4, 0))


def frame_pixels(frame, width, height, planes, mode):
    """Combine the planes into one byte per indexed pixel."""
    row_bytes = width // 8
    pixels = bytearray(width * height)
    for y in range(height):
        for xbyte in range(row_bytes):
            for plane in range(planes):
                if mode == "planar":  # consecutive plane rows
                    src = (y * planes + plane) * row_bytes + xbyte
                elif mode == "chunky":  # consecutive whole planes
                    src = (plane * height + y) * row_bytes + xbyte
                elif mode == "amiga_sprite":
                    if (width, planes) != (32, 4):
                        raise ValueError("unexpected attached sprite shape")
                    pair = (xbyte // 2) * 2 + plane // 2
                    src = (pair * height + y) * 4 + 2 * (plane % 2) + xbyte % 2
                else:
                    raise ValueError(mode)
                value = frame[src]
                start = y * width + xbyte * 8
                for bit in range(8):
                    if value & (128 >> bit):
                        pixels[start + bit] |= 1 << plane
    return pixels


def preview(frame, g, palette):
    width, height, planes = (g[k] for k in ("width", "height", "planes"))
    mode = g["mode"]
    pixels = frame_pixels(frame, width, height, planes, mode)
    if max(pixels) >= len(palette) // 3:
        raise ValueError(f"pixel exceeds palette in {g['name']}")
    alpha = b""
    if g["mask"] == "bitplane":
        size = width * height * planes // 8
        mask = frame_pixels(frame[size:], width, height,
                            planes if mode == "planar" else 1, mode)
        transparent = len(palette) // 3
        for i, opaque in enumerate(mask):
            if not opaque:
                pixels[i] = transparent
        alpha = bytes([255]) * transparent + bytes([0])
        palette += bytes(3)
    elif g["mask"] == "color_zero":
        alpha = bytes([0])
    rows = range(height - 1, -1, -1) if g["flip_y"] else range(height)
    data = b"".join(b"\0" + pixels[y*width:(y+1)*width] for y in rows)
    header = struct.pack(">2I5B", width, height, 8, 3, 0, 0, 0)
    return (b"\x89PNG\r\n\x1a\n" + _png_chunk(b"IHDR", header) + _png_chunk(b"PLTE", palette)
            + (_png_chunk(b"tRNS", alpha) if alpha else b"")
            + _png_chunk(b"IDAT", zlib.compress(data)) + _png_chunk(b"IEND", b""))


def category(bank, record):
    name = record['description'].lower()
    if bank == "IDAT":
        return "Title artwork"
    if bank == "EDAT":
        return "Ending artwork"
    if bank == "MAIN" and record["name"] in {
            "statusbar", "statusnumbers", "scorenumbers", "statusflash",
            "statusline", "loadingrid", "overlay", "overlayask", "score", "lives"}:
        return "HUD and text"
    if any(term in name for term in ("tile", "background", "water anim")):
        return "Scenery details"
    if any(term in name for term in ("projectile", "blast", "smoke", "laser", "explosion",
                                     "burst", "fire", "pickup", "shield", "invulnerab")):
        return "Effects and pickups"
    return "Actors"


def export(bank_dir, out):
    """Export each mapped frame group and link it to its original disk extent."""
    bank_dir, out = Path(bank_dir), Path(out)
    layout = json.loads(LAYOUT.read_text())
    manifest = {b["name"]: b for b in json.loads((bank_dir / "banks.json").read_text())}
    banks, palettes = {}, {}
    for bank, spec in layout.items():
        data = (bank_dir / manifest[bank]["file"]).read_bytes()
        if hashlib.sha256(data).hexdigest() != manifest[bank]["sha256"]:
            raise ValueError(f"{bank} does not match the bank inventory")
        banks[bank] = data
        for name, p in spec["palettes"].items():
            palettes[name] = read_colors(data, p["offset"], p["length"])
    assets = []
    for bank, spec in layout.items():
        b = manifest[bank]
        for i, g in enumerate(spec['graphics']):
            start = g["offset"]
            extra = (g["planes"] if g["mode"] == "planar" else 1) if g["mask"] == "bitplane" else 0
            stride = g["width"] * g["height"] * (g["planes"] + extra) // 8
            end = start + stride * g["count"]
            data = banks[bank][start:end]
            if len(data) != end - start:
                raise ValueError(f"truncated {bank} frame group {i}")
            stem = f"gfx-{bank.lower()}-{i:03}"
            source = stem + ".bin"
            (out / source).write_bytes(data)
            if g["palette"] == "bw":
                shades = 1 << g["planes"]
                palette = b"".join(bytes([i * 255 // (shades-1)]) * 3 for i in range(shades))
            else:
                palette = palettes[g["palette"]]
            frames = []
            for n in range(g["count"]):
                name = f"{stem}-{n:03}.png"
                (out / name).write_bytes(preview(data[n*stride:(n+1)*stride], g, palette))
                frames.append(name)
            origin = dict(disk=b["disk"], source="raw", offset=b["offset"], length=b["length"])
            if b["codec"] == "raw":
                origin.update(offset=b["offset"] + start, length=len(data))
            palette_note = ("Diagnostic grayscale." if g["palette"] == "bw" else
                            f"Bank palette {g['palette']}.")
            assets.append(dict(category=category(bank, g), label=bank+" · "+g["description"],
                               description=(f"{g['width']} × {g['height']}, {g['planes']} planes, "
                                            f"{g['count']} frame(s). {palette_note} "
                                            f"{bank} decoded bytes {start:#x}–{end-1:#x}."),
                               file=source, previews=frames, sources=[origin],
                               sha256=hashlib.sha256(data).hexdigest(), bank=bank,
                               bank_offset=start, frame_bytes=stride, frame_count=g['count']))
    return assets
