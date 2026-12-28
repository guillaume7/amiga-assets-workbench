"""Compatibility command to import two catalogued disks into a new library."""
import argparse
from pathlib import Path
import tempfile

def build(ik, dow, root):
    from catalog import ingest
    for source, game in ((ik,"ik-plus"),(dow,"dogs-of-war")):
        if not any(r["id"]==game for r in ingest(source,root)):
            raise ValueError(f"missing {game}")


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("ik_zip", type=Path)
    p.add_argument("dow_zip", type=Path)
    p.add_argument("--out",type=Path,required=True,help="new directory")
    args=p.parse_args()
    if args.out.exists():
        p.error("output already exists")
    try:
        with tempfile.TemporaryDirectory(dir=args.out.parent) as tmp:
            stage=Path(tmp)/"collection"
            build(args.ik_zip,args.dow_zip,stage)
            stage.rename(args.out)
    except (ValueError,OSError) as exc:
        p.exit(1,f"{exc}\n")
