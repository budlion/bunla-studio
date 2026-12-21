"""Rebuild the distribution Worker's original offline fallback from verified archives."""
from pathlib import Path
from hashlib import sha256
import json,sys
from sync import ROOT,CHUNK,check

root=ROOT/'distribution'
seed=json.loads((root/'release.json').read_text())
target=root/'objects'
target.mkdir(exist_ok=True)
for f in seed['files'].values():
    data=(Path(sys.argv[1])/f['name']).read_bytes()
    check(sha256(data).hexdigest()==f['sha256'],'Invalid bootstrap archive')
    for i in range(0,len(data),CHUNK):
        (target/(f['sha256']+'-'+str(i//CHUNK)+'.bin')).write_bytes(data[i:i+CHUNK])
