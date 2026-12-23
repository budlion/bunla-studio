#!/usr/bin/env python3
from pathlib import Path
import struct, sys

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
    with p.open("rb") as f:
        hdr = f.read(24)
    if len(hdr) < 24 or hdr[:16] != PNG_IHDR:
        return f"non-PNG: {p.name}"
    w, h = struct.unpack(">II", hdr[16:24])
    if not (MIN_DIM <= w <= MAX_DIM and MIN_DIM <= h <= MAX_DIM):
        return f"bad dimensions ({w}x{h}): {p.name}"

if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(f"usage: {sys.argv[0]} <dir>")
    root = Path(sys.argv[1])
    if not root.is_dir():
        sys.exit(f"not a directory: {root}")
    if errs := [e for name in EXPECTED if (e := check(root / name))]:
        sys.exit("\n".join(errs))
    print(f"PASS {len(EXPECTED)} required theme and layout screenshots")
