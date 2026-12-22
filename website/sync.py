"""Build the public files and optionally upload one verified revision from Actions."""
from hashlib import sha256
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import time
import urllib.error
import urllib.request

ROOT = Path(__file__).resolve().parent
REPO = 'budlion/bunla-studio'
SITE = 'https://bunla-studio.app'
UPLOAD = SITE + '/_publisher'
CLIENT = f'BunlaStudio-Release/1.0 (+https://github.com/{REPO})'
CDN = 'https://download.bunla-studio.app'
CHUNK = 8 * 1024 * 1024
NOTARIZATION = 'macOS-notarization.json'
TEAM_ID = '5H73P267XH'
VERSION = re.compile(r'v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*))?')

def check(condition, message):
    if not condition:
        raise ValueError(message)

def gh(*args):
    return subprocess.check_output(['gh', *args])

def select(releases):
    selected = {}
    for release in releases:
        tag = release['tag_name']
        match = VERSION.fullmatch(tag)
        if release['draft'] or not match or len(tag)>65:
            continue
        base = tuple(map(int,match.groups()[:3]))
        if base < (3,2,0):
            continue  # Older Bandroom binaries predate the Apple silicon distribution.
        pre = match[4]
        check(bool(pre)==release['prerelease'], 'Inconsistent prerelease metadata for '+tag)
        channel = 'preview' if pre else 'stable'
        rank = base + (tuple((0,int(x)) if x.isdigit() else (1,x) for x in (pre or '').split('.')),)
        if channel not in selected or rank>selected[channel][0]:
            selected[channel] = rank,release
    check(selected,'No eligible GitHub releases')
    return {key:value[1] for key,value in selected.items()}

def mac_archive(release):
    """Bind the updater's trust flags to the exact final ZIP, including on re-verification."""
    tag = release['version']
    check(VERSION.fullmatch(tag), 'Invalid release version')
    # The bootstrap and previously published unsigned manifests have no trust fields.
    signed = release.get('signed', False)
    check(type(signed) is bool and release.get('notarized', False) is signed and
          ('signed' in release) == ('notarized' in release), 'Invalid Mac trust flags')
    check(signed or '-' in tag or re.fullmatch(r'v3\.2\.[012]', tag),
          'Stable Studio releases from 3.2.3 require notarization')
    name = f"Bunla-Studio-{tag[1:]}-macOS-arm64-{'signed' if signed else 'unsigned'}.zip"
    path = '/'+tag+'/'+name
    docs = f'/{tag}/Bunla-Studio-{tag[1:]}-docs-and-skill.zip'
    check(set(release['files']) == {path,docs}, 'Expected one Mac package and one offline kit')
    mac = release['files'].get(path)
    check(mac and mac['name']==name and 0<mac['bytes']<=536870912 and
          re.fullmatch('[0-9a-f]{64}', mac['sha256']), 'Invalid Apple silicon update')
    if signed:
        expected = dict(version=tag[1:], file=name, sha256=mac['sha256'], teamID=TEAM_ID, status='Accepted')
        check(release.get('notarization') == expected, 'Invalid Mac notarization record')
    else:
        check('notarization' not in release, 'Unexpected notarization record')
    return path, mac

def output_assets(release, blobs, local=None):
    tag = release['tag_name']
    check(VERSION.fullmatch(tag), 'Invalid release version')
    assets = {a['name']:a for a in release['assets']}
    check(len(assets)==len(release['assets']), 'Duplicate asset name')
    names = {p.name for p in (local/tag).iterdir()} if local else set(assets)
    prefix = 'Bunla-Studio-'+tag[1:]+'-'
    signed = NOTARIZATION in names
    mac = prefix+'macOS-arm64-'+('signed' if signed else 'unsigned')+'.zip'
    check({n for n in names if n.startswith(prefix+'macOS-arm64-') and n.endswith('.zip')} == {mac},
          'Missing or conflicting Mac package and notarization record')
    def read(name):
        check(name in names, 'Missing release asset '+name)
        if local:
            return (local/tag/name).read_bytes()
        data = gh('release','download',tag,'-R',REPO,'-p',name,'-O','-')
        meta = assets[name]
        check(len(data)==meta['size'] and 'sha256:'+sha256(data).hexdigest()==meta['digest'], 'GitHub digest mismatch '+name)
        return data
    sums = read('SHA256SUMS').decode('ascii').splitlines()
    def verified(name):
        data=read(name)
        digest=sha256(data).hexdigest()
        check([s.split() for s in sums if s.endswith(name)] in ([[digest,name]],[[digest,'./'+name]]),'SHA256SUMS mismatch '+name)
        return data, digest
    files = {}
    result = dict(version=tag, files=files, chunkSize=CHUNK, signed=signed, notarized=signed)
    if signed:
        def unique_fields(pairs):
            check(len(dict(pairs))==len(pairs), 'Duplicate notarization field')
            return dict(pairs)
        record, _ = verified(NOTARIZATION)
        result['notarization'] = json.loads(record, object_pairs_hook=unique_fields)
    for name in (prefix+'docs-and-skill.zip', mac):
        data,digest=verified(name)
        parts=[]
        for pos in range(0,len(data),CHUNK):
            block=data[pos:pos+CHUNK]
            key=sha256(block).hexdigest()
            parts.append(key)
            blobs[key]=block
        files['/'+tag+'/'+name]=dict(name=name,bytes=len(data),sha256=digest,parts=parts)
    mac_archive(result)
    return result

def audio_preview(releases):
    """Only promote a published companion with both downloadable files."""
    candidates = {}
    for row in releases:
        tag = row['tag_name']
        match = re.fullmatch(r'audio-v(\d+)\.(\d+)\.(\d+)-dev\.(\d+)', tag, re.ASCII)
        if not match or len(tag)>65 or row['draft'] or not row['prerelease']:
            continue
        name = 'Bunla-Audio-' + tag.removeprefix('audio-v') + '-macOS-arm64.zip'
        ready = {a['name'] for a in row.get('assets', []) if a.get('state')=='uploaded' and a.get('size',0)>0}
        if {name,'SHA256SUMS'} <= ready:
            candidates[tuple(map(int,match.groups()))] = tag
    return candidates[max(candidates)] if candidates else None

def render(html, release, audio=None):
    tag=release['version']
    _,mac=mac_archive(release)
    kit=release['files'][f'/{tag}/Bunla-Studio-{tag[1:]}-docs-and-skill.zip']
    en=tag[1:]
    zh=en
    if release.get('signed'):
        replacements = [
            ('-macOS-arm64-unsigned.zip', '-macOS-arm64-signed.zip'),
            ('· Unsigned"', '· Notarized by Apple"'), ('· 未签名</span>', '· 已获 Apple 公证</span>'),
            ('Unzip to open. This preview is unsigned and unnotarized. macOS may block it.',
             'Signed with Developer ID and notarized by Apple. Unzip and move Bunla.app to Applications.'),
            ('未签名、未公证，macOS 可能阻止打开。', '已签名并通过 Apple 公证。解压后将 Bunla.app 拖到「应用程序」。')
        ]
        for before,after in replacements:
            check(before in html,'Missing Mac trust label '+before)
            html=html.replace(before,after)
    if '-' not in tag:
        html=html.replace('下载 Mac 预览版','下载 Mac 版').replace('This preview is','This build is')
    else:
        en=en.replace('-preview.', ' Preview ').replace('-rc.',' RC ')
        zh=zh.replace('-preview.', ' 预览版 ').replace('-rc.', ' 候选版 ')
    for before,after in [('3.2.0-preview.1',tag[1:]),('3.2 preview',en),('3.2 预览版',zh),
                         ('98 MB',f"{round(mac['bytes']/1e6)} MB"),('37 MB',f"{round(kit['bytes']/1e6)} MB")]:
        check(before in html,'Missing template label '+before)
        html=html.replace(before,after)
    for path in release['files']:
        check('href="/download'+path+'"' in html, 'Missing link '+path)
    if audio:
        previous = '/releases/tag/audio-v3.2.2-dev.6'
        check(html.count(previous)==1,'Missing Audio preview link')
        html=html.replace(previous,'/releases/tag/'+audio)
    return html

def build_studio(out):
    # The same manifest selects the runtime files for the site and the offline ZIP.
    from scripts import offline
    packages = out/'downloads'
    packages.mkdir(exist_ok=True)
    files = offline.assets()
    worker = offline.worker(files)
    check(worker == offline.WORKER.read_bytes(), 'Stale Studio worker. Run python3 scripts/offline.py build')
    for name, data in {**files, 'sw.js': worker}.items():
        target = out/'studio'/name
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
    archive = packages/'Bunla-Studio-Web.zip'
    portable = packages/'Bunla-Studio-Web.html'
    offline.package(archive, files)
    subprocess.run([sys.executable, str(ROOT/'scripts/offline-portable.py'),
                    '--esbuild', str(ROOT/'node_modules/.bin/esbuild'), str(portable)], check=True)
    (packages/'SHA256SUMS').write_text(''.join(
        sha256(f.read_bytes()).hexdigest()+'  '+f.name+'\n' for f in [portable,archive]))

def build(channels,blobs,audio=None):
    release=channels.get('stable') or channels['preview']
    out=ROOT/'out'
    out.mkdir(exist_ok=True)
    for stale in out.rglob("*"):
        if stale.is_file():
            stale.unlink()
    shutil.copytree(ROOT/'public',out,dirs_exist_ok=True)
    build_studio(out)
    for path in (ROOT.parent/'docs/pdf').glob('Bunla-Studio-Guide-*.pdf'):
        shutil.copyfile(path,out/path.name)
    for sheet in ('Family-Music.pdf', 'Family-Music-zh-CN.pdf'):
        shutil.copyfile(ROOT.parent/'docs/pdf'/sheet, out/'assets'/sheet)
    for path in (ROOT.parent/'Examples').glob('Canon-*.json'):
        shutil.copyfile(path,out/'examples'/path.name)
    for path in (ROOT.parent/'docs/audio').glob('*.mp3'):
        shutil.copyfile(path,out/'audio'/path.name)
    home=out/'index.html'
    home.write_text(render(home.read_text(),release,audio))
    (out/'SHA256SUMS.txt').write_text(''.join(f['sha256']+'  '+f['name']+'\n' for f in release['files'].values()))
    files={}
    for file in sorted(out.rglob('*')):
        if file.is_dir() or file.name=='_headers':
            continue
        rel=file.relative_to(out).as_posix()
        check(not file.is_symlink() and not any(x.startswith('.') for x in file.relative_to(out).parts),rel)
        data=file.read_bytes()
        check(0<len(data)<=12*1024**2,rel)
        key=sha256(data).hexdigest()
        blobs[key]=data
        files['/'+rel]=dict(sha256=key,bytes=len(data))
    return dict(commit=os.getenv('GITHUB_SHA','local'),files=files,channels=channels)

def request(url,data=None,token=None,method=None):
    # Identify the release job on the public origin, including its initial read.
    headers={'User-Agent':CLIENT}
    if token:
        headers['Authorization']='Bearer '+token
    if data is not None:
        headers['Content-Type']='application/json' if url==UPLOAD+'/manifest' else 'application/octet-stream'
    with urllib.request.urlopen(urllib.request.Request(url,data,headers,method=method),timeout=60) as r:
        return r.read()

def live():
    try:
        return json.loads(request(SITE+'/build.json'))
    except urllib.error.HTTPError as err:
        if err.code not in (404,503):
            raise
        return {}

def check_update_feed(info, channel, release):
    """Validate the exact client contract before reading from any download URL."""
    tag = release['version']
    check(info.get('channel') == channel and info.get('version') == tag, 'Wrong update channel or tag')
    mac_archive(release)
    check(all(info.get(flag) is release.get(flag, False) for flag in ('signed', 'notarized')),
          'Incorrect Mac update trust flags')
    check(info.get('releaseNotes') == 'https://github.com/'+REPO+'/releases/tag/'+tag,'Incorrect release notes')
    expected = {f['name']:dict(name=f['name'], sha256=f['sha256'], bytes=f['bytes'], url=CDN+path)
                for path, f in release['files'].items()}
    entries = info.get('downloads')
    check(isinstance(entries,list) and len(entries)==len(expected), 'Missing or duplicate downloads')
    check({item['name']:item for item in entries}==expected, 'Update download metadata differs from the verified release')

def verify_mac_cdn(release):
    """Exercise the same immutable URL used by the native app, independently of /download/."""
    path, mac = mac_archive(release)
    url = CDN+path
    req = urllib.request.Request(url, headers={'User-Agent':CLIENT, 'Accept-Encoding':'identity'})
    digest = sha256()
    received = 0
    with urllib.request.urlopen(req,timeout=90) as r:
        check(r.geturl()==url and r.status==200, 'Unexpected CDN response')
        check(r.headers.get('Accept-Ranges')=='bytes', 'Resumable updates unavailable')
        check(r.headers.get('Content-Type','').split(';')[0]=='application/zip', 'Expected a ZIP from the CDN')
        while chunk := r.read(1024*1024):
            received += len(chunk)
            check(received<=mac['bytes'], 'Oversized Mac package')
            digest.update(chunk)
    check(received==mac['bytes'] and digest.hexdigest()==mac['sha256'], 'CDN Mac package mismatch')
    print('Verified Mac update',url,received,digest.hexdigest())

def publish(plan,blobs):
    prior=live()
    known={f['sha256'] for f in prior.get('files',{}).values()}
    for channel,release in prior.get('channels',{}).items():
        check(channel in plan['channels'],'Refusing to drop a channel')
        for f in release['files'].values():
            known.update(f['parts'])
    endpoint=os.environ['ACTIONS_ID_TOKEN_REQUEST_URL']
    from urllib.parse import quote
    token=json.loads(request(endpoint+('&' if '?' in endpoint else '?')+'audience='+quote(UPLOAD,safe=''),
                             token=os.environ['ACTIONS_ID_TOKEN_REQUEST_TOKEN']))['value']
    # Never echo the short-lived identity token or its request URL.
    def put(name,data):
        for attempt in range(8):
            try:
                return request(UPLOAD+'/'+name,data,token,'PUT')
            except urllib.error.HTTPError as err:
                if err.code not in (409,429,500,502,503,504) or attempt==7:
                    raise RuntimeError('Publish failed: '+str(err.code)+' '+name) from None
                time.sleep(min(20,2**attempt))
    changed=set(blobs)-known
    print('Uploading',len(changed),'verified objects')
    for key in sorted(changed):
        put(key,blobs[key])
    put('manifest',json.dumps(plan).encode())
    for _ in range(24):
        if (current:=live()).get('run')==int(os.environ['GITHUB_RUN_NUMBER']) and current.get('channels')==plan['channels']:
            expected=plan['files']['/index.html']['sha256']
            if sha256(request(SITE+'/?lang=en')).hexdigest()==expected:
                break
        time.sleep(5)
    else:
        raise RuntimeError('Live revision has not propagated')
    for channel,release in plan['channels'].items():
        for attempt in range(18):
            try:
                info=json.loads(request('https://update.bunla-studio.app/'+channel+'.json?run='+os.environ['GITHUB_RUN_ID']+'-'+str(attempt)))
                if info['version']==release['version']:
                    break
            except urllib.error.HTTPError as err:
                if err.code not in (404,503):
                    raise
            time.sleep(5)
        else:
            raise RuntimeError('Update metadata not yet live')
        check_update_feed(info,channel,release)
        verify_mac_cdn(release)
        for path,f in release['files'].items():
            data=request(SITE+'/download'+path)
            check(sha256(data).hexdigest()==f['sha256'],'Download mismatch '+path)
            print('Verified',path,len(data))
    print('Live',plan['commit'])

if __name__=='__main__':
    os.chdir(ROOT)
    blobs={}
    audio=None
    if '--fixture' in sys.argv:
        seed=json.loads(Path('distribution/release.json').read_text())
        channels={'preview':seed}
    else:
        pages=json.loads(gh('api','--paginate','--slurp','repos/'+REPO+'/releases?per_page=100'))
        releases=[r for group in pages for r in group]
        channels={c:output_assets(r,blobs) for c,r in select(releases).items()}
        audio=audio_preview(releases)
    plan=build(channels,blobs,audio)
    print('Website',len(plan['files']),'files',[(c,r['version']) for c,r in channels.items()])
    if '--publish' in sys.argv:
        check('--fixture' not in sys.argv and os.getenv('GITHUB_REF')=='refs/heads/main','Only main can publish')
        publish(plan,blobs)
