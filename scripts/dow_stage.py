"""Reconstruct the initial loader transfer for the inspected Dogs of War disk."""
import argparse
import hashlib
from pathlib import Path
from inspect_disk import disks

DISK = "ec22d991ded8f03fd56e04dad60d728ef2cab1cc12cac68314507838342882bc"


def reconstruct(image):
    if hashlib.sha256(image).hexdigest() != DISK:
        raise ValueError("this track mapping is verified only for the documented disk revision")
    # Standard DD ADF stores eleven decoded sectors per track-side.
    # The loader discards sector ID 10 and advances its destination by 0x1400.
    # The selected head stays fixed as the drive steps twelve cylinders.
    return b"".join(image[t * 5632:t * 5632 + 5120] for t in range(2, 26, 2))


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("archive", type=Path)
    p.add_argument("output", type=Path)
    args = p.parse_args()
    for _, image in disks(args.archive):
        if hashlib.sha256(image).hexdigest() == DISK:
            stage = reconstruct(image)
            with args.output.open("xb") as stream:
                stream.write(stage)
            print(len(stage), hashlib.sha256(stage).hexdigest())
            break
    else:
        p.error("matching disk revision absent")
