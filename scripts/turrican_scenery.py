"""Decode the world headers, terrain and illustrated intro of the matched Turrican II disks."""
import json
from pathlib import Path
import struct

from PIL import Image

BASE = 0x20700


def u32(data, offset):
    return struct.unpack_from(">I", data, offset)[0]


def palette(data, offset):
    colors = struct.unpack_from(">16H", data, offset)
    if max(colors) > 0xfff:
        raise ValueError(f"invalid OCS palette at {offset:#x}")
    return [17 * ((color >> shift) & 15) for color in colors for shift in (8, 4, 0)]


def indexed(width, height, colors, pixels=None):
    image = Image.new("P", (width, height)) if pixels is None else Image.frombytes("P", (width, height), bytes(pixels))
    image.putpalette(colors)
    return image


def planar(data, w, h, colors):
    stride = w // 8
    if w % 8 or len(data) != h * stride * 4:
        raise ValueError("invalid row-interleaved image")
    pixels = bytearray()
    for y in range(h):
        row = data[y * stride * 4:(y + 1) * stride * 4]
        for x in range(w):
            pixels.append(sum(((row[p * stride + x // 8] >> (7 - x % 8)) & 1) << p for p in range(4)))
    return indexed(w, h, colors, pixels)


def source(record):
    return dict(disk=record["disk"], source="raw", offset=record["offset"], length=record["length"])


def intro(banks, folder, records):
    code = (banks / "INTR.bin").read_bytes()
    colors = palette(code, 0x61c)
    reverse = tuple(int(f"{i:04b}"[::-1], 2) for i in range(16))
    items = []
    # Script control FE indexes the eight records at $2568 in INTR.
    patches = {1: range(3), 3: range(3, 5), 4: range(5, 8)}
    for i in range(8):
        name = f"IP{i:02}"
        data = (banks / (name + ".bin")).read_bytes()
        pixels = bytes(reverse[n] for b in data[:28000] for n in (b >> 4, b & 15))
        frame = indexed(320, 175, colors, pixels)
        previews = [f"{name}-scene.png"]
        frame.save(folder / previews[0])
        last = 28000
        for slot in patches.get(i, []):
            src, dst, nrows, modulo, nwords = struct.unpack_from(">5H", code, 0x2568 + slot * 10)
            width, height = (nwords + 1) * 16, (nrows + 1) // 4
            if (nrows + 1) % 4 or modulo + width // 8 != 40:
                raise ValueError("intro overlay geometry mismatch")
            start = 28000 + src
            last = start + width * height // 2
            overlay = planar(data[start:last], width, height, colors)
            frame.paste(overlay, ((dst % 160) * 8, dst // 160))
            previews.append(f"{name}-state-{slot}.png")
            frame.save(folder / previews[-1])
        if last != len(data):
            raise ValueError("unaccounted intro data")
        items.append(dict(category="Artwork", label=f"Story panel {i+1} · {name}",
                          description="320 × 175. Storyboard and scripted changes, using the intro’s 16-color palette.",
                          file=records[name]["file"], previews=previews,
                          sources=[source(records[name]), source(records["INTR"])]))
    return items


def placements(world, header):
    cols, rows = (n + 1 for n in struct.unpack_from(">HH", world, header + 16))
    rowtab, blocktab = (n - BASE for n in struct.unpack_from(">II", world, header + 36))
    events = []
    for y in range(rows):
        offset = struct.unpack_from(">H", world, rowtab + 2*y)[0]
        for x in range(cols):
            pos = u32(world, blocktab + offset + 4*x) - BASE
            if not 0 <= pos < len(world):
                raise ValueError("invalid entity list")
            while world[pos] != 255:
                kind, dx, dy = world[pos:pos+3]
                events.append(dict(type=kind & 15, subtype=kind >> 4, x=(x*32+dx-3)*8, y=(y*32+dy)*8))
                pos += 3
    return events


def scenery(banks, folder, records):
    entries = []
    for w in range(1, 6):
        name = f"L{w}-1"
        world = (banks / (name + ".bin")).read_bytes()
        tileptr, collision, palptr = (n - BASE for n in struct.unpack_from(">3I", world))
        colors = palette(world, palptr)
        count = u32(world, tileptr) // 4
        if not 1 <= count <= 256:
            raise ValueError("invalid tile count")
        offsets = [tileptr + u32(world, tileptr + 4*i) for i in range(count)]
        tiles = [planar(world[o:o+512], 32, 32, colors) for o in offsets]
        sheet = indexed(512, 32*((count+15)//16), colors)
        for i, tile in enumerate(tiles):
            sheet.paste(tile, (32*(i % 16), 32*(i//16)))
        preview = f"world-{w}-tiles.png"
        sheet.save(folder / preview)
        entries.append(dict(category="Tilesets", label=f"World {w} · {count} tiles",
                            file=name+".bin", previews=[preview], sources=[source(records[name])],
                            description=f"32 × 32 tiles. Tile pointer table at {tileptr:#x}, palette at {palptr:#x} in {name}."))
        levels = struct.unpack_from(">H", world, 20)[0]
        for j in range(levels):
            bank = f"L{w}-{j+1}"
            header = u32(world, 22+4*j) - BASE
            address, cols, rows = struct.unpack_from(">IHH", world, header)
            start = address - BASE if j == 0 else (19620 if bank == "L3-2" else 0)
            data = (banks / (bank + ".bin")).read_bytes()
            # L3-3 boss bitplanes begin at 4960; its header reserves 640 columns.
            drawn_cols = 620 if bank == "L3-3" else cols
            indices = data[start:start+drawn_cols*rows]
            if len(indices) != drawn_cols*rows or max(indices) >= count:
                raise ValueError(f"{bank}: map exceeds terrain bank")
            scene = indexed(32*drawn_cols, 32*rows, colors)
            for x in range(drawn_cols):
                for y in range(rows):
                    scene.paste(tiles[indices[x*rows+y]], (32*x,32*y))
            png = f"{bank}-terrain.png"
            scene.save(folder / png)
            entities = placements(world, header)
            meta = dict(world=name, bank=bank, header_offset=header, data_offset=start,
                        header_columns=cols, columns=drawn_cols, rows=rows, tile_size=32,
                        tile_order="column-major", tiles=list(indices), tile_table_offset=tileptr,
                        collision_offset=collision, collision_8px=list(world[collision:collision+16*count]),
                        palette_offset=palptr, entity_placements=entities)
            filename = bank + "-level.json"
            (folder / filename).write_text(json.dumps(meta, separators=(",",":"))+"\n")
            refs = [source(records[name])]
            if bank != name:
                refs.append(source(records[bank]))
            desc = (f"{drawn_cols} × {rows} tiles. Terrain layer with the world palette. "
                    f"Source JSON includes tile IDs, collision bytes and {len(entities)} entity placements.")
            if drawn_cols != cols:
                desc += " The header declares 640 columns. Boss graphics begin after 620 columns of terrain."
            entries.append(dict(category="Scenery", label=f"Stage {w}-{j+1}", file=filename,
                                previews=[png], sources=refs, description=desc))
    return entries


def export(banks: Path, folder: Path):
    records = {r["name"]:r for r in json.loads((banks/"banks.json").read_text())}
    return intro(banks, folder, records) + scenery(banks, folder, records)
