"""Accept the tested static site as data. Only the protected checkout runs code."""
from hashlib import sha256
from io import BytesIO
import json
import os
from pathlib import PurePosixPath
import re
import stat
import zipfile

import sync
from sync import check


def unpack(data, digest, revision):
    check(re.fullmatch('[0-9a-f]{40}', revision) and sha256(data).hexdigest() == digest, 'Wrong site payload')
    files, blobs = {}, {}
    with zipfile.ZipFile(BytesIO(data)) as archive:
        entries = archive.infolist()
        check(len(entries) <= 2048 and sum(i.file_size for i in entries) <= 128*1024**2, 'Site too large')
        check(archive.namelist().count('revision') == 1 and
              archive.read('revision') == revision.encode('ascii'), 'Wrong site revision')
        for info in entries:
            if info.filename == 'revision':
                continue
            name = info.filename
            path = PurePosixPath(name)
            check(re.fullmatch(r'public/[A-Za-z0-9_-][A-Za-z0-9_./-]*', name)
                  and str(path) == name and all(not p.startswith('.') for p in path.parts)
                  and not stat.S_ISLNK(info.external_attr >> 16)
                  and 0 < info.file_size <= 12*1024**2, 'Invalid site entry')
            key = name[len('public'):]
            check(key not in files, 'Duplicate site entry')
            body = archive.read(info)
            digest = sha256(body).hexdigest()
            blobs[digest] = body
            files[key] = dict(sha256=digest, bytes=len(body))
    return files, blobs


def deliver():
    revision = os.environ['GITHUB_SHA']
    blob = os.environ['PUBLIC_BLOB']
    check(os.environ['GITHUB_REF'] == 'refs/heads/main' and re.fullmatch('[a-f0-9]{40}', blob), 'Unsafe source')
    repo = 'repos/' + sync.REPO
    data = sync.gh('api', '--allow-escape-sequences', '-H', 'Accept: application/vnd.github.raw+json',
                   repo + '/git/blobs/' + blob)
    files, blobs = unpack(data, os.environ['PUBLIC_DIGEST'], revision)
    pages = json.loads(sync.gh('api', '--paginate', '--slurp', repo + '/releases?per_page=100'))
    releases = [r for page in pages for r in page]
    channels = {c:sync.output_assets(r, blobs) for c,r in sync.select(releases).items()}
    primary = channels.get('stable') or channels['preview']
    def content(key):
        return blobs[files[key]['sha256']].decode()
    expected = ''.join(f['sha256'] + '  ' + f['name'] + '\n' for f in primary['files'].values())
    check(expected == content('/SHA256SUMS.txt'), 'Release changed since site validation')
    check(all(key in files for key in sync.AUDIO_FILES), 'Missing Audio assets')
    audio = sync.audio_release(releases, channels) or sync.AUDIO_TEMPLATE
    sync.validate_audio_pages(content('/index.html'), content('/audio.html'), audio)
    check(sync.gh('api', repo + '/commits/main', '--jq', '.sha').decode().strip() == revision, 'Main moved')
    sync.publish(dict(commit=revision, files=files, channels=channels), blobs)


if __name__ == '__main__':
    deliver()
