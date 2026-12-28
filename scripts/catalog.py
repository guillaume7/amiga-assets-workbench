"""Recognize disk sets by content, then publish each verified recovery atomically."""
import argparse
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
from zipfile import BadZipFile

from adf import read_volume
from dow_assets import recover
from dow_stage import DISK, reconstruct
from ik_assets import inspect, export
from ik_unpack import IK_DISK, unpack
from music_inspect import ik_score, dow_score
from visual_catalog import ik_layout, dow_layout
from inspect_disk import disks, digest
from turrican_banks import DISKS

ROOT = Path(__file__).resolve().parents[1]
CATALOG = json.loads((ROOT / "catalog/games.json").read_text())
GAMES = {p["id"]: p for p in CATALOG["games"]}
EXPECTED = {"dow": [DISK], "ik": [IK_DISK], "t2": list(DISKS)}


def save(path, record):
    path.write_text(json.dumps(record, separators=(",", ":")) + "\n")


def identify(source):
    images = {digest(image): image for _, image in disks(source)}
    matched, missing = [], []
    for p in GAMES.values():
        if p["sha256"] != EXPECTED[p["adapter"]]:
            raise ValueError("catalog and verified adapter identities differ")
        needed = set(p["sha256"])
        if needed <= images.keys():
            matched.append(p)
        elif needed & images.keys():
            missing.append(p["title"])
    if missing:
        raise ValueError("Incomplete disk set for " + ", ".join(missing))
    if not matched:
        raise ValueError("Unknown disk revision. No offsets applied. SHA-256: " + ", ".join(images))
    return matched, images


def disassemble(p, stage):
    from m68k_flow import inspect_flow
    base = int(p["base"], 0)
    bias = base if p["coordinates"] == "stage offsets" else 0
    return {name: inspect_flow(stage, base, int(address, 0) + bias, 128)
            for name, address in p["code"].items()}


def build_engine(p, folder):
    name = p["engine"]
    generator, header = {"duel": ("ik_combat.py", "ik_tables.h"),
                         "shooter": ("dow_tables.py", "dow_tables.h")}[name]
    ui = ROOT / "assets/browser"
    with tempfile.TemporaryDirectory(dir=folder) as tmp:
        tmp = Path(tmp)
        for file in [ui / (name + ".c"), ui / "build.sh", *ui.glob("*.h")]:
            if not file.name.endswith("_tables.h"):
                shutil.copyfile(file, tmp / file.name)
        with (tmp / header).open("wb") as stream:
            subprocess.run([sys.executable, ROOT / "scripts" / generator, folder / p["image"]],
                           stdout=stream, check=True)
        subprocess.run(["sh", tmp / "build.sh", name], check=True)
        (tmp / (name + ".wasm")).replace(folder / (name + ".wasm"))


def extract(p, images, folder):
    adapter = p["adapter"]
    selected = [images[key] for key in p["sha256"]]
    disk = selected[0]
    if adapter == "t2":
        import turrican_banks, turrican_actors, turrican_scenery
        records = turrican_banks.extract(selected, folder)
        save(folder / "inspection.json", dict(disks=p["sha256"], banks=records))
        items = turrican_scenery.export(folder, folder) + turrican_actors.export(folder, folder)
        save(folder / "game.json", dict(title=p["title"], disk_sha256=p["sha256"], assets=items))
        return (folder / p["image"]).read_bytes()
    if adapter == "dow":
        stage = reconstruct(disk)
        manifest = recover(disk, folder)
        layout, score, src = dow_layout, dow_score, (folder / "music-transfer.bin").read_bytes()
    elif adapter == "ik":
        _, files = read_volume(disk)
        stage = bytes(unpack(next(data for meta, data in files if meta["path"] == ["IK"])))
        manifest = inspect(stage)
        export(stage, manifest, folder)
        layout, score, src = ik_layout, ik_score, stage
    else:
        raise ValueError("unregistered adapter")
    (folder / p["image"]).write_bytes(stage)
    save(folder / "manifest.json", manifest)
    save(folder / "visual.json", layout(stage, folder))
    save(folder / "score.json", dict(**score(src), version=1, game=p["id"], source_sha256=digest(src)))
    return stage


def ingest(source, collection, engines=True):
    profiles, images = identify(source)
    collection.mkdir(parents=True, exist_ok=True)
    results = []
    for p in profiles:
        dest = collection / p["id"]
        if dest.exists() or dest.is_symlink():
            results.append(dict(id=p["id"], status="already present"))
            continue
        with tempfile.TemporaryDirectory(dir=collection, prefix=".import-") as tmp:
            folder = Path(tmp) / p["id"]
            folder.mkdir()
            stage = extract(p, images, folder)
            save(folder / "disassembly.json", disassemble(p, stage))
            report = dict(id=p["id"], status="imported", sha256=p["sha256"],
                          stage_sha256=digest(stage), catalog_version=CATALOG["version"])
            if engines and p.get("engine"):
                try:
                    build_engine(p, folder)
                except (OSError, subprocess.CalledProcessError):
                    report["warning"] = "Engine build failed. Install Clang and wasm-ld, then run --rebuild."
            save(folder / "recovery.json", report)
            folder.rename(dest)
            results.append(report)
    return results


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", nargs="?", type=Path)
    parser.add_argument("--collection", type=Path, default=ROOT / ".local/library")
    parser.add_argument("--no-engine", action="store_true")
    parser.add_argument("--rebuild", choices=[k for k,p in GAMES.items() if p.get("engine")])
    args = parser.parse_args()
    try:
        if args.rebuild:
            build_engine(GAMES[args.rebuild], args.collection / args.rebuild)
        elif args.archive:
            print(json.dumps(ingest(args.archive, args.collection, not args.no_engine), indent=2))
        else:
            print(json.dumps(CATALOG, indent=2))
    except (ValueError, OSError, BadZipFile, RuntimeError, subprocess.CalledProcessError) as err:
        parser.exit(1, f"{err}\n")
