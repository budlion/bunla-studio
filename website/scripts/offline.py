#!/usr/bin/env python3
"""Build the scope-specific Studio worker manifest and offline ZIP."""
import argparse
from base64 import b64encode
import hashlib
import json
from pathlib import Path
import re
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / "public"
STUDIO = ROOT / "studio"
WORKER = STUDIO / "sw.js"
EXT = {".html", ".css", ".js", ".mjs", ".json", ".wasm", ".webmanifest", ".png",
       ".svg", ".webp", ".ico", ".woff", ".woff2", ".mp3", ".ogg", ".wav", ".bin", ".txt"}
REQUIRED = {"index.html", "manifest.webmanifest", "offline.js", "app.js", "style.css",
            "live-score.js", "pdf-engine.js", "live-score-import.js", "live-score-pdf.js", "live-score-follow.js", "live-score-repertoire.js", "live-score.css",
            "icons/192.png", "icons/512.png", "rabbit.png", "score.js", "presets.js", "canon-data.js", "engine/tempo.js",
            "ui.js", "views.js", "pattern.js", "library.js", "engine/engine.wasm",
            "engine/engine.js", "engine/core.js", "engine/processor.js", "engine/export.js",
            "engine/bank.bin", "engine/instruments.js", "stage.js", "stage-midi.js", "stage-keys.js", "stage-strings.js", "stage-winds.js", "stage-drums.js",
            "automation.js", "automation.css", "analysis.js", "meter.js", "mix-desk.js", "scenes.js", "mixer.js", "mixer.css", "fx-graph.js", "board.js", "board-editor.js", "fx-graph.css", "fx-rig.js", "engine/LICENSE", "engine/NOTICE.txt", "engine/FluidR3-License.txt"}
MARKER = re.compile(r"(?s)// BEGIN GENERATED\n.*?// END GENERATED")


def sha(data):
    return hashlib.sha256(data).hexdigest()


def encoded(obj):
    return json.dumps(obj, indent=2, sort_keys=True).encode("utf-8")


def assets():
    files = {}
    for path in sorted(STUDIO.rglob("*")):
        key = path.relative_to(STUDIO).as_posix()
        if path == WORKER or not path.is_file() or any(p.startswith(".") for p in key.split("/")):
            continue
        if path.suffix.lower() not in EXT and path.name not in {"NOTICE", "LICENSE"}:
            continue
        if path.is_symlink() or not re.fullmatch(r"[A-Za-z0-9_./-]+", key):
            raise SystemExit("Use plain local asset names without symlinks: " + key)
        files[key] = path.read_bytes()
    missing = REQUIRED.difference(files)
    if missing:
        raise SystemExit("Missing Studio runtime assets: " + ", ".join(sorted(missing)))
    if not all(files[k] for k in REQUIRED):
        raise SystemExit("Empty required Studio asset")
    if not files["engine/engine.wasm"].startswith(b"\0asm\x01\0\0\0"):
        raise SystemExit("Missing WebAssembly module header")
    return files


def worker(files):
    source = WORKER.read_bytes().decode("utf-8")
    if len(MARKER.findall(source)) != 1:
        raise SystemExit("Expected one generated data block in studio/sw.js")
    template = MARKER.sub("// GENERATED", source)
    hashes = {key: sha(data) for key, data in files.items()}
    revision = sha(template.encode("utf-8") + encoded(hashes))[:24]
    bundle = encoded(dict(version=revision, files=hashes)).decode("utf-8")
    generated = "// BEGIN GENERATED\nconst build = " + bundle + ";\n// END GENERATED"
    print(f"{len(files)} assets, {sum(map(len, files.values()))} bytes, build {revision}")
    return MARKER.sub(lambda _: generated, source).encode("utf-8")


def package(destination, files):
    if destination.suffix.lower() != ".zip" or STUDIO in destination.resolve().parents:
        raise SystemExit("Place the ZIP outside studio/ with a .zip extension")
    payload = {"studio/" + key: data for key, data in files.items()}
    payload["studio/sw.js"] = WORKER.read_bytes()
    # The local HTTP launch exposes the same grid as the hosted app. Sketch
    # and Set are already in Studio. Reuse the four self-contained native
    # resources and only the flat, versioned set of Play runtime assets.
    for slug in ("remote", "sessions", "review", "reel"):
        page = ROOT.parent / "Products" / ("Studio" + slug.title() + ".html")
        payload["studio/" + slug + ".html"] = page.read_bytes()
    for item in (ROOT.parent / "Tempo/Web").iterdir():
        if not item.is_file() or item.is_symlink() or item.suffix not in EXT:
            raise ValueError("Unexpected Tempo asset")
        # Ship compact dial art only in the portable ZIP. The public site has
        # a 12 MiB limit per object. Do not change any signed app assets.
        compact = item.parent.parent / "Offline" / (item.stem + ".webp")
        if item.name in {"classic.png", "pocket.png", "bunny.png", "fader.png", "badges.png"}:
            payload["tempo/" + compact.name] = compact.read_bytes()
        else:
            data = item.read_bytes()
            if item.name in {"face.js", "ui.css"}:
                for stem in (b"classic", b"pocket", b"bunny", b"fader", b"badges"):
                    data = data.replace(stem + b".png", stem + b".webp")
            payload["tempo/" + item.name] = data
    play = ROOT / "play"
    worker_text = (play / "sw.js").read_text(encoding="utf-8")
    entries = re.findall(r"^  '([a-zA-Z0-9_-]+[.](?:js|css|png|html))': 'sha256-([^']+)',", worker_text, re.M)
    if not {"index.html", "performance.js", "play.css"} <= {name for name, _ in entries}:
        raise ValueError("Incomplete Play offline assets")
    payload["play/sw.js"] = worker_text.encode()
    for name, digest in entries:
        data = (play / name).read_bytes()
        if b64encode(hashlib.sha256(data).digest()).decode() != digest:
            raise ValueError("Play offline asset mismatch: " + name)
        payload["play/" + name] = data
    payload["Files.json"] = encoded({name: sha(data) for name, data in payload.items()})
    payload["run.py"] = (ROOT / "scripts/offline-serve.py").read_bytes()
    payload["Start.command"] = b'#!/bin/sh\ncd "$(dirname "$0")" || exit 1\nexec python3 run.py\n'
    payload["Start.cmd"] = (b'@echo off\r\ncd /d "%~dp0"\r\nwhere py >nul 2>nul\r\n'
                             b'if errorlevel 1 (python run.py) else (py -3 run.py)\r\npause\r\n')
    payload["README.md"] = (STUDIO / "Offline.md").read_bytes()
    for note in ("LICENSE", "NOTICE", "THIRD_PARTY_NOTICES.md"):
        payload[note] = (PUBLIC / note).read_bytes()
    for document in sorted((PUBLIC / "Art").glob("*.txt")):
        payload["Art/" + document.name] = document.read_bytes()
    for document in sorted(STUDIO.rglob("*.md")):
        if document.name != "Offline.md":
            payload[document.relative_to(ROOT).as_posix()] = document.read_bytes()
    destination.parent.mkdir(parents=True, exist_ok=True)
    with ZipFile(destination, "w") as archive:
        for entry, data in sorted(payload.items()):
            info = ZipInfo("Bunla-Studio-Web/" + entry)
            info.create_system = 3
            info.external_attr = (0o100755 if entry == "Start.command" else 0o100644) << 16
            archive.writestr(info, data, compress_type=ZIP_DEFLATED)
    with ZipFile(destination) as check:
        if check.testzip():
            raise SystemExit("Invalid ZIP entry")
    print(sha(destination.read_bytes()), destination.name)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("build", "check", "pack"))
    parser.add_argument("destination", type=Path, nargs="?")
    args = parser.parse_args()
    if (args.action == "pack") != bool(args.destination):
        parser.error("Specify a destination ZIP only with pack")
    files = assets()
    expected = worker(files)
    if args.action == "build":
        if WORKER.read_bytes() != expected:
            WORKER.write_bytes(expected)
    elif expected != WORKER.read_bytes():
        parser.error("Stale Studio cache manifest. Run python3 scripts/offline.py build")
    if args.action == "pack":
        package(args.destination, files)


if __name__ == "__main__":
    main()
