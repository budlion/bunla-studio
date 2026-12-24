"""Build the public files and optionally upload one verified revision from Actions."""
from hashlib import sha256
from base64 import b64encode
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
AUDIO_TEMPLATE = 'audio-v3.2.4-beta.1'
AUDIO_FILES = ('/audio.html','/bunla-audio.js','/bunla-audio.css','/navigation.js',
               '/assets/BunlaAudio.svg','/assets/audio-console.png','/assets/audio-overview.png')
FAMILY_FILES = ('/family.css','/bunla-play.js','/assets/family-studio.webp','/assets/family-audio.webp',
                '/assets/family-play.webp','/assets/play-library.webp','/assets/play-score.webp',
                '/assets/play-board.webp','/assets/audio-board.webp')
PLAY_FILES = ('index.html','icon.png','play.css','language.js','instrument.js','devices.js',
              'surfaces.js','performance.js','practice.js','board-audio.js','effects.js','voices.js','library.js')
PLAY_STUDIO = ('board.js', 'board-editor.js', 'live-score.css', 'pdf-engine.js',
               'live-score-import.js', 'live-score-pdf.js', 'live-score.js')
PLAY_SHARED = ('bank.bin','NOTICE.txt','FluidR3-License.txt','LICENSE')
MAX_SITE_FILE_BYTES = 12*1024**2
TEAM_ID = '5H73P267XH'
VERSION = re.compile(r'v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*))?', re.ASCII)

def check(condition, message):
    if not condition:
        raise ValueError(message)

def gh(*args):
    return subprocess.check_output(['gh', *args])

def release_match(tag):
    # Strip the product prefix before deciding whether a tag is a prerelease.
    version = tag.removeprefix('audio-')
    match = VERSION.fullmatch(version)
    if not match or len(version)>65:
        return None
    if match[4] and any(re.fullmatch(r'0[0-9]+',part) for part in match[4].split('.')):
        return None
    if tag.startswith('audio-') and match[4] and not re.fullmatch(r'(dev|preview|beta|rc)\.(0|[1-9][0-9]*)',match[4]):
        return None
    return match

def release_rank(match):
    base = tuple(map(int,match.groups()[:3]))
    label = tuple((0,int(x)) if x.isdigit() else (1,x) for x in (match[4] or '').split('.'))
    return base + (label,)

def uploaded(release):
    return {a['name'] for a in release.get('assets',[]) if a.get('state')=='uploaded' and a.get('size',0)>0}

def audio_package(tag):
    return f"Bunla-Audio-{tag.removeprefix('audio-v')}-macOS-arm64.zip"

def package_names(tag, signed):
    """The last archive is always the native Mac update."""
    if tag.startswith('audio-'):
        check(signed, 'Audio updates require notarization')
        return (audio_package(tag),)
    prefix = 'Bunla-Studio-'+tag[1:]+'-'
    return prefix+'docs-and-skill.zip', prefix+'macOS-arm64-'+('signed' if signed else 'unsigned')+'.zip'

def select(releases):
    selected = {}
    for release in releases:
        tag = release['tag_name']
        match = release_match(tag)
        if release['draft'] or not match:
            continue
        rank = release_rank(match)
        pre = match[4]
        channel = 'preview' if pre else 'stable'
        if tag.startswith('audio-'):
            required = {audio_package(tag),NOTARIZATION,'SHA256SUMS'}
            if bool(pre)!=release['prerelease'] or not required <= uploaded(release):
                continue  # Legacy Audio previews have no notarization record.
            channel = 'audio-'+channel
        else:
            if rank[:3] < (3,2,0):
                continue  # Older Bandroom binaries predate the Apple silicon distribution.
            check(bool(pre)==release['prerelease'], 'Inconsistent prerelease metadata for '+tag)
        if channel not in selected or rank>selected[channel][0]:
            selected[channel] = rank,release
    check('stable' in selected or 'preview' in selected,'No eligible Studio releases')
    return {key:value[1] for key,value in selected.items()}

def mac_archive(release):
    """Bind the updater's trust flags to the exact final ZIP, including on re-verification."""
    tag = release['version']
    match = release_match(tag)
    check(match, 'Invalid release version')
    # The bootstrap and previously published unsigned manifests have no trust fields.
    signed = release.get('signed', False)
    check(type(signed) is bool and release.get('notarized', False) is signed and
          ('signed' in release) == ('notarized' in release), 'Invalid Mac trust flags')
    packages = package_names(tag,signed)
    check(signed or match[4] or re.fullmatch(r'v3\.2\.[012]', tag),
          'Stable Studio releases from 3.2.3 require notarization')
    name = packages[-1]
    path = '/'+tag+'/'+name
    check(set(release['files']) == {f'/{tag}/{n}' for n in packages}, 'Unexpected release files')
    mac = release['files'].get(path)
    check(mac and mac['name']==name and type(mac['bytes']) is int and 0<mac['bytes']<=536870912 and
          re.fullmatch('[0-9a-f]{64}', mac['sha256']), 'Invalid Apple silicon update')
    if signed:
        version = tag.removeprefix('audio-')[1:]
        expected = dict(version=version, file=name, sha256=mac['sha256'], teamID=TEAM_ID, status='Accepted')
        check(release.get('notarization') == expected, 'Invalid Mac notarization record')
    else:
        check('notarization' not in release, 'Unexpected notarization record')
    return path, mac

def output_assets(release, blobs, local=None):
    tag = release['tag_name']
    check(release_match(tag), 'Invalid release version')
    assets = {a['name']:a for a in release['assets']}
    check(len(assets)==len(release['assets']), 'Duplicate asset name')
    names = {p.name for p in (local/tag).iterdir()} if local else set(assets)
    signed = NOTARIZATION in names
    packages = package_names(tag,signed)
    # Studio also ships a kit and Simulator build. Audio ships just its Mac ZIP.
    prefix = '' if tag.startswith('audio-') else 'Bunla-Studio-'+tag[1:]+'-macOS-arm64-'
    check({n for n in names if n.startswith(prefix) and n.endswith('.zip')} == {packages[-1]},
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
    pending = {}
    result = dict(version=tag, files=files, chunkSize=CHUNK, signed=signed, notarized=signed)
    if signed:
        def unique_fields(pairs):
            check(len(dict(pairs))==len(pairs), 'Duplicate notarization field')
            return dict(pairs)
        record, _ = verified(NOTARIZATION)
        result['notarization'] = json.loads(record, object_pairs_hook=unique_fields)
    for name in packages:
        data,digest=verified(name)
        parts=[]
        for pos in range(0,len(data),CHUNK):
            block=data[pos:pos+CHUNK]
            key=sha256(block).hexdigest()
            parts.append(key)
            pending[key]=block
        files['/'+tag+'/'+name]=dict(name=name,bytes=len(data),sha256=digest,parts=parts)
    mac_archive(result)
    blobs.update(pending)
    return result

def audio_release(releases,channels=None):
    """Offer stable first. Keep previews in their own feed for beta users."""
    for key in ('audio-stable','audio-preview'):
        if channels and key in channels:
            return channels[key]['version']
    candidates = {}
    for row in releases:
        tag = row['tag_name']
        match = release_match(tag)
        if not match or not tag.startswith('audio-') or row['draft'] or not row['prerelease']:
            continue
        if (match[4] or '').startswith('dev.') and {audio_package(tag),'SHA256SUMS'} <= uploaded(row):
            candidates[release_rank(match)] = tag
    return candidates[max(candidates)] if candidates else None

def validate_audio_pages(home: str, page: str, audio: str) -> None:
    # The other-version and "Mac Beta" checks run only for stable tags.
    from html.parser import HTMLParser

    class Doc(HTMLParser):
        def __init__(self, html):
            super().__init__(convert_charrefs=True)
            self.links, self.text = [], []
            self.feed(html)
            self.close()

        def handle_starttag(self, tag, attrs):
            d = dict(reversed(attrs))  # first duplicate attribute wins, as in browsers
            self.text += [v for v in d.values() if v]
            if d.get("href") is not None:
                self.links.append((tag, d))

        def handle_data(self, data):
            self.text.append(data)

        def hrefs(self, cls):
            return [d["href"] for t, d in self.links
                    if t == "a" and cls in (d.get("class") or "").split()]

    match = release_match(audio)
    check(audio.startswith('audio-v') and match, 'Invalid Audio tag')
    base = f'https://github.com/{REPO}/releases'
    h, p = Doc(home), Doc(page)
    entries = [d['href'] for t,d in h.links if t=='a' and 'data-audio-page' in d]
    check(entries == ['audio.html?lang=zh'] * 2, 'Both home links must open the Audio page')
    for doc, cls in ((h,'audio-release'),(p,'notes-link')):
        check(doc.hrefs(cls) == [f'{base}/tag/{audio}'], 'Wrong Audio release on '+cls)
    if not match[4]:
        check(p.hrefs('get') == [f'{base}/download/{audio}/{audio_package(audio)}'],
              'Wrong stable Audio download')
        for doc in (h,p):
            for _, attrs in doc.links:
                version = re.search(r'/releases/(?:tag|download)/(audio-v[^/?#]+)',attrs['href'])
                check(not version or version[1]==audio, 'Stale Audio link '+attrs['href'])
            check('mac beta' not in ' '.join(doc.text).lower(), 'Stale Audio beta label')

def render_audio(html, audio):
    """The checked beta Installer belongs only to that exact release."""
    if not audio or audio == AUDIO_TEMPLATE:
        return html
    match = release_match(audio)
    check(audio.startswith('audio-v') and match, 'Invalid Audio tag')
    root = 'https://github.com/'+REPO+'/releases/'
    installer = root+'download/'+AUDIO_TEMPLATE+'/Bunla-Audio-3.2.4-beta.1-macOS-arm64-r2.pkg'
    check(installer in html, 'Audio installer link missing')
    # The legacy dev fallback can lack a notarization manifest. Only the stable
    # channel always has a verified, signed ZIP from output_assets().
    link = root+'tag/'+audio
    if not match[4]:
        link = root+'download/'+audio+'/'+audio_package(audio)
        html = html.replace('data-stable hidden','data-stable')
        if tuple(map(int,match.groups()[:3])) >= (3,3,0):
            html = html.replace('data-overview hidden','data-overview')
        if tuple(map(int,match.groups()[:3])) >= (3,4,0):
            html = html.replace('data-boards hidden','data-boards')
            html = html.replace('assets/audio-console.png','assets/family-audio.webp')
        html = html.replace('Mac Beta','Mac').replace('Console preview','Console').replace('新版调音台预览','调音台')
    elif not match[4].startswith('beta.'):
        html = html.replace('Mac Beta','Mac Preview')
    html = html.replace(' · not in 3.2.4-beta.1','').replace(' · 3.2.4-beta.1 尚未包含','')
    return html.replace(installer,link).replace('3.2.4-beta.1',audio.removeprefix('audio-v'))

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
        previous = '/releases/tag/'+AUDIO_TEMPLATE
        check(html.count(previous)==1,'Missing Audio release link')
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

def build_play(out):
    """Verify the checked-in Play worker against the bytes the website will serve."""
    source, target = ROOT/'play', out/'play'
    target.mkdir(exist_ok=True)
    for name in (*PLAY_FILES, 'sw.js'):
        path = source/name
        check(path.is_file() and not path.is_symlink(), 'Missing or unsafe Play file '+name)
        check(0<path.stat().st_size<=MAX_SITE_FILE_BYTES, 'Invalid Play file size '+name)
        shutil.copyfile(path, target/name)
    verify_play(target)

def verify_play(target):
    # Match the cache revision in Play/package.py without running the native bundler.
    # The instrument bank and notices already belong to the sibling Studio mount.
    worker = (target/'sw.js').read_text(encoding='utf-8')
    block = re.compile(r'^// BEGIN Play assets$.*?^// END Play assets$', re.M | re.S)
    sections = block.findall(worker)
    check(len(sections)==1, 'Missing Play worker manifest')
    lines = sections[0].splitlines()
    required = set(PLAY_FILES) | {'../studio/'+name for name in PLAY_STUDIO} | {'../studio/engine/'+name for name in PLAY_SHARED}
    rows = lines[3:-2]
    check(len(rows)==len(required) and lines[2]=='const assets = {' and lines[-2]=='}',
          'Incomplete Play worker manifest')
    revision = sha256(block.sub('',worker).encode())
    for row in rows:
        entry = re.fullmatch(r"  '([^']+)': '(sha256-[A-Za-z0-9+/]{43}=)',",row)
        check(entry and entry[1] in required, 'Unexpected Play worker entry')
        name, integrity = entry.groups()
        required.remove(name)
        path = target/name
        check(path.is_file() and not path.is_symlink() and 0<path.stat().st_size<=MAX_SITE_FILE_BYTES,
              'Invalid Play asset '+name)
        digest = sha256(path.read_bytes()).digest()
        check('sha256-'+b64encode(digest).decode('ascii')==integrity, 'Stale Play asset '+name)
        revision.update(name.encode())
        revision.update(digest)
    check(lines[1]==f"const version = '{revision.hexdigest()[:24]}'", 'Stale Play worker version')

def play_mac(releases):
    """Keep Play downloads separate from the Studio and Audio update channels."""
    stable = []
    for release in releases:
        tag = release['tag_name']
        if not tag.startswith('play-v') or release['draft'] or release['prerelease']:
            continue
        match = release_match(tag[5:])
        if match and not match[4]:
            stable.append((release_rank(match), release))
    if not stable:
        return ''
    release = max(stable, key=lambda entry: entry[0])[1]
    tag = release['tag_name']
    version = tag[6:]
    stem = 'Bunla-Play-'+version+'-macOS-arm64'
    packages = [stem+'.zip', stem+'.pkg']
    assets = {a['name']: a for a in release['assets']}
    check(len(assets)==len(release['assets']) and
          {*packages, NOTARIZATION, 'SHA256SUMS'} <= uploaded(release), 'Incomplete Play release')
    def read(name):
        data = gh('release','download',tag,'-R',REPO,'-p',name,'-O','-')
        check(len(data)==assets[name]['size'] and
              'sha256:'+sha256(data).hexdigest()==assets[name]['digest'], 'Bad Play metadata')
        return data
    record = read(NOTARIZATION)
    digests = {name: assets[name]['digest'].removeprefix('sha256:') for name in packages}
    check(all(re.fullmatch('[0-9a-f]{64}', digest) and assets[name]['digest']=='sha256:'+digest
              for name, digest in digests.items()), 'Invalid Play digest')
    check(json.loads(record)==dict(version=version, teamID=TEAM_ID, status='Accepted', files=digests),
          'Play notarization mismatch')
    sums = sorted(line.split() for line in read('SHA256SUMS').decode('ascii').splitlines())
    check(sums==sorted([[digest, name] for name, digest in digests.items()] +
                       [[sha256(record).hexdigest(), NOTARIZATION]]), 'Play checksum mismatch')
    return version

def play_links(version):
    if not version:
        return ''
    base = f'https://github.com/{REPO}/releases/download/play-v{version}'
    file = f'{base}/Bunla-Play-{version}-macOS-arm64'
    return f'''<div class="file-links play-downloads">
      <img loading="lazy" width="38" height="38" src="play/icon.png" alt="">
      <div><strong>Bunla Play {version}</strong>
        <p class="spec"><span data-en="Apple silicon · macOS 14 or later">Apple 芯片 · macOS 14 或更高版本</span></p></div>
      <a href="{file}.pkg"><span data-en="Mac installer">Mac 安装包</span> · PKG</a>
      <a href="{file}.zip">Mac · ZIP</a>
      <a href="{base}/SHA256SUMS">SHA-256</a>
    </div>'''

def build(channels,blobs,audio=None,play=None):
    # A verified channel takes precedence over the legacy dev or fixture link.
    audio = audio_release([],channels) or audio or AUDIO_TEMPLATE
    release=channels.get('stable') or channels['preview']
    out=ROOT/'out'
    out.mkdir(exist_ok=True)
    for stale in out.rglob("*"):
        if stale.is_file():
            stale.unlink()
    shutil.copytree(ROOT/'public',out,dirs_exist_ok=True)
    build_studio(out)
    build_play(out)
    for path in (ROOT.parent/'docs/pdf').glob('Bunla-Studio-Guide-*.pdf'):
        shutil.copyfile(path,out/path.name)
    for sheet in ('Family-Music.pdf', 'Family-Music-zh-CN.pdf'):
        shutil.copyfile(ROOT.parent/'docs/pdf'/sheet, out/'assets'/sheet)
    for path in (ROOT.parent/'Examples').glob('Canon-*.json'):
        shutil.copyfile(path,out/'examples'/path.name)
    for path in (ROOT.parent/'docs/audio').glob('*.mp3'):
        shutil.copyfile(path,out/'audio'/path.name)
    shutil.copyfile(ROOT.parent/'scripts/BunlaAudio.svg',out/'assets/BunlaAudio.svg')
    page=out/'audio.html'
    page.write_text(render_audio(page.read_text(),audio))
    home=out/'index.html'
    home.write_text(render(home.read_text(),release,audio))
    for entry in (home, out/'play.html'):
        template = entry.read_text()
        check(template.count('<!-- Play Mac downloads -->') == 1, 'Missing Play downloads in '+entry.name)
        entry.write_text(template.replace('<!-- Play Mac downloads -->',play_links(play)))
    validate_audio_pages(home.read_text(),page.read_text(),audio)
    (out/'SHA256SUMS.txt').write_text(''.join(f['sha256']+'  '+f['name']+'\n' for f in release['files'].values()))
    files={}
    for file in sorted(out.rglob('*')):
        if file.is_dir() or file.name=='_headers':
            continue
        rel=file.relative_to(out).as_posix()
        check(not file.is_symlink() and not any(x.startswith('.') for x in file.relative_to(out).parts),rel)
        data=file.read_bytes()
        check(0<len(data)<=MAX_SITE_FILE_BYTES,rel)
        key=sha256(data).hexdigest()
        blobs[key]=data
        files['/'+rel]=dict(sha256=key,bytes=len(data))
    for path in AUDIO_FILES:
        check(path in files, 'Missing Audio file '+path)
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
    mac_archive(release)
    expected_channel = 'preview' if release_match(tag)[4] else 'stable'
    key = ('audio-' if tag.startswith('audio-') else '')+expected_channel
    check(channel == key and info.get('channel') == expected_channel and info.get('version') == tag,
          'Wrong update channel or tag')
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

def live_pages_match(plan):
    """Check product entry points and their assets while KV propagates."""
    files = plan['files']
    paths = [('/index.html','/?lang='+lang) for lang in ('en','zh')]
    for page in ('/audio.html','/play.html'):
        paths.extend((page,page+'?lang='+lang) for lang in ('en','zh'))
    paths.extend((path,path) for path in FAMILY_FILES)
    paths.extend((path,path) for path in AUDIO_FILES if path!='/audio.html')
    try:
        for key,url in paths:
            if key not in files or sha256(request(SITE+url)).hexdigest()!=files[key]['sha256']:
                print('Waiting for website file',url)
                return False
    except urllib.error.HTTPError as err:
        if err.code not in (404,429,500,502,503,504):
            raise
        return False
    return True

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
            if current.get('commit')==plan['commit'] and current.get('files')==plan['files'] and live_pages_match(plan):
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
    audio=play=None
    if '--fixture' in sys.argv:
        seed=json.loads(Path('distribution/release.json').read_text())
        channels={'preview':seed}
    else:
        pages=json.loads(gh('api','--paginate','--slurp','repos/'+REPO+'/releases?per_page=100'))
        releases=[r for group in pages for r in group]
        channels={c:output_assets(r,blobs) for c,r in select(releases).items()}
        audio=audio_release(releases,channels)
        play=play_mac(releases)
    plan=build(channels,blobs,audio,play)
    print('Website',len(plan['files']),'files',[(c,r['version']) for c,r in channels.items()])
    if '--publish' in sys.argv:
        check('--fixture' not in sys.argv and os.getenv('GITHUB_REF')=='refs/heads/main','Only main can publish')
        publish(plan,blobs)
