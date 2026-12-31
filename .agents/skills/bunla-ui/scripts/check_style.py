#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
"""Style-token pre-check (stdlib, read-only, offline): Swift Candy & CSS :root drift + solid-color contrast, never a whole-UI verdict.
Exit 0 pass; 1 drift or contrast below threshold; 2 bad args/config/source or ambiguity."""
import argparse
import json
import re
import sys
from pathlib import Path

TOKENS = Path(__file__).resolve().parent.parent / "references" / "tokens.json"
KEYS = ({"hex"}, {"hex", "source", "property"})
HEX6 = re.compile(r"#[0-9A-Fa-f]{6}")
CSS_HEX = re.compile(r"#(?:[0-9A-Fa-f]{3}){1,2}")
PROP = re.compile(r"--[A-Za-z0-9_-]+")
ROOT = re.compile(r"(?:^|(?<=[{};]))\s*:root\s*\{([^{}]*)\}")  # bare `:root { ... }` blocks only


def need(ok, msg):
    if not ok:
        print(f"ERROR: {msg}", file=sys.stderr)
        raise SystemExit(2)


def unique(pairs):
    need(len({k for k, _ in pairs}) == len(pairs), "duplicate JSON key")
    return dict(pairs)


def load_config():
    cfg = json.loads(TOKENS.read_text(encoding="utf-8-sig"), object_pairs_hook=unique)
    need(isinstance(cfg, dict) and set(cfg) == {"colors", "checks"}, "tokens.json needs exactly 'colors' and 'checks'")
    colors, checks = cfg["colors"], cfg["checks"]
    need(isinstance(colors, dict) and isinstance(checks, list), "'colors' must be an object and 'checks' a list")
    for cid, e in colors.items():
        need(isinstance(e, dict) and set(e) in KEYS, f"{cid}: keys must be hex, or hex + source + property")
        need(all(isinstance(v, str) and v.strip() for v in e.values()), f"{cid}: values must be non-empty strings")
        need(HEX6.fullmatch(e["hex"]), f"{cid}: hex must be #RRGGBB")
        if "source" in e:
            suffix = Path(e["source"]).suffix
            need(suffix in (".css", ".swift"), f"{cid}: expected .css or .swift source")
            prop = e["property"]
            need(PROP.fullmatch(prop) if suffix == ".css" else prop.isidentifier(), f"{cid}: invalid property")
    for chk in checks:
        need(isinstance(chk, list) and len(chk) == 3, f"check {chk!r}: expected [id, id, threshold]")
        need(len({i for i in chk[:2] if isinstance(i, str) and i in colors}) == 2, f"check {chk!r}: ids unknown or equal")
        need(type(chk[2]) in (int, float) and 1 < chk[2] <= 21, f"check {chk!r}: threshold must be a number in (1, 21]")
    return colors, checks


def read_source(repo, src):
    path = (repo / src).resolve()
    need(not Path(src).is_absolute() and repo in path.parents and path.is_file(),
         f"{src} must be a file inside the Bunla checkout")
    text = re.sub(r"/\*.*?\*/", " ", path.read_text(encoding="utf-8-sig"), flags=re.S)
    need("/*" not in text, f"unterminated comment in {src}")
    if path.suffix == ".swift":
        return re.sub(r"//[^\n]*", "", text)
    return text


def single(pattern, text, label):
    matches = re.findall(pattern, text)
    need(len(matches) == 1, f"{label}: expected one declaration, found {len(matches)}")
    return matches[0]


def swift_value(repo, text, prop):
    # Only handle StudioSkin's explicit tone table and the audioTint track assignment.
    if prop == "audioTint":
        index = int(single(r"var\s+audioTint:\s*Color\s*\{\s*track\((\d+)\)\s*\}", text, prop))
        rack = read_source(repo, "Sources/Rack.swift")
        args, count = single(
            r"case\s+\.candy(?:,\s*\.\w+)*:\s*return\s+rgb\(\[([^\]]+)\]\[t\s*%\s*(\d+)\]\)",
            rack, "candy tracks")
        size = int(count)
    else:
        params = single(r"func\s+tone\(([^)]*)\)\s*->\s*Color", text, "StudioSkin.tone")
        order = re.findall(r"_\s+(\w+):\s*Int\b", params)
        chosen = single(r"case\s+\.candy:\s*return\s+rgb\((\w+)\)", text, "candy theme")
        need(order.count(chosen) == 1, "cannot resolve the candy theme argument")
        index, size = order.index(chosen), len(order)
        args = single(r"var\s+" + re.escape(prop) + r":\s*Color\s*\{\s*tone\(([^)]*)\)\s*\}", text, prop)
    literals = [value.strip() for value in args.split(",")]
    need(index < size == len(literals) and all(re.fullmatch(r"0x[0-9a-fA-F]{6}", v) for v in literals),
         f"{prop}: unsupported Swift color table")
    return "#" + literals[index][2:].upper()


def source_value(repo, cid, e):
    src, prop = e["source"], e["property"]
    text = read_source(repo, src)
    if src.endswith(".swift"):
        return swift_value(repo, text, prop)
    decls = (d.partition(":") for body in ROOT.findall(text) for d in body.split(";"))
    values = [v.strip() for name, sep, v in decls if sep and name.strip() == prop]
    need(len(values) == 1, f"{cid}: {prop} declared {len(values)}x in bare :root of {src}; need exactly once")
    need(CSS_HEX.fullmatch(values[0]), f"{cid}: {prop} in {src} is not a solid hex color: {values[0]!r}")
    return re.sub(r"^#(.)(.)(.)$", r"#\1\1\2\2\3\3", values[0]).upper()


def luminance(hx):
    lin = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in (b / 255 for b in bytes.fromhex(hx[1:]))]
    return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]


def main():
    parser = argparse.ArgumentParser(description=__doc__, allow_abbrev=False)
    parser.add_argument("--repo", type=Path, help="also verify Swift and CSS in this Bunla checkout")
    repo = parser.parse_args().repo
    colors, checks = load_config()
    actual = {key: row["hex"].upper() for key, row in colors.items()}
    failures = []
    checked = 0
    if repo is not None:
        repo = repo.resolve()
        need(repo.is_dir(), f"--repo is not a directory: {repo}")
        for cid, row in colors.items():
            if "source" not in row:
                continue
            value = source_value(repo, cid, row)
            checked += 1
            if value != actual[cid]:
                failures.append(f"DRIFT {cid}: expected {actual[cid]}, got {value} in {row['source']} {row['property']}")
            actual[cid] = value
        need(checked, "no source mappings configured")
    need(checked or checks, "no checks configured")
    for a, b, threshold in checks:
        hi, lo = sorted((luminance(actual[a]), luminance(actual[b])), reverse=True)
        ratio = (hi + 0.05) / (lo + 0.05)
        if ratio < threshold:
            failures.append(f"CONTRAST {a} vs {b}: {ratio:.3f} < {threshold}")
    for failure in failures:
        print(failure)
    print(f"{'FAIL' if failures else 'PASS'}: {checked} source colors, {len(checks)} solid pairs. "
          "Rendered UI and interactions still need review.")
    return int(bool(failures))


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (OSError, RuntimeError, ValueError) as exc:
        print(f'ERROR: {exc}', file=sys.stderr)
        sys.exit(2)
