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

from suite import CATALOGUE, GUIDES, product_pages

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
FAMILY_FILES = ('/night.css','/night.js','/product.css','/product.js','/assets/night/room.webp',
                '/assets/night/cover.webp', '/assets/night/night.mp3', '/music.js',
                *('/assets/night/'+name.lower()+'.webp' for name in GUIDES if name not in ('Studio', 'Tempo')),
                *('/studio/'+name.lower()+ext for name in GUIDES if name not in ('Studio', 'Tempo') for ext in ('.html','.css','.js')),
                '/tempo/index.html','/tempo/icon.png','/assets/tempo-practice.png',
                '/studio/suite.css','/studio/suite-child.js','/studio/set-feedback.js','/studio/sketch-pcm.js',
                '/site.css','/site.js','/downloads.js','/score-view.js','/assets/audio.png','/assets/rabbit.png','/play/icon.png',
                '/family.css','/bunla-play.js','/assets/family-studio.webp','/assets/family-audio.webp',
                '/assets/family-play.webp','/assets/play-library.webp','/assets/play-score.webp',
                '/assets/play-board.webp','/assets/audio-board.webp')
PLAY_FILES = ('index.html','icon.png','play.css','language.js','instrument.js','devices.js',
              'surfaces.js','take.js','performance.js','practice.js','board-audio.js','effects.js','voices.js','library.js')
PLAY_STUDIO = ('board.js', 'board-editor.js', 'live-score.css', 'pdf-engine.js',
               'live-score-import.js', 'live-score-pdf.js', 'live-score-follow.js', 'live-score-repertoire.js', 'live-score.js')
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

def output_assets(release, blobs, local=None, installers=None):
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
        if installers is not None and not local:
            digest = verified_installer(release, sums)
            if digest:
                installers[tag] = digest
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
    check(entries == ['/products/audio.html?lang=zh'] and '/products/audio.html?lang=zh#mixer' in h.hrefs('family-primary'),
          'Missing home Audio navigation or mixer link')
    for doc, cls in ((h,'audio-release'),(p,'audio-release')):
        check(doc.hrefs(cls) == [f'{base}/tag/{audio}'], 'Wrong Audio release on '+cls)
    if not match[4]:
        for doc in (h,p):
            check(doc.hrefs('audio-zip') == [f'{base}/download/{audio}/{audio_package(audio)}'],
                  'Wrong stable Audio download')
            for _, attrs in doc.links:
                version = re.search(r'/releases/(?:tag|download)/(audio-v[^/?#]+)',attrs['href'])
                check(not version or version[1]==audio, 'Stale Audio link '+attrs['href'])
            check('mac beta' not in ' '.join(doc.text).lower(), 'Stale Audio beta label')

# The first standalone installers shipped after their ZIP checksums. Pin those
# two published artifacts. Future installers must appear in the release sums.
LEGACY_INSTALLERS = {
    'v3.4.0': '8ad4a69e203ce8395c22918cf59e7bf3d74fe9deecd847473a7752416a605a20',
    'audio-v3.4.0': '4b13d86d7877c53c28c9a4d9780472d7ebe4db17b24f766aa684f306b93ff5de',
}
RELEASES = f'https://github.com/{REPO}/releases'

def installer_name(tag):
    return 'Bunla-'+('Audio-' if tag.startswith('audio-') else 'Studio-')+tag.split('v')[1]+'-macOS-arm64.pkg'

def verified_installer(release, sums):
    tag = release['tag_name']
    name = installer_name(tag)
    if release['prerelease'] or name not in uploaded(release):
        return None
    asset, = [a for a in release['assets'] if a['name']==name]
    hashes = [s.split() for s in sums if s.endswith(name)]
    expected = LEGACY_INSTALLERS.get(tag)
    if expected is None and not hashes:
        return None
    if hashes:
        check(len(hashes)==1 and len(hashes[0])==2 and hashes[0][1] in (name, './'+name),
              'Malformed installer checksum '+name)
        expected = expected or hashes[0][0]
        check(expected==hashes[0][0], 'Installer checksum changed '+name)
    check(re.fullmatch('[0-9a-f]{64}',expected) and asset.get('digest')=='sha256:'+expected,
          'GitHub installer digest mismatch '+name)
    return expected

# These images wrap previously verified ZIPs. Pin their hashes separately:
# never replace a signed release's existing checksum file or updater feed.
FIRST_IMAGES = {
    'v3.4.1': 'a089fbcb1fa6ddec89a48c05e3d9b9da1479d8070aec2c477de06fdc208ba2a4',
    'audio-v3.4.1': '59d3f48cae5efc5138dd75dff4d377e636677561096f67e7c57178d390a124bd',
    'play-v1.1.1': '3442ad445ed41db90695f89cb7caf92aa1ad6454b517fe17756b49b120c3220a',
    'tempo-v1.0.0': 'aec84e31240478f7c58aaa996434fe47d2078dc59bd0be6945133c1fc8d413a0',
}
COMPANIONS = ('Sketch', 'Sessions', 'Set', 'Remote', 'Review', 'Reel')


def tag_prefix(product):
    return 'v' if product == 'Studio' else product.lower() + '-v'


def disk_images(releases, versions):
    """Only offer a published image tied to this product and exact version."""
    images = {}
    for product in ('Studio', 'Audio', 'Play', 'Tempo', *COMPANIONS):
        prefix = tag_prefix(product)
        candidates = []
        for release in releases:
            tag = release['tag_name']
            if release['draft'] or release['prerelease'] or not tag.startswith(prefix):
                continue
            version = tag[len(prefix):]
            if not re.fullmatch(r'[0-9]+\.[0-9]+\.[0-9]+', version):
                continue
            if product not in COMPANIONS and version != versions.get(product):
                continue
            candidates.append((tuple(map(int,version.split('.'))), tag, version, release))
        if not candidates:
            continue
        _, tag, version, release = max(candidates, key=lambda r:r[0])
        name = f'Bunla-{product}-{version}-macOS-arm64.dmg'
        assets = {a['name']: a for a in release['assets']}
        if name not in assets and product not in COMPANIONS and tag not in FIRST_IMAGES:
            continue
        check(name in uploaded(release) and len(assets)==len(release['assets']), 'Incomplete disk image '+tag)
        digest = assets[name].get('digest','').removeprefix('sha256:')
        check(re.fullmatch('[0-9a-f]{64}', digest) and assets[name]['digest']=='sha256:'+digest,
              'Invalid DMG digest '+name)
        if tag in FIRST_IMAGES:
            check(digest==FIRST_IMAGES[tag], 'Changed disk image '+name)
        else:
            record = 'DMG-notarization.json'
            check(record in uploaded(release), 'Missing DMG notarization '+name)
            raw = gh('release','download',tag,'-R',REPO,'-p',record,'-O','-')
            expected = dict(product=product, version=version, file=name, sha256=digest,
                            teamID=TEAM_ID, status='Accepted')
            check(assets[record].get('digest')=='sha256:'+sha256(raw).hexdigest()
                  and len(raw)==assets[record]['size'] and json.loads(raw)==expected,
                  'Incorrect DMG notarization '+name)
        images[product] = (tag, name, digest)
    return images


def extra_links(images, tempo):
    rows = []
    if tempo:
        tag = 'tempo-v'+tempo
        base = f'{RELEASES}/download/{tag}'
        stem = f'{base}/Bunla-Tempo-{tempo}-macOS-arm64'
        rows.append(download_row('Tempo',tag,'tempo/icon.png',stem+'.zip',stem+'.pkg',base+'/SHA256SUMS',images=images))
    for product in COMPANIONS:
        if product in images:
            rows.append(download_row(product, images[product][0],
                                     'assets/night/'+product.lower()+'.webp',images=images))
    return ''.join(rows)


def download_row(product, tag, icon, archive='', installer='', sums='', trust='', images=None):
    prefix = tag_prefix(product)
    check(tag.startswith(prefix), 'Mismatched product tag')
    version = tag[len(prefix):]
    key = product.lower()
    notes = f'{RELEASES}/tag/{tag}'
    links = f'<a class="notes-link {key}-release" href="{notes}"><span data-en="Release notes">版本说明</span></a>'
    if sums:
        links += f'<a href="{sums}" aria-label="Bunla {product} SHA-256">SHA-256</a>'
    buttons = ''
    if installer:
        buttons += f'<a class="install {key}-pkg" href="{installer}"><span data-en="Installer · PKG">安装包 · PKG</span></a>'
    if archive:
        buttons += f'<a class="archive {key}-zip" href="{archive}">ZIP</a>'
    if images and product in images:
        image_tag, name, _ = images[product]
        check(tag == image_tag, 'Mismatched product version')
        links += f'<a href="/{product}-DMG-SHA256SUMS.txt">DMG SHA-256</a>'
        primary = (f'<a class="install {key}-dmg" href="{RELEASES}/download/{tag}/{name}" '
                   f'aria-label="Bunla {product} {version} DMG">DMG ↓</a>')
        buttons = primary + ('<div class="formats">'+buttons+'</div>' if buttons else '')
    return f'''<section class="download-row" data-product-id="{key}" aria-label="Bunla {product}">
      <img width="46" height="46" src="/{icon}" alt="">
      <div><strong>Bunla {product}<span>{version}</span></strong>{links}{trust}</div>
      {buttons}
    </section>'''

def play_links(version, images=None):
    if not version:
        return ''
    tag = 'play-v'+version
    base = f'{RELEASES}/download/{tag}'
    stem = f'{base}/Bunla-Play-{version}-macOS-arm64'
    return download_row('Play',tag,'play/icon.png',stem+'.zip',stem+'.pkg',base+'/SHA256SUMS',images=images)

def render_audio(html, audio, installers=(), images=None):
    match = release_match(audio)
    check(audio.startswith('audio-v') and match, 'Invalid Audio tag')
    base = f'{RELEASES}/download/{audio}/'
    archive = installer = sums = ''
    if not match[4]:
        archive = base+audio_package(audio)
        sums = base+'SHA256SUMS'
        if audio in installers:
            installer = base+installer_name(audio)
            sums = '/Audio-SHA256SUMS.txt'
        html = html.replace('data-stable hidden','data-stable')
        if tuple(map(int,match.groups()[:3])) >= (3,3,0):
            html = html.replace('data-overview hidden','data-overview')
        if tuple(map(int,match.groups()[:3])) >= (3,4,0):
            html = html.replace('data-boards hidden','data-boards')
            html = html.replace('assets/audio-console.png','assets/family-audio.webp')
        html = html.replace('Mac Beta','Mac').replace('Console preview','Console').replace('新版调音台预览','调音台')
    elif audio == AUDIO_TEMPLATE:
        installer = base+'Bunla-Audio-3.2.4-beta.1-macOS-arm64-r2.pkg'
    elif not match[4].startswith('beta.'):
        html = html.replace('Mac Beta','Mac Preview')
    if audio != AUDIO_TEMPLATE:
        html = html.replace(' · not in 3.2.4-beta.1','').replace(' · 3.2.4-beta.1 尚未包含','')
    row = download_row('Audio',audio,'assets/audio.png',archive,installer,sums,images=images)
    check(html.count('<!-- Family downloads -->')==1, 'Missing family downloads')
    return html.replace('<!-- Family downloads -->','<!-- Studio row -->\n    '+row+'\n    <!-- Play row -->')

def render(html, release, audio=None, play=None, installers=(), images=None, tempo=None):
    tag = release['version']
    path, _ = mac_archive(release)
    kit = f'/{tag}/Bunla-Studio-{tag[1:]}-docs-and-skill.zip'
    check(kit in release['files'], 'Missing Studio project kit')
    pkg = f'{RELEASES}/download/{tag}/{installer_name(tag)}' if tag in installers else ''
    trust = ('<p class="trust" data-en="Notarized by Apple">已通过 Apple 公证</p>' if release.get('signed') else
             '<p class="trust" data-en="This build is unsigned and unnotarized. macOS may block it.">未签名、未公证，macOS 可能阻止打开。</p>')
    studio = download_row('Studio',tag,'assets/rabbit.png','/download'+path,pkg,'/SHA256SUMS.txt',trust,images)
    title = '下载 Mac 预览版' if '-' in tag else '下载 Mac 版'
    header = f'''<section class="downloads" id="download" aria-labelledby="download-title">
    <button type="button" hidden autofocus>×</button>
    <h2 id="download-title" data-en="Download for Mac">{title}</h2>
    <p data-en="Apple silicon only (arm64) · macOS 14 or later">仅支持 Apple 芯片（arm64）· macOS 14 或更高版本</p>
    '''
    footer = f'''
    <p data-en="PKG includes an installer. Unzip ZIP files and drag the app to Applications. App Mixer requires macOS 14.2 or later.">PKG 可引导安装。使用 ZIP 时，解压后把应用拖入「应用程序」。应用混音需要 macOS 14.2 或更高版本。</p>
    <a href="/download{kit}" data-en="Studio · Offline scores and guides ↗">Studio 离线工程与手册 ↗</a>
  </section>'''
    if images:
        header += '<p data-en="Open the DMG and drag the app to Applications.">打开 DMG，将应用拖入「应用程序」。</p>'
    html = render_audio(html, audio or AUDIO_TEMPLATE, installers, images)
    return html.replace('<!-- Studio row -->',header+studio).replace('<!-- Play row -->',play_links(play,images)+extra_links(images or {},tempo)+footer)

def write_checksums(out, filename, release, installers):
    sums = ''.join(f['sha256']+'  '+f['name']+'\n' for f in release['files'].values())
    tag = release['version']
    if tag in installers:
        sums += installers[tag]+'  '+installer_name(tag)+'\n'
    (out/filename).write_text(sums)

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
    # Set and Sketch already ship with Studio. Add the four hosted products beside them.
    subprocess.run([sys.executable, '-B', str(ROOT.parent/'Products/build.py'), '--web', str(out/'studio')], check=True)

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
    return companion_mac(releases, 'Play')

def companion_mac(releases, product):
    """Verify standalone Mac packages without modifying automatic update feeds."""
    check(product in ('Play','Tempo'), 'Unknown companion')
    prefix = product.lower() + '-v'
    stable = []
    for release in releases:
        tag = release['tag_name']
        if not tag.startswith(prefix) or release['draft'] or release['prerelease']:
            continue
        match = release_match(tag[len(prefix)-1:])
        if match and not match[4]:
            stable.append((release_rank(match), release))
    if not stable:
        return ''
    release = max(stable, key=lambda entry: entry[0])[1]
    tag = release['tag_name']
    version = tag[len(prefix):]
    stem = 'Bunla-'+product+'-'+version+'-macOS-arm64'
    packages = [stem+'.zip', stem+'.pkg']
    assets = {a['name']: a for a in release['assets']}
    check(len(assets)==len(release['assets']) and
          {*packages, NOTARIZATION, 'SHA256SUMS'} <= uploaded(release), f'Incomplete {product} release')
    def read(name):
        data = gh('release','download',tag,'-R',REPO,'-p',name,'-O','-')
        check(len(data)==assets[name]['size'] and
              'sha256:'+sha256(data).hexdigest()==assets[name]['digest'], f'Bad {product} metadata')
        return data
    record = read(NOTARIZATION)
    digests = {name: assets[name]['digest'].removeprefix('sha256:') for name in packages}
    check(all(re.fullmatch('[0-9a-f]{64}', digest) and assets[name]['digest']=='sha256:'+digest
              for name, digest in digests.items()), f'Invalid {product} digest')
    check(json.loads(record)==dict(version=version, teamID=TEAM_ID, status='Accepted', files=digests),
          f'{product} notarization mismatch')
    sums = sorted(line.split() for line in read('SHA256SUMS').decode('ascii').splitlines())
    check(sums==sorted([[digest, name] for name, digest in digests.items()] +
                       [[sha256(record).hexdigest(), NOTARIZATION]]), f'{product} checksum mismatch')
    return version

def build_tempo(out):
    source = ROOT.parent / 'Tempo/Web'
    target = out / 'tempo'
    target.mkdir(exist_ok=True)
    for item in source.iterdir():
        check(item.is_file() and not item.is_symlink() and
              item.suffix in {'.html','.js','.css','.woff2','.txt','.png'}, 'Unexpected Tempo file')
        shutil.copyfile(item, target / item.name)
    check((target/'index.html').is_file(), 'Tempo entry missing')
    shutil.copyfile(ROOT.parent/'Tempo/Evidence/08-mac.png', out/'assets/tempo-practice.png')

def build(channels,blobs,audio=None,play=None,installers=(),tempo=None,images=None):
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
    build_tempo(out)
    for product, (_, name, digest) in (images or {}).items():
        (out/f'{product}-DMG-SHA256SUMS.txt').write_text(f'{digest}  {name}\n')
    for path in (ROOT.parent/'docs/pdf').glob('Bunla-Studio-Guide-*.pdf'):
        shutil.copyfile(path,out/path.name)
    for sheet in ('Family-Music.pdf', 'Family-Music-zh-CN.pdf'):
        shutil.copyfile(ROOT.parent/'docs/pdf'/sheet, out/'assets'/sheet)
    for path in (ROOT.parent/'Examples').glob('Canon-*.json'):
        shutil.copyfile(path,out/'examples'/path.name)
    for path in (ROOT.parent/'docs/audio').glob('*.mp3'):
        shutil.copyfile(path,out/'audio'/path.name)
    shutil.copyfile(ROOT.parent/'scripts/BunlaAudio.svg',out/'assets/BunlaAudio.svg')
    home, page = out/'index.html', out/'audio.html'
    product_pages(out)
    for entry in (home, page, out/'play.html', *(out/item['path'] for item in GUIDES.values())):
        entry.write_text(render(entry.read_text(),release,audio,play,installers,images,tempo))
    # Old bookmarks and the existing publisher still use the two legacy paths.
    for product in ("Play", "Audio"):
        shutil.copyfile(out/(product.lower()+".html"), out/CATALOGUE[product]["path"])
    validate_audio_pages(home.read_text(),page.read_text(),audio)
    write_checksums(out,'SHA256SUMS.txt',release,installers)
    if audio in installers:
        write_checksums(out,'Audio-SHA256SUMS.txt',channels['audio-stable'],installers)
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
    for page in ('/audio.html','/play.html', *('/'+item['path'] for item in CATALOGUE.values())):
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
    installers = {}
    audio=play=tempo=None
    images={}
    if '--fixture' in sys.argv:
        seed=json.loads(Path('distribution/release.json').read_text())
        channels={'preview':seed}
    else:
        pages=json.loads(gh('api','--paginate','--slurp','repos/'+REPO+'/releases?per_page=100'))
        releases=[r for group in pages for r in group]
        channels={c:output_assets(r,blobs,installers=installers) for c,r in select(releases).items()}
        audio=audio_release(releases,channels)
        play=play_mac(releases)
        tempo=companion_mac(releases, "Tempo")
        images = disk_images(releases, {
            "Studio": channels.get("stable",{}).get("version","").removeprefix("v"),
            "Audio": (audio or "").removeprefix("audio-v"), "Play": play, "Tempo": tempo})
    plan=build(channels,blobs,audio,play,installers,tempo,images)
    print('Website',len(plan['files']),'files',[(c,r['version']) for c,r in channels.items()])
    if '--publish' in sys.argv:
        check('--fixture' not in sys.argv and os.getenv('GITHUB_REF')=='refs/heads/main','Only main can publish')
        publish(plan,blobs)
