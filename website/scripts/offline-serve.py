#!/usr/bin/env python3
"""Serve the extracted Bunla Studio package only on this device."""
import argparse
import json
import mimetypes
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
import webbrowser

ROOT = Path(__file__).resolve().parent
MIME = {
    ".js": "text/javascript", ".mjs": "text/javascript",
    ".css": "text/css", ".html": "text/html; charset=utf-8",
    ".wasm": "application/wasm", ".bin": "application/octet-stream",
    ".webmanifest": "application/manifest+json",
}


class Handler(BaseHTTPRequestHandler):
    def send_head(self):
        expected = "127.0.0.1:" + str(self.server.server_port)
        if self.headers.get("Host") != expected:
            self.send_error(403)
            return
        address = urlsplit(self.path)
        key = address.path.lstrip("/")
        if address.netloc or address.scheme or address.path != "/" + key:
            self.send_error(404)
            return
        if key in ("", "studio"):
            self.send_response(302)
            self.send_header("Location", "/studio/" + ("?" + address.query if address.query else ""))
            self.end_headers()
            return
        if key in ("studio/", "play/"):
            key += "index.html"
        if key not in self.server.allowed:
            self.send_error(404)
            return
        path = ROOT / key
        if ROOT not in path.resolve().parents or not path.is_file():
            self.send_error(404)
            return
        mime = MIME.get(path.suffix) or mimetypes.guess_type(key)[0] or "text/plain"
        self.send_response(200)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(path.stat().st_size))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cache-Control", "no-cache")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.end_headers()
        return path

    def do_HEAD(self):
        self.send_head()

    def do_GET(self):
        path = self.send_head()
        if path is not None:
            try:
                self.wfile.write(path.read_bytes())
            except (BrokenPipeError, ConnectionResetError):
                pass

    def log_message(self, *args):
        pass


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--port", type=int, default=8732)
    ap.add_argument("--no-open", action="store_true", help="Do not open a browser tab")
    args = ap.parse_args()
    if not 0 <= args.port <= 65535:
        ap.error("Choose a valid TCP port.")
    files = json.loads((ROOT / "Files.json").read_text(encoding="utf-8"))
    try:
        server = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    except OSError as exc:
        ap.error(f"Could not start Studio ({exc}). Close the other server or try --port 8733.")
    with server:
        server.allowed = set(files)
        address = f"http://127.0.0.1:{server.server_port}/studio/"
        print(address, flush=True)
        print("Press Ctrl+C to stop Bunla Studio.", flush=True)
        if not args.no_open:
            webbrowser.open(address)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
