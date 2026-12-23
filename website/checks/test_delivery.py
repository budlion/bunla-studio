import hashlib
import io
import unittest
import zipfile
from deliver import unpack


class Delivery(unittest.TestCase):
    def load(self, name='public/index.html', digest=None, revision='b'*40):
        data = io.BytesIO()
        with zipfile.ZipFile(data, 'w') as archive:
            archive.writestr('revision', 'b'*40)
            archive.writestr(name, b'html')
        raw = data.getvalue()
        return unpack(raw, digest or hashlib.sha256(raw).hexdigest(), revision)

    def test_verified_bytes_only(self):
        files, blobs = self.load()
        self.assertEqual(blobs[files['/index.html']['sha256']], b'html')

    def test_dangerous_paths_and_stale_payloads(self):
        for path in ['../config', 'public/../config', 'public/a/.env', 'private/log', 'public//bad']:
            with self.subTest(path=path), self.assertRaises(ValueError):
                self.load(path)
        with self.assertRaises(ValueError):
            self.load(revision='c'*40)
        with self.assertRaises(ValueError):
            self.load(digest='0'*64)
