# SPDX-License-Identifier: Apache-2.0
"""Run from website/ after staging the site. python3 checks/webkit-mixer.py out"""
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer


class Handler(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript",
                      ".wasm": "application/wasm", ".webmanifest": "application/manifest+json"}

    def log_message(self, fmt, *args):
        if " 200 " not in fmt % args:
            print(fmt % args, flush=True)


source = Path(__file__).with_suffix(".m").resolve()
site = Path(sys.argv[1] if len(sys.argv) == 2 else "out").resolve()
work = Path(tempfile.mkdtemp(prefix="bunla-wk-"))
print("WebKit evidence:", work, flush=True)
shutil.copytree(site / "studio", work / "public" / "studio")
subprocess.run(["clang", "-fobjc-arc", "-framework", "Cocoa", "-framework", "WebKit",
                str(source), "-o", str(work / "probe")], check=True)
os.chdir(work / "public")
with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server:
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        for width, height, lang in [(1280, 840, "en"), (390, 844, "en"), (320, 667, "zh"), (844, 390, "en")]:
            qa = work / f"qa-{width}"
            home, tmp = qa / "home", qa / "tmp"
            home.mkdir(parents=True)
            tmp.mkdir()
            env = {"HOME": str(home), "CFFIXED_USER_HOME": str(home), "TMPDIR": str(tmp) + "/",
                   "PATH": "/usr/bin:/bin", "BUNLA_WK_QA": str(qa)}
            url = f"http://127.0.0.1:{server.server_port}/studio/?lang={lang}&fx=1"
            result = subprocess.run([str(work / "probe"), url, str(width), str(height)], env=env,
                                    cwd=work, timeout=75, stdout=subprocess.PIPE,
                                    stderr=subprocess.STDOUT, text=True)
            (qa / "webkit.log").write_text(result.stdout, encoding="utf-8")
            print(result.stdout, flush=True)
            result.check_returncode()
    finally:
        server.shutdown()
