"""Decode source layouts for the two verified disk revisions into inspection metadata."""

import argparse
import hashlib
import json
from pathlib import Path
import struct
from ik_assets import inspect as inspect_ik


def words(data, offset, count):
    return struct.unpack_from(f">{count}H", data, offset)


def colors(values):
    return [
        "#" + "".join(f"{(v >> bit & 15)*17:02x}" for bit in (8, 4, 0)) for v in values
    ]


def ik_layout(data, folder):
    inv = inspect_ik(data)
    pal = [0] * 16
    changes = {}
    line = 0
    for reg, value in struct.iter_unpack(
        ">HH", data[0xBF0 - 0x600 : 0xBF0 - 0x600 + 1024]
    ):
        if reg == 0xFFFF:
            break
        if reg & 1:
            line = reg >> 8
        elif 0x180 <= reg <= 0x19E:
            changes.setdefault(line, []).append(((reg - 0x180) // 2, value))
    rows = []
    for line in range(52 + 200):
        for index, value in changes.get(line, []):
            pal[index] = value
        if line >= 52:
            rows.append(colors(pal))

    def group(file, label, category, w, h, offset=0, count=1, **rest):
        return dict(
            file=file,
            label=label,
            category=category,
            width=w,
            height=h,
            offset=offset,
            count=count,
            planes=4,
            **rest,
        )

    groups = []
    titles = {
        0x1CA5C: "Animation and HUD atlas",
        0x248CA: "Title and credits",
        0x2C5CA: "Duel arena",
    }
    for b in inv["graphics_banks"]:
        label = titles[b["address"]]
        groups.append(
            group(
                f"bank-{b['address']:05x}.bin",
                label,
                "Artwork",
                320,
                200,
                rowPalettes=rows if label == "Duel arena" else [],
            )
        )
    for g in inv["frame_groups"]:
        groups.append(
            group(
                "bank-1ca5c.bin",
                g["site"],
                "Animation",
                16,
                g["rows"],
                160 * g["first_row"],
                g["columns"],
                rowBytes=160,
                frameBytes=8,
            )
        )
    # Three draw paths (0x93d4, 0x94d4, 0x95da) share the same source records.
    # $d23e..$d272 bounds an icon selector at 35 and draws 13 rows.
    for row, count in ((92, 10), (105, 10), (118, 7), (131, 9)):
        groups.append(
            group(
                "bank-1ca5c.bin",
                f"Status figures · atlas row {row}",
                "Animation",
                16,
                13,
                160 * row + 80,
                count,
                rowBytes=160,
                frameBytes=8,
            )
        )
    table = 0x48220
    bank = data[table - 0x600 :]
    pointers = struct.unpack_from(">96I", bank)
    actor_colors = []
    for fighter in range(3):
        # D0/D1/D2 supply the three words. The draw paths combine them differently.
        mapped = []
        for value in range(8):
            b0, b1, b2 = value & 1, (value >> 1) & 1, (value >> 2) & 1
            if fighter == 0:
                index = 2 * b0 + 4 * b1 + 8 * b2
            elif fighter == 1:
                index = b1 + 2 * b0 + 4 * b1 + 8 * b2
            else:
                index = b1 + 2 * b0 + 8 * b2
            mapped.append(index)
        actor_colors.append(mapped)
    groups.append(
        dict(
            file="fighter-records.bin",
            label="Fighter shadow masks",
            category="Animation",
            width=80,
            height=8,
            offset=0x180,
            count=96,
            planes=1,
        )
    )
    actors = []
    for pose, pos in enumerate(pointers):
        if not pos:
            continue
        start = pos
        strips = []
        while True:
            disp, flags = words(bank, pos, 2)
            pos += 4
            height = flags & 127
            if not height:
                break
            y, xbytes = divmod(disp, 160)
            strips.append(dict(x=(xbytes // 8) * 16, y=y, rows=height, offset=pos))
            pos += 6 * height
        assert pos <= min((p for p in pointers if p > start), default=len(bank))
        if not strips:
            continue
        x0 = min(s["x"] for s in strips)
        y0 = min(s["y"] for s in strips)
        for s in strips:
            s["x"] -= x0
            s["y"] -= y0
        actors.append(
            dict(
                file="fighter-records.bin",
                label=f"Fighter pose {pose:02d}",
                category="Actors",
                width=max(s["x"] for s in strips) + 16,
                height=max(s["y"] + s["rows"] for s in strips),
                strips=strips,
                offset=start,
                paletteMaps=actor_colors,
                screenY=96 + y0,
            )
        )
    by_slot = {int(a["label"].split()[-1]): a for a in actors}
    # $8190 stores the mouth cycle. $81a4 adds a costume offset of zero or twelve.
    cycle = list(data[0x8190 - 0x600 : 0x8194 - 0x600])
    for bias, label in ((0, "Referee"), (12, "Referee · alternate costume")):
        frames = [by_slot[slot + bias] for slot in cycle]
        groups.append(
            dict(
                label=label,
                category="Referee",
                file="fighter-records.bin",
                count=len(frames),
                poseFrames=frames,
                width=frames[0]["width"],
                height=frames[0]["height"],
                offset=frames[0]["offset"],
                screenY=frames[0]["screenY"],
                paletteMaps=actor_colors[:1],
                description="Speech animation. The draw routine temporarily replaces fighter 1’s pose and restores it after drawing.",
            )
        )
        for slot in set(cycle):
            by_slot[slot + bias]["label"] = f"{label} · pose {slot+bias}"
    (folder / "fighter-records.bin").write_bytes(
        bank[: max(s["offset"] + 6 * s["rows"] for a in actors for s in a["strips"])]
    )
    return dict(groups=[*groups, *actors], missions=[])


def terrain(body, offset):
    cells = []
    # CPU prepares the pointer with the 0x40 lookahead at stage offset 0x6534.
    pos = offset + 64
    for _ in range(108):
        op = body[pos]
        pos += 1
        if op == 255:
            raise ValueError("unexpected terrain stop")
        overlays, specials = [], []
        if op & 128:
            while body[pos]:
                code = body[pos]
                pos += 1
                if code in (241, 242, 243, 244):
                    specials.append(list(body[pos - 1 : pos + 2]))
                    pos += 2
                else:
                    place = body[pos]
                    pos += 1
                    index = code if code <= 125 else code - 1
                    overlays.append(
                        dict(tile=index, x=16 * (place % 4), y=16 * ((place & 7) // 4))
                    )
            pos += 1
        cells.append(dict(tile=op & 127, overlays=overlays, specials=specials))
    if body[pos] != 255:
        raise ValueError("unexpected terrain section length")
    return cells


def dow_layout(stage, folder):
    if (
        hashlib.sha256(stage).hexdigest()
        != "0b6d60593f92811210ff8ccc508992ac9faf2307128d265b423433c8e309260b"
    ):
        raise ValueError("unrecognized Dogs of War stage")
    manifest = json.loads((folder / "manifest.json").read_text())
    groups = []

    def group(file, label, category, offset, w, h, count, planes=4):
        groups.append(
            dict(
                file=file,
                label=label,
                category=category,
                offset=offset,
                width=w,
                height=h,
                count=count,
                planes=planes,
            )
        )

    group("graphics-0.bin", "Actor frame bank", "Actors", 0x191C, 32, 25, 92)
    group("graphics-0.bin", "Enemy frame bank", "Actors", 0x17736, 32, 32, 6)
    group(
        "graphics-0.bin", "Mission portraits", "Artwork", 0x45FF6 - 0x2F880, 32, 21, 12
    )
    group(
        "graphics-0.bin",
        "Blitter frames · 0x3a15c",
        "Actors",
        0x3A15C - 0x2F880,
        32,
        22,
        11,
        3,
    )
    group(
        "graphics-0.bin", "Five-frame effect", "Animation", 0x3D9BC - 0x2F880, 48, 40, 5
    )
    group(
        "graphics-0.bin",
        "Object frames · 0x47bb6",
        "Actors",
        0x47BB6 - 0x2F880,
        16,
        16,
        6,
    )
    group(
        "graphics-0.bin",
        "Object frames · 0x44d36",
        "Actors",
        0x44D36 - 0x2F880,
        32,
        25,
        12,
    )
    transfer = (folder / "presentation.bin").read_bytes()
    base = 0x6154C
    main_palette = colors(words(transfer, 0x6B1A8 - base, 32))

    def picture(label, address, w, h, count=1):
        group(
            "presentation.bin",
            label,
            "Artwork" if count == 1 else "Animation",
            address - base,
            w,
            h,
            count,
            5,
        )
        groups[-1].update(layout="plane-major", palette=main_palette)

    picture("Presentation screen", 0x61568, 320, 200)
    for i, site in enumerate(range(0xC53E, 0xC5AA, 12)):
        src, destination, width_words, height = struct.unpack_from(">IIHH", stage, site)
        picture(f"Presentation element {i+1}", src, width_words * 16, height)
    picture("Presentation cycle", 0x6FB3A, 112, 23, 4)
    picture("Presentation masked frames", 0x6E136, 96, 37, 3)
    missions = []
    for r in manifest["resources"]:
        if r["file"] in ("graphics-1.bin", "graphics-2.bin", "graphics-3.bin"):
            group(
                r["file"],
                r["stored_name"] + " · scenery cells",
                "Artwork",
                28,
                64,
                32,
                6,
            )
            group(
                r["file"],
                r["stored_name"] + " · overlay tiles",
                "Artwork",
                6172,
                16,
                16,
                210,
            )
        if r["file"].startswith("graphics-small-"):
            group(
                r["file"], "Infantry " + r["file"][-5], "Actors", 0, 16, 22, 34, 3
            )
        if not r["file"].startswith("mission-"):
            continue
        d = (folder / r["file"]).read_bytes()
        if hashlib.sha256(d).hexdigest() != r["sha256"]:
            raise ValueError("mission source mismatch")
        slot = int(r["file"][8:10])
        palette = list(words(stage, 0x873C, 16))
        palette[14] = r["parameter_word"]
        m = dict(
            label=f"Mission {slot+1:02d} · slot {slot}",
            file=r["file"],
            background=r["background"],
            palette=colors([2 * v + 0x111 if v else 0 for v in palette]),
            sections=[],
        )
        if "declared_body_bytes" in r:
            body = d[28 : 28 + r["declared_body_bytes"]]
            m["sections"] = [terrain(body, o) for o in words(body, 0, 4)]
        else:
            assert all(
                struct.unpack_from(">II", d, i) == (8, 881)
                for i in range(0, len(d), 512)
            )
            m["issue"] = "Every selected sector contains OFS data for file header 881."
        missions.append(m)
    for item in groups:
        if item["file"].startswith("graphics-small-"):
            item["palette"] = missions[0]["palette"][8:]
    group("graphics-0.bin", "Muzzle flashes, rockets and impacts", "Artwork", 0x1894A, 16, 9, 29, 3)
    groups[-1]["palette"] = missions[0]["palette"][8:]
    group("graphics-0.bin", "Flamethrower · 12 stages", "Animation", 0x18F68, 16, 16, 12)
    if (folder / "shop.bin").is_file():
        group("shop.bin", "Armoury · weapons and ammunition", "Artwork", 0, 320, 200, 1)
        groups[-1]["palette"] = missions[0]["palette"]
    return dict(groups=groups, missions=missions)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("collection", type=Path)
    root = p.parse_args().collection
    for game, file, decoder in [
        ("ik-plus", "ik-stage2.bin", ik_layout),
        ("dogs-of-war", "dow-stage.bin", dow_layout),
    ]:
        out = root / game
        result = decoder((out / file).read_bytes(), out)
        (out / "visual.json").write_text(
            json.dumps(result, separators=(",", ":")) + "\n"
        )
        print(game, len(result["groups"]), "asset groups")
