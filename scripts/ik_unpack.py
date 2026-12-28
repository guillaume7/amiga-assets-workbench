"""Decode the backwards bitstream in the inspected IK startup HUNK."""
import argparse
import hashlib
from pathlib import Path
import struct

IK_DISK = "10b2db07e82c921e26935773eebf044d132caa8d0bfd1493c8901e01546afea9"
START = 0x144


def unpack(data):
    packed, size, checksum = struct.unpack_from(">III", data, START)
    boundary = START + 12
    cursor = boundary + packed
    if packed % 4 or cursor > len(data) or not 0 < size <= 2**20:
        raise ValueError("invalid packed region")
    def word():
        nonlocal cursor, checksum
        cursor -= 4
        if cursor < boundary:
            raise ValueError("packed data exhausted")
        value = struct.unpack_from(">I", data, cursor)[0]
        checksum ^= value
        return value

    buffer = word()
    def bits(count):
        nonlocal buffer
        value = 0
        for _ in range(count):
            bit = buffer & 1
            buffer >>= 1
            if not buffer:
                fresh = word()
                bit = fresh & 1
                buffer = (1 << 31) | (fresh >> 1)
            value = value * 2 + bit
        return value

    output = bytearray(size)
    end = size
    while end:
        distance = None
        if bits(1):
            tag = bits(2)
            if tag == 3:
                length = 9 + bits(8)
            elif tag == 2:
                length = 1 + bits(8)
                distance = bits(12)
            else:
                length = 3 + tag
                distance = bits(9 + tag)
        elif bits(1):
            length, distance = 2, bits(8)
        else:
            length = 1 + bits(3)
        if length > end or (distance is not None and not 1 <= distance <= size - end):
            raise ValueError("invalid backwards run")
        for _ in range(length):
            end -= 1
            output[end] = bits(8) if distance is None else output[end + distance]
    if checksum or cursor != boundary:
        raise ValueError("packed stream checksum or extent mismatch")
    return output


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("hunk", type=Path)
    p.add_argument("output", type=Path)
    args = p.parse_args()
    result = unpack(args.hunk.read_bytes())
    with args.output.open("xb") as stream:
        stream.write(result)
    print(len(result), hashlib.sha256(result).hexdigest())
