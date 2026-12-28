"""Inventory local ADF disks and optionally export files and media."""
import argparse
import hashlib
import json
from pathlib import Path
import tempfile
import zipfile

from adf import read_volume
from engine import analyze, analyze_file
from media import scan, export


def digest(data):
    return hashlib.sha256(data).hexdigest()


def firmware(path):
    if zipfile.is_zipfile(path):
        with zipfile.ZipFile(path) as archive:
            files = [f for f in archive.infolist() if f.file_size in (262144, 524288)]
            if len(files) != 1:
                raise ValueError("Choose one Kickstart ROM")
            data = archive.read(files[0])
    else:
        data = path.read_bytes()
    if len(data) == 524288 and data[:262144] == data[262144:]:
        data = data[:262144]
    if len(data) not in (262144, 524288):
        raise ValueError("Expected a raw 256 or 512 KiB Kickstart")
    return data


def disks(path):
    sizes = {901120, 1802240}
    if zipfile.is_zipfile(path):
        with zipfile.ZipFile(path) as archive:
            members = [i for i in archive.infolist() if i.filename.lower().endswith(".adf")]
            if not members or len(members) > 32:
                raise ValueError("expected 1 to 32 ADF members")
            for item in members:
                if item.file_size not in sizes:
                    raise ValueError(f"unsupported ADF size for {item.filename}")
                yield item.filename, archive.read(item)
    elif path.stat().st_size in sizes:
        yield path.name, path.read_bytes()
    else:
        raise ValueError("expected standard DD/HD ADF or ZIP")


def inspect(path, output=None):
    with path.open("rb") as stream:
        identity = hashlib.file_digest(stream, "sha256").hexdigest()
    report = {"version": 1, "input_sha256": identity, "disks": []}
    for number, (name, image) in enumerate(disks(path)):
        volume, files = read_volume(image)
        disk = dict(member=name, sha256=digest(image), volume=volume, boot=analyze(image), sources=[])
        report["disks"].append(disk)
        for meta, data in [({}, image), *files]:
            key = "raw" if not meta else f"file-{meta['header_sector']}"
            directory = Path(f"disk-{number}") / key
            records = scan(data)
            source = dict(**meta, id=key, size=len(data), sha256=digest(data), media=records)
            disk["sources"].append(source)
            if meta:
                source["hunk"] = analyze_file(data)
            if output:
                target = output / directory
                target.mkdir(parents=True)
                if meta:
                    (target / "payload.bin").write_bytes(data)
                for i, record in enumerate(records):
                    destination = target / f"media-{i}"
                    destination.mkdir()
                    export(data, record, destination)
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path)
    parser.add_argument("--out", type=Path, help="new directory for reconstructed files and previews")
    args = parser.parse_args()
    try:
        if args.out:
            if args.out.exists():
                parser.error("output already exists")
            with tempfile.TemporaryDirectory(dir=args.out.parent) as tmp:
                stage = Path(tmp) / "result"
                stage.mkdir()
                report = inspect(args.input, stage)
                (stage / "manifest.json").write_text(json.dumps(report, indent=2) + "\n")
                stage.rename(args.out)
            print(args.out / "manifest.json")
        else:
            print(json.dumps(inspect(args.input), indent=2))
    except (OSError, ValueError, zipfile.BadZipFile, RuntimeError) as exc:
        parser.exit(1, f"{exc}\n")


if __name__ == "__main__":
    main()
