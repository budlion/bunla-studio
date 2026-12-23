"""Prepare a standalone local Play resource without downloads or build dependencies."""
import base64
import hashlib
import html
import re
import sys
from pathlib import Path

root = Path(__file__).resolve().parent
web = root.parent / 'website'
source = web / 'play'
bundle = root / 'Bundle'
worker = source / 'sw.js'
worker_text = worker.read_text()
# Derive the shell from the same page that is bundled below. The worker's
# own logic is part of its cache version, excluding the generated block.
page = (source / 'index.html').read_text(encoding='utf-8')
references = re.findall(r"""(?:src|href)=["'](?:\./|/play/)?([\w.-]+\.(?:js|css|png))(?:[?#][^"']*)?["']""", page)
paths = list(dict.fromkeys(['index.html', *references]))
for asset in ('language.js', 'icon.png'):
    if (source / asset).is_file() and asset not in paths:
        paths.append(asset)
paths += ['../studio/engine/' + f for f in ('bank.bin', 'NOTICE.txt', 'FluidR3-License.txt', 'LICENSE')]
block = re.compile(r'^// BEGIN Play assets$.*?^// END Play assets$', re.M | re.S)
if len(block.findall(worker_text)) != 1 or 'devices.js' not in paths or 'play.css' not in paths:
    raise ValueError('Incomplete Play offline manifest')
digest = hashlib.sha256(block.sub('', worker_text).encode())
entries = []
for path in paths:
    asset = hashlib.sha256((source / path).read_bytes()).digest()
    digest.update(path.encode())
    digest.update(asset)
    entries.append(f"  '{path}': 'sha256-{base64.b64encode(asset).decode('ascii')}',")
manifest = ['// BEGIN Play assets', f"const version = '{digest.hexdigest()[:24]}'",
            'const assets = {', *entries, '}', '// END Play assets']
updated = block.sub('\n'.join(manifest), worker_text)
if sys.argv[1:] == ['--check-worker']:
    if updated != worker_text:
        raise SystemExit('Stale Play worker. Run python3 Play/package.py')
    raise SystemExit(0)
if updated != worker_text:
    worker.write_text(updated)
bundle.mkdir(exist_ok=True)
rules = ("default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; "
         "img-src data: blob:; media-src data: blob:; base-uri 'none'; form-action 'none'")
page = re.sub(r'(<meta http-equiv="Content-Security-Policy" content=")[^"]+', lambda m: m[1]+rules, page)
page = page.replace('<link rel="stylesheet" href="play.css">',
                    '<style>'+ (source / 'play.css').read_text()+'</style>')
icon = base64.b64encode((source / 'icon.png').read_bytes()).decode('ascii')
page = page.replace('"icon.png"', '"data:image/png;base64,' + icon + '"')
engine = web / 'studio' / 'engine'
bank = (engine / 'bank.bin').read_bytes()
if not bank.startswith(b'BUN2'):
    raise ValueError('Missing instrument bank')
page = page.replace('<script src="instrument.js">',
                    '<script>window.bunlaRegions="'+base64.b64encode(bank).decode('ascii')+
                    '"</script>\n<script src="instrument.js">')
page = re.sub(r'<script src="([\w-]+\.js)"></script>',
              lambda m: '<script>\n'+(source / m[1]).read_text()+'\n</script>', page)
if '<script src=' in page or 'window.bunlaRegions="' not in page:
    raise ValueError('Incomplete resource bundle')
licenses = []
for filename in ('NOTICE.txt', 'FluidR3-License.txt', 'LICENSE'):
    licenses.append(filename+'\n\n'+(engine / filename).read_text())
    (bundle / filename).write_bytes((engine / filename).read_bytes())
# Preserve attribution when only the self-contained HTML is copied.
notice = html.escape('\n\n'.join(licenses))
page = page.replace('<span class="stamp">BUNLA PLAY</span>', '''<button class="stamp"
 onclick="document.getElementById('licenses').showModal()" aria-label="Instrument licenses">BUNLA PLAY</button>
 <dialog id="licenses" style="max-width:min(620px,88vw);max-height:70vh;background:#282548;color:white;border-radius:16px;border:1px solid #9690c7">
 <button style="position:sticky;top:0" onclick="this.closest('dialog').close()">Close</button>
 <pre style="white-space:pre-wrap;text-align:left;overflow-wrap:anywhere">'''+notice+'''</pre></dialog>''')
(bundle / 'index.html').write_text(page, encoding='utf-8')
print(f'Bundled {len(bank):,} instrument bank bytes and all Play UI assets.')
