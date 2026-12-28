"""REA companion for static control-flow analysis of raw MC68000 images."""
import argparse
import hashlib
import json
from pathlib import Path
import sys
from typing import Any

from m68k_flow import inspect_flow

MAX_IMAGE = 16 * 1024 * 1024


def inspect_amiga_68000(path: str, base: int, entry: int, limit: int = 128,
                       file_offset: int = 0, length: int | None = None) -> dict[str, Any]:
    """Decode from a CPU entry. Map the selected file slice at base. All addresses are integers."""
    if not 1 <= limit <= 4096:
        raise ValueError("limit must be between 1 and 4096 instructions")
    source = Path(path).resolve(strict=True)
    if not source.is_file():
        raise ValueError("select a regular file")
    with source.open("rb") as stream:
        image = stream.read(MAX_IMAGE + 1)
    if len(image) > MAX_IMAGE:
        raise ValueError("input exceeds the 16 MiB MC68000 address space")
    if length is None:
        length = len(image) - file_offset
    if not (0 <= file_offset < len(image) and 0 < length <= len(image) - file_offset):
        raise ValueError("selected range outside file")
    if not (0 <= base <= entry < base + length <= MAX_IMAGE) or (entry & 1):
        raise ValueError("entry must be even and mapped within the 24-bit address space")
    region = image[file_offset:file_offset + length]
    evidence = inspect_flow(region, base, entry, limit)
    return {
        "source": {"path": str(source), "sha256": hashlib.sha256(image).hexdigest(),
                   "file_offset": file_offset, "length": length, "cpu_base": base},
        "flow": evidence,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--mcp", action="store_true", help="serve the analysis over MCP stdio")
    parser.add_argument("path", nargs="?")
    for option in ("base", "entry", "limit", "file-offset", "length"):
        parser.add_argument("--" + option, type=lambda s: int(s, 0))
    args = parser.parse_args()
    if args.mcp:
        from mcp.server.fastmcp import FastMCP
        from mcp.types import ToolAnnotations
        server = FastMCP("REA Amiga 68000")
        server.tool(annotations=ToolAnnotations(readOnlyHint=True, openWorldHint=False))(inspect_amiga_68000)
        server.run(transport="stdio")
        return
    if args.path is None or args.entry is None or args.base is None:
        parser.error("analysis requires path, --base and --entry")
    try:
        kwargs = {k: v for k, v in vars(args).items() if v is not None and k != "mcp"}
        print(json.dumps(inspect_amiga_68000(**kwargs), indent=2))
    except (ValueError, OSError) as exc:
        sys.exit(str(exc))


if __name__ == "__main__":
    main()
