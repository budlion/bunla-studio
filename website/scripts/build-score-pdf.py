#!/usr/bin/env python3
"""Rebuild the offline PDF viewer dependency using a local npm tarball and esbuild 0.27.2.
https://registry.npmjs.org/pdfjs-dist/-/pdfjs-dist-6.5.438.tgz
"""
import argparse
import base64
import hashlib
from pathlib import Path
import subprocess
import tarfile
import tempfile

INTEGRITY = "vg8Pw1x+AFKy4AMDvhuWl5cOYV8d698UoEANoFFhc79hqXDnZQqnOXoxw3HG907WHOg1JYOvLhP756boddFxpA=="
DEST = Path(__file__).resolve().parents[1] / "studio" / "pdf-engine.js"


def build(tarball, esbuild):
    if base64.b64encode(hashlib.sha512(tarball.read_bytes()).digest()).decode() != INTEGRITY:
        raise ValueError("Expected the official pdfjs-dist 6.5.438 tarball")
    with tempfile.TemporaryDirectory() as folder, tarfile.open(tarball) as archive:
        license_text = archive.extractfile("package/LICENSE").read().decode().strip()
        for file in ("pdf.min.mjs", "pdf.worker.min.mjs"):
            data = archive.extractfile("package/legacy/build/" + file).read()
            (Path(folder) / file).write_bytes(data)
        # Register the in-process handler before getDocument to avoid external
        # worker URLs on file:, portable HTML and nonce-only WKWebView pages.
        entry = """
        import {getDocument} from './pdf.min.mjs'
        import {WorkerMessageHandler} from './pdf.worker.min.mjs'
        globalThis.pdfjsWorker = { WorkerMessageHandler }
        export { getDocument }
        """
        code = subprocess.check_output([
            esbuild, "--bundle", "--format=iife", "--global-name=pdf",
            "--target=safari17,chrome120", "--platform=browser", "--minify",
            "--legal-comments=inline", '--define:import.meta.url="about:blank"'
        ], input=entry, cwd=folder, text=True)
    header = """/*! PDF.js 6.5.438, Copyright 2024 Mozilla Foundation
 * Bundled with local worker and deferred initialization by Bunla.
 * Rebuild with website/scripts/build-score-pdf.py
""" + "\n".join(line.rstrip() for line in license_text.splitlines()) + "\n*/\n"
    body = header + "globalThis.BunlaPDFEngine = (() => { let cached; return () => {\n" \
        + "if (!cached) {\n" + code + "cached = pdf;\n}\nreturn cached;\n}; })();\n"
    if "</script" in body.lower():
        raise ValueError("Unsafe inline script")
    DEST.write_text(body, encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("tarball", type=Path)
    parser.add_argument("--esbuild", default="esbuild")
    args = parser.parse_args()
    build(args.tarball, args.esbuild)
