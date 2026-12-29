"""Bundle Studio and Play on the same loopback origin for local handoff testing."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('zip', type=Path)
args = parser.parse_args()
if args.zip.suffix != '.zip' or args.zip.resolve().is_relative_to(root / 'website'):
    parser.error('Choose a .zip path outside website/')
with TemporaryDirectory() as temp:
    studio = Path(temp) / 'studio.zip'
    subprocess.run([sys.executable, '-B', str(root / 'Play/package.py'), '--check-worker'], check=True)
    subprocess.run([sys.executable, '-B', str(root / 'website/scripts/offline.py'), 'pack', str(studio)], check=True)
    with ZipFile(studio) as archive:
        data = {name.split('/', 1)[1]: archive.read(name) for name in archive.namelist()}
for path in (root / 'website/play').iterdir():
    if path.suffix in {'.html', '.css', '.js', '.png'} and path.is_file() and not path.is_symlink():
        data['play/' + path.name] = path.read_bytes()
mapping = json.loads(data['Files.json'])
mapping.update({name:hashlib.sha256(body).hexdigest() for name,body in data.items() if name.startswith('play/')})
data['Files.json'] = json.dumps(mapping,sort_keys=True).encode()
server = data['run.py']
if server.count(b'if key == "studio/":') != 1:
    raise SystemExit('Update Play route for the current Studio offline server.')
data['run.py'] = server.replace(b'if key == "studio/":', b'if key in ("studio/", "play/"):')
data['README.md'] = b'Open /play/ on the same local port for Play.\n\n' + data['README.md']
args.zip.parent.mkdir(parents=True,exist_ok=True)
with ZipFile(args.zip, 'w') as z:
    for name,body in sorted(data.items()):
        info = ZipInfo('Bunla-Web/' + name)
        info.create_system = 3
        info.external_attr = (0o100755 if name=='Start.command' else 0o100644) << 16
        z.writestr(info, body, compress_type=ZIP_DEFLATED)
