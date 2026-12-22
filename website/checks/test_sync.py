import io
import json
import unittest
from unittest.mock import patch
from hashlib import sha256
import sync

class SiteSync(unittest.TestCase):
    def test_channels(self):
        def release(tag,draft=False):
            return dict(tag_name=tag,draft=draft,prerelease='-' in tag)
        rows=[release('v4.0.0',True),release('v3.2.1-preview.10'),release('v3.2.1-preview.2'),
              release('v3.2.0'),release('v3.0.0'),release('v1.2.3/other')]
        actual=sync.select(rows)
        self.assertEqual(actual['stable']['tag_name'],'v3.2.0')
        self.assertEqual(actual['preview']['tag_name'],'v3.2.1-preview.10')
        with self.assertRaises(ValueError):sync.select([dict(rows[1],prerelease=False)])

    def test_audio_preview_excludes_drafts_and_incomplete_uploads(self):
        def preview(version):
            return dict(tag_name='audio-v'+version,draft=False,prerelease=True,
                        assets=[dict(name=name,state='uploaded',size=123) for name in
                                ('Bunla-Audio-'+version+'-macOS-arm64.zip','SHA256SUMS')])
        rows=[dict(preview('3.2.5-dev.1'),draft=True),
              dict(preview('3.2.4-dev.1'),prerelease=False),preview('3.2.3-dev.11')]
        rows[-1]['assets'][0]['state']='starter'
        self.assertIsNone(sync.audio_preview(rows))
        self.assertEqual(sync.audio_preview(rows+[preview('3.2.3-dev.10'),preview('3.2.3-dev.9')]),
                         'audio-v3.2.3-dev.10')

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
                self.assertEqual(updated.count('/download/v'+version+'/'),3)
                self.assertEqual(html.count('/download/v'+version+'/'),3)
                self.assertEqual('下载 Mac 预览版' in html,'-' in version)
                self.assertIn('未签名、未公证',html)
                self.assertEqual(html.count('-macOS-arm64-unsigned.zip'),2)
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
        self.assertEqual(html.count('/download/v3.2.3/'+name),2)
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
