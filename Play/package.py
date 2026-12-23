"""Prepare a standalone local Play resource without downloads or build dependencies."""
import base64
import hashlib
import html
import re
from pathlib import Path

root = Path(__file__).resolve().parent
web = root.parent / 'website'
source = web / 'play'
bundle = root / 'Bundle'
bundle.mkdir(exist_ok=True)
worker = source / 'sw.js'
worker_text = worker.read_text()
paths = sorted(re.findall(r"'([.\w/-]+)'", worker_text.split('const keys = [')[1].split('].map')[0]))
digest = hashlib.sha256()
for path in paths:
    digest.update(path.encode())
    digest.update(hashlib.sha256((source / path).read_bytes()).digest())
updated = re.sub(r"const version = '[^']+'", "const version = '"+digest.hexdigest()[:24]+"'", worker_text)
if updated != worker_text:
    worker.write_text(updated)
page = (source / 'index.html').read_text(encoding='utf-8')
rules = ("default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; "
         "img-src data: blob:; media-src data: blob:; base-uri 'none'; form-action 'none'")
page = re.sub(r'(<meta http-equiv="Content-Security-Policy" content=")[^"]+', lambda m: m[1]+rules, page)
page = page.replace('<link rel="stylesheet" href="play.css">',
                    '<style>'+ (source / 'play.css').read_text()+'</style>')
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
