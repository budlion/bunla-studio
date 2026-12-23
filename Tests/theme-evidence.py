#!/usr/bin/env python3
from pathlib import Path
import struct
import sys
import zlib

VIEWS = ("Studio", "Compact", "Keys", "SplitKeys", "FocusedKeys")
THEMES = ("classic", "candy", "candyPink", "candyGreen", "candyBlue", "restored", "mint", "rose", "sky", "celadon")
EXTRAS = {
    "Cinema": ("Studio",),
    "Landscape": ("Editor", "Guitar", "Studio"),
    "Side": ("Blueprint", "Editor", "Keys", "Studio"),
    "Strings": ("Bass", "Guqin", "Guzheng", "Harp"),
    "Tall": ("Harp", "Strings", "Studio", "Timing-EN", "Timing-ZH"),
    "Ultra": ("Blueprint", "Keys", "Studio"),
}
EXPECTED = [f"{v}-{t}.png" for v in VIEWS for t in THEMES] + [f"{k}-{v}.png" for k, vs in EXTRAS.items() for v in vs]
PNG_IHDR = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR"
MIN_DIM, MAX_DIM = 64, 16384

def check(p: Path):
    if p.is_symlink():
        return f"symlink: {p.name}"
    if not p.is_file():
        return f"missing: {p.name}"
    data = memoryview(p.read_bytes())
    if len(data) < 24 or data[:16] != PNG_IHDR:
        return f"non-PNG: {p.name}"
    w, h = struct.unpack_from(">II", data, 16)
    if not (MIN_DIM <= w <= MAX_DIM and MIN_DIM <= h <= MAX_DIM):
        return f"bad dimensions ({w}x{h}): {p.name}"
    offset, previous, decoder = 8, None, None
    palette = False
    while offset + 12 <= len(data):
        size, kind = struct.unpack_from(">I4s", data, offset)
        end = offset + 8 + size
        if size > 0x7fffffff or end + 4 > len(data):
            break
        if zlib.crc32(data[offset + 4:end]) != struct.unpack_from(">I", data, end)[0]:
            return f"bad PNG CRC: {p.name}"
        if kind == b"IHDR" and offset != 8:
            return f"duplicate PNG header: {p.name}"
        if kind == b"PLTE":
            if palette or decoder or not 0 < size <= 768 or size % 3:
                return f"invalid PNG palette: {p.name}"
            palette = True
        if kind == b"IDAT":
            if decoder and previous != b"IDAT":
                return f"nonconsecutive PNG data: {p.name}"
            decoder = decoder or zlib.decompressobj()
            # Check one continuous zlib stream without keeping decoded frames.
            pending = data[offset + 8:end]
            try:
                while pending:
                    decoder.decompress(pending, 1 << 20)
                    if decoder.unused_data:
                        return f"extra PNG data: {p.name}"
                    pending = decoder.unconsumed_tail
            except zlib.error:
                return f"invalid PNG data: {p.name}"
        if kind == b"IEND":
            if size or not decoder or not decoder.eof or end + 4 != len(data):
                return f"invalid PNG ending: {p.name}"
            return
        offset, previous = end + 4, kind
    return f"truncated PNG: {p.name}"

if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(f"usage: {sys.argv[0]} <dir>")
    root = Path(sys.argv[1])
    if not root.is_dir():
        sys.exit(f"not a directory: {root}")
    if errs := [e for name in EXPECTED if (e := check(root / name))]:
        sys.exit("\n".join(errs))
    print(f"PASS {len(EXPECTED)} required theme and layout screenshots")
