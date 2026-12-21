"""Run the Mac update client against a private loopback origin with no external requests."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import subprocess
import sys
import threading


class Fixture(BaseHTTPRequestHandler):
    def do_GET(self):
        code, mime, content = {
            '/package': (200, 'application/zip', b'PK\x03\x04test'),
            '/wrong': (200, 'text/html', b'error'),
            '/oversized': (200, 'application/zip', b'PK\x03\x04' + b'a' * 128),
            '/redirect': (302, 'text/html', b''),
            '/stable.json': (404, 'text/plain', b'Not found'),
            '/preview.json': (200, 'application/json', b'{"channel":"preview"}'),
        }.get(self.path, (500, 'text/plain', b''))
        self.send_response(code)
        if code == 302:
            self.send_header('Location', '/package')
        self.send_header('Content-Type', mime)
        self.send_header('Content-Length', str(len(content)))
        self.end_headers()
        self.wfile.write(content)

    def log_message(self, *_):
        pass


with ThreadingHTTPServer(('127.0.0.1', 0), Fixture) as server:
    runner = threading.Thread(target=server.serve_forever, daemon=True)
    runner.start()
    try:
        subprocess.run([*sys.argv[1:], f'http://127.0.0.1:{server.server_port}'], check=True, timeout=60)
    finally:
        server.shutdown()
        runner.join()
