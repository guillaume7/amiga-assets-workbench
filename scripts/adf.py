"""Read reachable classic AmigaDOS files from 512-byte-sector floppy images."""
import struct


def read_volume(image):
    files, issues = [], []
    result = {"format": None, "volume": None, "issues": issues}
    if image[:4] not in (b"DOS\0", b"DOS\1"):
        issues.append("Unrecognized classic DOS type. Only raw disk scanning is available.")
        return result, files
    ffs = image[3] == 1
    result["format"] = "FFS" if ffs else "OFS"
    count = len(image) // 512

    def block(index):
        if not 2 <= index < count:
            raise ValueError(f"sector {index} outside data area")
        return image[index * 512:(index + 1) * 512]

    def words(index):
        values = struct.unpack(">128I", block(index))
        if sum(values) & 0xffffffff:
            raise ValueError(f"sector {index} checksum mismatch")
        return values

    def name(index):
        b = block(index)
        if b[432] > 30:
            raise ValueError(f"sector {index} invalid name length")
        return b[433:433 + b[432]].decode("latin1")

    def read_file(index, header):
        length = header[81]
        if length > len(image):
            raise ValueError("declared file size exceeds disk")
        data = bytearray()
        sectors = []
        seen = {index}
        table = header
        while True:
            if table[2] > 72:
                raise ValueError("invalid file pointer count")
            for number in reversed(table[78-table[2]:78]):
                if number in seen:
                    raise ValueError("repeated data sector")
                seen.add(number)
                size = min(length - len(data), 512 if ffs else 488)
                if size <= 0:
                    raise ValueError("excess data sector")
                offset = 0 if ffs else 24
                if not ffs:
                    h = words(number)
                    if h[:4] != (8, index, len(sectors) + 1, size):
                        raise ValueError(f"invalid OFS data sector {number}")
                data.extend(block(number)[offset:offset+size])
                sectors.append(number)
            ext = table[-2]
            if not ext:
                break
            if ext in seen:
                raise ValueError("repeated extension sector")
            seen.add(ext)
            table = words(ext)
            if (table[0], table[1], table[-3], table[-1]) != (16, ext, index, 0xfffffffd):
                raise ValueError("invalid extension header")
        if len(data) != length:
            raise ValueError("incomplete file")
        return bytes(data), sectors

    root = count // 2
    try:
        table = words(root)
        if (table[0], table[3], table[-1]) != (2, 72, 1):
            raise ValueError("no conventional root block")
        result["volume"] = name(root)
    except ValueError as exc:
        issues.append(str(exc))
        return result, files
    visited = {root}
    pending = [(root, [], table)]
    while pending:
        parent, path, table = pending.pop()
        for index in table[6:78]:
            while index:
                if index in visited:
                    issues.append(f"repeated directory pointer {index}")
                    break
                visited.add(index)
                try:
                    entry = words(index)
                    if entry[0:2] != (2, index) or entry[-3] != parent:
                        raise ValueError(f"invalid directory entry {index}")
                    parts = path + [name(index)]
                    if entry[-1] == 2:
                        pending.append((index, parts, entry))
                    elif entry[-1] == 0xfffffffd:
                        data, sectors = read_file(index, entry)
                        files.append(({"path": parts, "header_sector": index,
                                       "data_sectors": sectors}, data))
                    else:
                        issues.append(f"unsupported entry type {entry[-1]} in sector {index}")
                except ValueError as exc:
                    issues.append(f"directory {parent}, entry {index}: {exc}")
                    break
                index = entry[-4]
    return result, sorted(files, key=lambda item: item[0]["header_sector"])
