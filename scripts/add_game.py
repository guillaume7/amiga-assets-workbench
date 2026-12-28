"""Inspect a standard ADF or zipped disk set and add its recovered media to a collection."""
import argparse
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import tempfile
import zipfile

from inspect_disk import inspect
from serve_workbench import GAME_ID


def mod_preview(module, destination):
    ffmpeg = shutil.which("ffmpeg")
    if ffmpeg:
        try:
            subprocess.run([ffmpeg, "-nostdin", "-loglevel", "error", "-f", "libopenmpt",
                            "-i", str(module), "-t", "60", "-ar", "22050", "-ac", "2",
                            str(destination)], check=True, capture_output=True, timeout=30)
            return True
        except (OSError, subprocess.SubprocessError):
            destination.unlink(missing_ok=True)
    return False


def add_game(source, collection, slug, title):
    if not GAME_ID.fullmatch(slug) or not title.strip():
        raise ValueError("use a lowercase alphanumeric or hyphenated game ID and a nonempty title")
    collection.mkdir(parents=True, exist_ok=True)
    dest = collection / slug
    if dest.exists():
        raise ValueError(f"{dest} already exists")
    with tempfile.TemporaryDirectory(dir=collection) as tmp:
        stage = Path(tmp) / "game"
        stage.mkdir()
        private = stage / "inspection"
        report = inspect(source, private)
        (stage / "inspection.json").write_text(json.dumps(report, indent=2))
        assets = {}
        for n, disk in enumerate(report["disks"]):
            # Prefer the AmigaDOS path when the same bytes also appear in a raw disk scan.
            for src in sorted(disk["sources"], key=lambda s: s["id"] == "raw"):
                for i, record in enumerate(src["media"]):
                    kind = record["kind"]
                    directory = private / f"disk-{n}" / src["id"] / f"media-{i}"
                    original = directory / f"asset.{kind}"
                    digest = hashlib.sha256(original.read_bytes()).hexdigest()
                    ref = dict(disk=n, source=src["id"], offset=record["offset"],
                               length=record["length"])
                    if digest in assets:
                        assets[digest]["sources"].append(ref)
                        continue
                    stem = f"asset-{len(assets)+1:03}"
                    name = f"{stem}.{kind}"
                    shutil.copyfile(original, stage / name)
                    label = "/".join(src.get("path", [])) or f"Disk {n+1}"
                    item = dict(label=f"{label} · {kind.upper()} @ {record['offset']:#x}",
                                file=name, sha256=digest, sources=[ref], previews=[],
                                category={"mod":"Music", "8svx":"Sound effects",
                                          "ilbm":"Artwork", "anim":"Animation"}[kind])
                    assets[digest] = item
                    details = json.loads((directory / "media.json").read_text())
                    for preview in sorted([*directory.glob("*.png"), *directory.glob("*.wav")]):
                        filename = f"{stem}-{preview.name}"
                        shutil.copyfile(preview, stage / filename)
                        item["previews"].append(filename)
                    item["description"] = details.get("preview", "")
                    if kind == "anim":
                        item["description"] = f"{len(item['previews'])} independently decoded frames of {len(details['frames'])}."
                    if kind == "mod":
                        rendered = f"{stem}.wav"
                        if mod_preview(original, stage / rendered):
                            item["previews"].append(rendered)
                            item["description"] = "Tracker audition · first 60 seconds or less."
                        else:
                            item["description"] = "Original tracker module available for download."
        descriptor = dict(title=title, input_sha256=report["input_sha256"], assets=list(assets.values()))
        (stage / "game.json").write_text(json.dumps(descriptor, indent=2))
        stage.rename(dest)
        return dest, len(assets)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("source", type=Path)
    p.add_argument("--collection", type=Path, required=True)
    p.add_argument("--id", required=True)
    p.add_argument("--title", required=True)
    a = p.parse_args()
    try:
        folder, count = add_game(a.source, a.collection, a.id, a.title)
    except (OSError, ValueError, RuntimeError, zipfile.BadZipFile) as exc:
        p.exit(1, f"{exc}\n")
    print(f"{folder}: {count} distinct media candidates. Inspection saved to inspection.json.")
