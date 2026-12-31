import io
import json
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.parse import urlsplit
from hashlib import sha256
import sync

class SiteSync(unittest.TestCase):
    def test_play_mac_requires_signed_pair_and_stays_out_of_updater(self):
        self.check_companion('Play', sync.play_mac)

    def test_tempo_mac_requires_signed_pair_and_stays_out_of_updater(self):
        self.check_companion('Tempo', lambda releases:sync.companion_mac(releases,'Tempo'))

    def check_companion(self, product, lookup):
        version = '1.0.0'
        tag = product.lower()+'-v'+version
        files = {f'Bunla-{product}-1.0.0-macOS-arm64.'+ext:ext.encode() for ext in ('zip','pkg')}
        def hashes():
            return {name:sha256(data).hexdigest() for name,data in files.items()}
        record = dict(version=version,teamID=sync.TEAM_ID,status='Accepted',files=hashes())
        files[sync.NOTARIZATION] = json.dumps(record).encode()
        files['SHA256SUMS'] = ''.join(digest+'  '+name+'\n' for name,digest in hashes().items()).encode()
        assets = [dict(name=k,size=len(files[k]),state='uploaded',digest='sha256:'+v)
                  for k,v in hashes().items()]
        release = dict(tag_name=tag,draft=False,prerelease=False,assets=assets)
        for skip in [dict(draft=True),dict(prerelease=True),dict(tag_name=tag+'-rc.1'),
                     dict(tag_name=tag+'/other'),dict(tag_name='audio-v1.0.0')]:
            self.assertEqual(sync.play_links(lookup([dict(release,**skip)])),'')
        with patch.object(sync,'gh',side_effect=lambda *args:files[args[args.index('-p')+1]]):
            self.assertEqual(lookup([release]),version)
            if product == 'Play':
                links = sync.play_links(version)
            else:
                links=sync.extra_links({},version)
            for extension in ('.pkg','.zip'):
                self.assertIn(f'/{tag}/Bunla-{product}-1.0.0-macOS-arm64'+extension, links)
            for problem in [assets[1:],assets+[assets[0]],
                            [dict(assets[0],digest='sha256:'+'a'*64),*assets[1:]]]:
                with self.assertRaises(ValueError):
                    lookup([dict(release,assets=problem)])
            files['SHA256SUMS'] += b'bad\n'
            with self.assertRaises(ValueError):
                lookup([release])
        self.assertFalse(sync.release_match(tag))

    def test_download_rows_keep_entire_version(self):
        for product, tag, version in [
            ('Studio', 'v3.2.0-preview.1', '3.2.0-preview.1'),
            ('Audio', 'audio-v3.2.3-dev.1', '3.2.3-dev.1'),
            ('Review', 'review-v1.0.0', '1.0.0'),
        ]:
            with self.subTest(tag=tag):
                row = sync.download_row(product, tag, 'icon.png', 'archive.zip')
                self.assertIn(f'<span>{version}</span>', row)
                self.assertIn(f'/tag/{tag}"', row)
        with self.assertRaises(ValueError):
            sync.download_row('Studio', 'audio-v3.4.1', 'icon.png')

    def test_dmg_requires_verified_public_release(self):
        name = 'Bunla-Studio-3.4.1-macOS-arm64.dmg'
        tag = 'v3.4.1'
        release = dict(tag_name=tag, draft=False, prerelease=False, assets=[
            dict(name=name, size=42, state='uploaded', digest='sha256:'+sync.FIRST_IMAGES[tag])])
        versions = {'Studio':'3.4.1'}
        self.assertFalse(sync.disk_images([dict(release,draft=True)], versions))
        self.assertFalse(sync.disk_images([release], {'Studio':'3.4.2'}))
        images = sync.disk_images([release], versions)
        html = sync.download_row('Studio',tag,'icon','test.zip','test.pkg',images=images)
        self.assertLess(html.index(name),html.index('test.pkg'))
        self.assertLess(html.index(name),html.index('test.zip'))
        release['assets'][0]['digest']='sha256:'+'a'*64
        with self.assertRaises(ValueError):
            sync.disk_images([release],versions)

    def test_six_standalone_disk_images(self):
        for product in sync.COMPANIONS:
            tag = product.lower()+'-v1.0.0'
            name = f'Bunla-{product}-1.0.0-macOS-arm64.dmg'
            raw = b'disk'
            record = dict(product=product,version='1.0.0',file=name,sha256=sha256(raw).hexdigest(),
                          teamID=sync.TEAM_ID,status='Accepted')
            metadata = json.dumps(record).encode()
            assets = [dict(name=n, size=len(b), state='uploaded', digest='sha256:'+sha256(b).hexdigest())
                      for n,b in [(name,raw),('DMG-notarization.json',metadata)]]
            release = dict(tag_name=tag, draft=False, prerelease=False, assets=assets)
            with patch.object(sync,'gh',return_value=metadata):
                rows = sync.extra_links(sync.disk_images([release],{}),None)
                self.assertIn(f'/{tag}/{name}',rows)
                self.assertIn('<span>1.0.0</span>',rows)
            with patch.object(sync,'gh',return_value=b'{}'), self.assertRaises(ValueError):
                sync.disk_images([release],{})

    def test_channels(self):
        def release(tag,draft=False):
            return dict(tag_name=tag,draft=draft,prerelease='-' in tag)
        rows=[release('v4.0.0',True),release('v3.2.1-preview.10'),release('v3.2.1-preview.2'),
              release('v3.2.0'),release('v3.0.0'),release('v1.2.3/other')]
        actual=sync.select(rows)
        self.assertEqual(actual['stable']['tag_name'],'v3.2.0')
        self.assertEqual(actual['preview']['tag_name'],'v3.2.1-preview.10')
        self.assertEqual(sync.select(rows+[release('v4.0.0-beta.01')]),actual)
        with self.assertRaises(ValueError):sync.select([dict(rows[1],prerelease=False)])

    def test_optional_installer_matches_published_digest(self):
        for tag in ['audio-v4.0.0','v4.0.0',*sync.LEGACY_INSTALLERS]:
            name = sync.installer_name(tag)
            digest = sync.LEGACY_INSTALLERS.get(tag,'a'*64)
            entry = dict(name=name,state='uploaded',size=1024,digest='sha256:'+digest)
            release = dict(tag_name=tag,prerelease=False,assets=[entry])
            self.assertEqual(sync.verified_installer(release,[]),sync.LEGACY_INSTALLERS.get(tag))
            sums = [digest+'  ./'+name]
            self.assertEqual(sync.verified_installer(release,sums),digest)
            for change in (dict(prerelease=True),dict(assets=[])):
                self.assertIsNone(sync.verified_installer(dict(release,**change),sums))
            entry['digest'] = 'sha256:'+'f'*64
            with self.assertRaises(ValueError):
                sync.verified_installer(release,sums)

    def test_audio_page_uses_only_the_known_installer(self):
        page=(sync.ROOT/'public/audio.html').read_text()
        beta=sync.render_audio(page,'audio-v3.2.4-beta.1')
        self.assertIn('macOS-arm64-r2.pkg',beta)
        self.assertIn('Mac Beta',beta)
        self.assertIn('data-stable hidden',beta)
        self.assertIn('not in 3.2.4-beta.1',beta)
        self.assertIn('3.2.4-beta.1 尚未包含',beta)
        updated=sync.render_audio(page,'audio-v3.2.5-beta.2')
        self.assertNotIn('.pkg"',updated)
        self.assertNotIn('3.2.4-beta.1',updated)
        self.assertNotIn('not in 3.2.5',updated)
        self.assertNotIn('尚未包含',updated)
        self.assertIn('/releases/tag/audio-v3.2.5-beta.2"',updated)
        with self.assertRaises(ValueError):sync.render_audio(page,'audio-v3.2.5/other')

    def test_audio_stable_download_wins_over_preview(self):
        tag='audio-v3.2.5'
        preview={'audio-preview':{'version':'audio-v3.3.0-beta.1'}}
        channels={**preview,'audio-stable':{'version':tag}}
        self.assertEqual(sync.audio_release([],channels),tag)
        self.assertEqual(sync.audio_release([],preview),'audio-v3.3.0-beta.1')
        page=sync.render_audio((sync.ROOT/'public/audio.html').read_text(),tag)
        self.assertIn('/releases/download/'+tag+'/Bunla-Audio-3.2.5-macOS-arm64.zip"',page)
        self.assertIn('/releases/tag/'+tag+'"',page)
        self.assertIn('Console · simulated audio',page)
        self.assertIn('调音台 · 模拟音源',page)
        self.assertNotIn('data-stable hidden',page)
        self.assertNotRegex(page,r'Mac Beta|Console preview|调音台预览|尚未包含|3\.2\.4|\.pkg"')

    def test_overview_requires_a_supported_stable_audio_release(self):
        template = (sync.ROOT/'public/audio.html').read_text()
        for version in ['3.2.4-beta.1','3.2.6','3.3.0-beta.1','3.4.0-rc.1','3.3.0','3.10.0','4.0.0']:
            with self.subTest(version=version):
                html = sync.render_audio(template,'audio-v'+version)
                self.assertIn('data-overview',html)
                self.assertIn('assets/audio-overview.png',html)
                self.assertEqual('data-overview hidden' in html,version.startswith('3.2.') or '-' in version)

    def test_validate_audio_pages(self):
        tag = 'audio-v3.3.0'
        stale = 'audio-v3.2.4-beta.1'
        home = sync.render_audio((sync.ROOT/'public/index.html').read_text(),tag)
        page = sync.render_audio((sync.ROOT/'public/audio.html').read_text(),tag)
        sync.validate_audio_pages(home,page,tag)

        regressions = [
            ('stale home link',home.replace(tag,stale),page),
            ('stale audio tag link',home,page.replace('/tag/'+tag,'/tag/'+stale)),
            ('incorrect package name',home,page.replace(sync.audio_package(tag),'wrong-audio-package.zip')),
            ('missing data-audio-page',home.replace('data-audio-page','',1),page),
            ('stale beta badge',home,page.replace('<span>Mac</span>','<span>Mac Beta</span>')),
        ]
        for label,bad_home,bad_page in regressions:
            with self.subTest(label), self.assertRaises(ValueError):
                sync.validate_audio_pages(bad_home,bad_page,tag)

    def test_build_stages_verified_audio_pair(self):
        blobs = {}
        def verified(tag):
            version = tag.removeprefix('audio-').removeprefix('v')
            packages = sync.package_names(tag,True)
            files = {name:name.encode() for name in packages}
            proof = dict(version=version,file=packages[-1],sha256=sha256(files[packages[-1]]).hexdigest(),
                         teamID=sync.TEAM_ID,status='Accepted')
            files[sync.NOTARIZATION] = json.dumps(proof).encode()
            files['SHA256SUMS'] = ''.join(sha256(body).hexdigest()+'  '+name+'\n'
                                          for name,body in files.items()).encode()
            assets = [dict(name=name,size=len(body),digest='sha256:'+sha256(body).hexdigest())
                      for name,body in files.items()]
            with patch('sync.gh',side_effect=lambda *args:files[args[-3]]):
                return sync.output_assets(dict(tag_name=tag,assets=assets),blobs)

        tag = 'audio-v3.3.0'
        channels = {'stable':verified('v3.3.0'), 'audio-preview':verified('audio-v3.4.0-beta.1'),
                    'audio-stable':verified(tag)}
        # Isolate the real renderer and manifest walk from the working tree and the web build.
        with TemporaryDirectory() as base:
            root = Path(base)/'website'
            public = root/'public'
            (public/'assets').mkdir(parents=True)
            assets = ('bunla-audio.css','bunla-audio.js','navigation.js','music.js','room.js',
                      'assets/audio-console.png','assets/audio-overview.png')
            for name in ('index.html','audio.html','play.html',*assets):
                (public/name).write_bytes((sync.ROOT/'public'/name).read_bytes())
            for name in ('docs/pdf/Family-Music.pdf','docs/pdf/Family-Music-zh-CN.pdf','scripts/BunlaAudio.svg'):
                file = Path(base)/name
                file.parent.mkdir(parents=True,exist_ok=True)
                file.write_bytes(name.encode())
            with patch.object(sync,'ROOT',root), patch.object(sync,'build_studio'), patch.object(sync,'build_play'), patch.object(sync,'build_tempo'):
                for args in [(),('audio-v3.2.3-dev.1',)]:
                    with self.subTest(fallback=args):
                        plan = sync.build(channels,blobs,*args,play="1.1.0")
                        files = plan['files']
                        for name in ('index.html','audio.html','play.html','assets/BunlaAudio.svg',*assets):
                            body = (root/'out'/name).read_bytes()
                            key = files['/'+name]['sha256']
                            self.assertEqual(sha256(body).hexdigest(),key)
                            self.assertEqual(blobs[key],body)
                        home = blobs[files['/index.html']['sha256']].decode()
                        page = blobs[files['/audio.html']['sha256']].decode()
                        play = blobs[files['/play.html']['sha256']].decode()
                        for html in (home,page,play):
                            self.assertIn(sync.play_links('1.1.0'),html)
                        for html in (home,page):
                            self.assertIn('/releases/tag/'+tag+'"',html)
                            self.assertNotRegex(html,r'audio-v3\.(2|4)\.')
                        self.assertIn('/download/v3.3.0/Bunla-Studio-3.3.0-macOS-arm64-signed.zip',home)
                        self.assertIn('/releases/download/'+tag+'/Bunla-Audio-3.3.0-macOS-arm64.zip',page)
                        self.assertIn('data-overview',page)
                        self.assertNotIn('data-overview hidden',page)

    def test_play_stages_only_verified_assets(self):
        with TemporaryDirectory() as base:
            out = Path(base)
            engine = out/'studio/engine'
            engine.mkdir(parents=True)
            for script in sync.PLAY_STUDIO:
                (engine.parent / script).write_bytes((sync.ROOT/'studio'/script).read_bytes())
            for name in sync.PLAY_SHARED:
                (engine/name).write_bytes((sync.ROOT/'studio/engine'/name).read_bytes())
            sync.build_play(out)
            files = {p.name for p in (out/'play').iterdir()}
            self.assertEqual(files, {*sync.PLAY_FILES, 'sw.js'})
            for name in files:
                self.assertEqual((out/'play'/name).read_bytes(), (sync.ROOT/'play'/name).read_bytes())
            take = out/'play/take.js'
            take.unlink()
            with self.assertRaisesRegex(ValueError, r'Invalid Play asset take\.js'):
                sync.verify_play(out/'play')
            sync.build_play(out)
            worker = out/'play/sw.js'
            original = worker.read_text()
            worker.write_text(original.replace("'icon.png':", "'../icon.png':"))
            with self.assertRaisesRegex(ValueError, 'Unexpected Play worker entry'):
                sync.verify_play(out/'play')
            worker.write_text(original+'\n// changed worker\n')
            with self.assertRaisesRegex(ValueError, 'Stale Play worker version'):
                sync.verify_play(out/'play')
            pdf = engine.parent/'pdf-engine.js'
            pdf.write_bytes(b'stale PDF reader')
            with self.assertRaisesRegex(ValueError, 'Stale Play asset .*pdf-engine'):
                sync.build_play(out)
            pdf.write_bytes((sync.ROOT/'studio'/pdf.name).read_bytes())
            (engine/'bank.bin').write_bytes(b'wrong bank')
            with self.assertRaisesRegex(ValueError, 'Stale Play asset'):
                sync.build_play(out)

    def test_board_features_follow_stable_release(self):
        page = (sync.ROOT/'public/audio.html').read_text()
        for tag in ('audio-v3.3.0','audio-v3.4.0-beta.1','audio-v3.4.0','audio-v4.0.0'):
            html = sync.render_audio(page,tag)
            self.assertEqual('data-boards hidden' in html,tag in ('audio-v3.3.0','audio-v3.4.0-beta.1'))

    def test_live_pages_require_current_audio(self):
        bodies = {path:path.encode() for path in ('/index.html','/audio.html','/play.html',*('/'+item['path'] for item in sync.CATALOGUE.values()),*sync.FAMILY_FILES,'/bunla-audio.css',
                  '/bunla-audio.js','/assets/BunlaAudio.svg','/room.js','/navigation.js','/music.js',
                  '/assets/audio-console.png','/assets/audio-overview.png')}
        plan = {'files':{path:dict(sha256=sha256(data).hexdigest()) for path,data in bodies.items()}}
        def fetch(url):
            path = urlsplit(url).path
            if path == failed_path:
                if status == 404:
                    error = HTTPError(url,404,'Not found',{},io.BytesIO())
                    self.addCleanup(error.close)
                    raise error
                if status == 'stale':
                    return b'old Audio beta'
            return bodies['/index.html' if path == '/' else path]
        for failed_path,status,expected in [(None,200,True),('/audio.html','stale',False),
                                            ('/play.html','stale',False),('/products/sketch.html','stale',False),('/assets/play-board.webp',404,False),
                                            ('/studio/review.html',404,False),('/studio/reel.js','stale',False),
                                            ('/studio/suite-child.js',404,False),('/studio/set.css','stale',False),
                                            ('/audio.html',404,False),('/assets/audio-overview.png',404,False)]:
            with self.subTest(path=failed_path,status=status), patch('sync.request',side_effect=fetch) as request, \
                 patch('builtins.print'):
                self.assertIs(sync.live_pages_match(plan),expected)
                if expected:
                    for lang in ('en','zh'):
                        request.assert_any_call(sync.SITE+'/?lang='+lang)
                        request.assert_any_call(sync.SITE+'/audio.html?lang='+lang)
                        request.assert_any_call(sync.SITE+'/play.html?lang='+lang)
                        for product in sync.CATALOGUE:
                            request.assert_any_call(sync.SITE+'/products/'+product.lower()+'.html?lang='+lang)
        del plan['files']['/audio.html']
        failed_path = None
        with patch('sync.request',side_effect=fetch), patch('builtins.print'):
            self.assertIs(sync.live_pages_match(plan),False)

    def test_audio_preview_excludes_drafts_and_incomplete_uploads(self):
        def preview(version):
            return dict(tag_name='audio-v'+version,draft=False,prerelease=True,
                        assets=[dict(name=name,state='uploaded',size=123) for name in
                                ('Bunla-Audio-'+version+'-macOS-arm64.zip','SHA256SUMS')])
        rows=[dict(preview('3.2.5-dev.1'),draft=True),
              dict(preview('3.2.4-dev.1'),prerelease=False),preview('3.2.3-dev.11')]
        rows[-1]['assets'][0]['state']='starter'
        self.assertIsNone(sync.audio_release(rows))
        self.assertEqual(sync.audio_release(rows+[preview('3.2.3-dev.10'),preview('3.2.3-dev.9')]),
                         'audio-v3.2.3-dev.10')

    def test_optional_audio_channels_rank_separately(self):
        studio = dict(tag_name='v3.2.3',draft=False,prerelease=False)
        def audio(version):
            names = ['Bunla-Audio-'+version+'-macOS-arm64.zip','SHA256SUMS',sync.NOTARIZATION]
            return dict(tag_name='audio-v'+version,draft=False,prerelease='-' in version,
                        assets=[dict(name=name,state='uploaded',size=123) for name in names])
        legacy = audio('3.3.0-dev.1')
        legacy['assets'].pop()
        pending = audio('3.3.1')
        pending['assets'][0]['state']='starter'
        rows = [studio,legacy,pending,dict(audio('3.3.2'),draft=True),audio('3.4.0-dev.01'),
                audio('3.3.3-other.1'),dict(audio('3.3.3-dev.1'),prerelease=False)]
        self.assertEqual(sync.select(rows),{'stable':studio})
        self.assertEqual(sync.audio_release(rows),'audio-v3.3.0-dev.1')
        self.assertEqual(sync.audio_release(rows,{'audio-preview':{'version':'audio-v3.3.1-beta.1'}}),
                         'audio-v3.3.1-beta.1')
        for label in ['beta','dev','preview','rc']:
            rows += [audio('3.2.3-'+label+'.10'),audio('3.2.3-'+label+'.9')]
            self.assertEqual(sync.select(rows+[audio('3.2.3')]),{
                'stable':studio,'audio-stable':audio('3.2.3'),'audio-preview':rows[-2]})

    def test_only_verified_audio_zip_in_feed(self):
        version = '3.2.3-dev.1'
        tag = 'audio-v'+version
        name = 'Bunla-Audio-'+version+'-macOS-arm64.zip'
        path = '/'+tag+'/'+name
        body = b'stapled Audio archive'
        digest = sha256(body).hexdigest()
        proof = dict(version=version,file=name,sha256=digest,teamID=sync.TEAM_ID,status='Accepted')
        def verify(record=proof,skip=None,extra=None,mismatch=False):
            files = {name:body,**(extra or {})}
            if record is not None:
                files[sync.NOTARIZATION] = json.dumps(record).encode()
            files['SHA256SUMS'] = ''.join(sha256(v).hexdigest()+'  ./'+k+'\n'
                                         for k,v in files.items() if k!=skip).encode()
            rows = [dict(name=k,size=len(v),digest='sha256:'+sha256(v).hexdigest()) for k,v in files.items()]
            if mismatch:
                rows[0]['digest']='sha256:'+'0'*64
            blobs = {}
            with patch('sync.gh',side_effect=lambda *args:files[args[-3]]):
                try:
                    result=sync.output_assets(dict(tag_name=tag,assets=rows),blobs)
                except ValueError:
                    self.assertFalse(blobs)
                    raise
            self.assertEqual(blobs,{digest:body})
            return result
        release = verify()
        self.assertEqual(set(release['files']),{path})
        feed = dict(channel='preview',version=tag,signed=True,notarized=True,
                    releaseNotes='https://github.com/'+sync.REPO+'/releases/tag/'+tag,
                    downloads=[dict(name=name,sha256=digest,bytes=len(body),url=sync.CDN+path)])
        sync.check_update_feed(feed,'audio-preview',release)
        for key in ['preview','stable','audio-stable']:
            with self.assertRaises(ValueError):
                sync.check_update_feed(feed,key,release)
        for change in [dict(channel='audio-preview'),dict(signed=False),dict(notarized=False),
                       dict(version='v'+version),dict(downloads=feed['downloads']*2)]:
            with self.assertRaises(ValueError):
                sync.check_update_feed({**feed,**change},'audio-preview',release)
        for change in [dict(record=None),dict(skip=name),dict(skip=sync.NOTARIZATION),dict(mismatch=True),
                       dict(record=dict(proof,sha256='a'*64)),dict(record=dict(proof,teamID='OTHER')),
                       dict(record=dict(proof,file=name.replace('Audio','Studio'))),
                       dict(extra={name.replace('Audio','Studio'):body}),
                       dict(extra={name.replace('.zip','-unsigned.zip'):body})]:
            with self.subTest(change=change), self.assertRaises(ValueError):
                verify(**change)

    def test_downloads_and_integrity(self):
        for version in ['3.2.0','3.2.2','3.3.1-rc.1']:
            files={'Bunla-Studio-'+version+'-'+k+'.zip':k.encode() for k in ('docs-and-skill','macOS-arm64-unsigned')}
            files['SHA256SUMS']=''.join(sha256(v).hexdigest()+'  '+k+'\n' for k,v in files.items()).encode()
            assets=[dict(name=k,size=len(v),digest='sha256:'+sha256(v).hexdigest()) for k,v in files.items()]
            info=dict(tag_name='v'+version,assets=assets)
            with patch('sync.gh',side_effect=lambda *args:files[args[-3]]):
                release=sync.output_assets(info,{})
                html=sync.render((sync.ROOT/'public/index.html').read_text(),release)
                updated=sync.render((sync.ROOT/'public/index.html').read_text(),release,'audio-v3.2.3-dev.1')
                self.assertIn('/releases/tag/audio-v3.2.3-dev.1"',updated)
                self.assertEqual(updated.count('/download/v'+version+'/'),2)
                self.assertEqual(html.count('/download/v'+version+'/'),2)
                self.assertEqual('下载 Mac 预览版' in html,'-' in version)
                self.assertIn('未签名、未公证',html)
                self.assertEqual(html.count('-macOS-arm64-unsigned.zip'),1)
                self.assertIs(release['signed'],False)
                self.assertIs(release['notarized'],False)
                files[next(iter(files))]=b'bad'
                with self.assertRaises(ValueError):sync.output_assets(info,{})

    def test_mac_notarization_bound_to_final_zip(self):
        name='Bunla-Studio-3.2.3-macOS-arm64-signed.zip'
        unsigned=name.replace('-signed.zip','-unsigned.zip')
        body=b'stapled Mac archive'
        proof=dict(version='3.2.3',file=name,sha256=sha256(body).hexdigest(),teamID='5H73P267XH',status='Accepted')
        files={name:body,'Bunla-Studio-3.2.3-docs-and-skill.zip':b'kit',sync.NOTARIZATION:json.dumps(proof).encode()}
        def verify(assets,skip=None):
            sums=''.join(sha256(data).hexdigest()+'  ./'+key+'\n' for key,data in assets.items() if key!=skip)
            assets={**assets,'SHA256SUMS':sums.encode()}
            rows=[dict(name=k,size=len(v),digest='sha256:'+sha256(v).hexdigest()) for k,v in assets.items()]
            with patch('sync.gh',side_effect=lambda *args:assets[args[-3]]):
                return sync.output_assets(dict(tag_name='v3.2.3',assets=rows),{})
        release=verify(files)
        self.assertEqual(release['notarization'],proof)
        self.assertIs(release['signed'],True)
        self.assertIs(release['notarized'],True)
        html=sync.render((sync.ROOT/'public/index.html').read_text(),release)
        self.assertEqual(html.count('/download/v3.2.3/'+name),1)
        home=sync.render((sync.ROOT/'public/index.html').read_text(),release,'audio-v3.2.5')
        self.assertIn('/releases/tag/audio-v3.2.5"',home)
        self.assertNotIn('audio-v3.2.4-beta.1',home)
        self.assertIn('Notarized by Apple',html)
        self.assertIn('通过 Apple 公证',html)
        self.assertNotRegex(html,r'(?i)unsigned|未签名|下载 Mac 预览版')
        entries=[dict(name=f['name'],sha256=f['sha256'],bytes=f['bytes'],url=sync.CDN+path)
                 for path,f in release['files'].items()]
        feed=dict(channel='stable',version='v3.2.3',signed=True,notarized=True,downloads=entries,
                  releaseNotes='https://github.com/'+sync.REPO+'/releases/tag/v3.2.3')
        sync.check_update_feed(feed,'stable',release)
        for flag in ('signed','notarized'):
            with self.assertRaises(ValueError):
                sync.check_update_feed(dict(feed,**{flag:False}),'stable',release)
        url=sync.CDN+'/v3.2.3/'+name
        stream=io.BytesIO(body)
        stream.status=200
        stream.headers={'Accept-Ranges':'bytes','Content-Type':'application/zip'}
        stream.geturl=lambda:url
        with patch('sync.urllib.request.urlopen',return_value=stream) as fetch, patch('builtins.print'):
            sync.verify_mac_cdn(release)
            self.assertEqual(fetch.call_args.args[0].full_url,url)
        for key,bad in [('file',unsigned),('version','v3.2.3'),('sha256','a'*64),('teamID','OTHER'),
                        ('status','In Progress'),('status','Rejected'),('unexpected','field')]:
            with self.subTest(key=key,value=bad), self.assertRaises(ValueError):
                verify({**files,sync.NOTARIZATION:json.dumps(dict(proof,**{key:bad})).encode()})
        for skip in (name,sync.NOTARIZATION):
            with self.assertRaises(ValueError):
                verify(files,skip)
        for bad in [{**files,name:b'other ZIP'},{**files,unsigned:body},{**files,sync.NOTARIZATION:b'{}'},
                    {k:v for k,v in files.items() if k!=sync.NOTARIZATION},
                    {unsigned:body,'Bunla-Studio-3.2.3-docs-and-skill.zip':b'kit'}]:
            with self.assertRaises(ValueError):
                verify(bad)

    def test_release_client(self):
        with patch('urllib.request.urlopen') as send:
            send.return_value.__enter__.return_value.read.return_value=b'{}'
            self.assertEqual(sync.live(),{})
            first=send.call_args.args[0]
            self.assertIn('BunlaStudio-Release/',first.get_header('User-agent'))
            self.assertFalse(first.has_header('Authorization'))
            for key,mime in [('manifest','application/json'),('ab'*32,'application/octet-stream')]:
                sync.request(sync.UPLOAD+'/'+key,b'body','fixture','PUT')
                req=send.call_args.args[0]
                self.assertEqual(req.get_header('User-agent'),first.get_header('User-agent'))
                self.assertEqual(req.get_header('Content-type'),mime)
                self.assertEqual(req.get_header('Authorization'),'Bearer fixture')

    def test_native_update_contract(self):
        from copy import deepcopy
        rel=json.loads((sync.ROOT/'distribution/release.json').read_text())
        entries=[dict(f,url=sync.CDN+path) for path,f in rel['files'].items()]
        feed=dict(version=rel['version'],channel='preview',signed=False,notarized=False,
                  releaseNotes='https://github.com/'+sync.REPO+'/releases/tag/'+rel['version'],downloads=entries)
        sync.check_update_feed(feed,'preview',rel)
        for key,value in [('version','v9.0.0'),('channel','stable'),('signed',True),('notarized',True),
                          ('downloads',[entries[0]]*2),('releaseNotes','https://example.org/')]:
            with self.assertRaises(ValueError):
                sync.check_update_feed(dict(feed,**{key:value}),'preview',rel)
        for key,value in [('sha256','f'*64),('bytes',0),('url','https://example.org/app.zip')]:
            bad=deepcopy(feed)
            bad['downloads'][1][key]=value
            with self.assertRaises(ValueError):
                sync.check_update_feed(bad,'preview',rel)
        payload=b'fixture'
        mac=entries[1]
        rel['files'][mac['url'].removeprefix(sync.CDN)].update(bytes=len(payload),sha256=sha256(payload).hexdigest())
        with patch('sync.urllib.request.urlopen') as fetch:
            for body,url,valid in [(payload,mac['url'],True),(payload[:-1],mac['url'],False),
                                   (payload+b'0',mac['url'],False),(b'changed',mac['url'],False),
                                   (payload,'https://example.org/app.zip',False)]:
                stream=io.BytesIO(body)
                stream.status=200
                stream.headers={'Accept-Ranges':'bytes','Content-Type':'application/zip'}
                stream.geturl=lambda:url
                fetch.return_value=stream
                if valid:
                    with patch('builtins.print'):
                        sync.verify_mac_cdn(rel)
                    self.assertEqual(fetch.call_args.args[0].full_url,mac['url'])
                    self.assertFalse(fetch.call_args.args[0].has_header('Authorization'))
                else:
                    with self.assertRaises(ValueError):
                        sync.verify_mac_cdn(rel)
