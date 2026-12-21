import unittest
from pathlib import Path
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

    def test_downloads_and_integrity(self):
        for version in ['3.2.0','3.3.1-rc.1']:
            files={'Bunla-Studio-'+version+'-'+k+'.zip':k.encode() for k in sync.SUFFIXES}
            files['SHA256SUMS']=''.join(sha256(v).hexdigest()+'  '+k+'\n' for k,v in files.items()).encode()
            assets=[dict(name=k,size=len(v),digest='sha256:'+sha256(v).hexdigest()) for k,v in files.items()]
            info=dict(tag_name='v'+version,assets=assets)
            with patch('sync.gh',side_effect=lambda *args:files[args[-3]]):
                release=sync.output_assets(info,{})
                html=sync.render((sync.ROOT/'public/index.html').read_text(),release)
                self.assertEqual(html.count('/download/v'+version+'/'),3)
                self.assertEqual('下载 Mac 预览版' in html,'-' in version)
                files[next(iter(files))]=b'bad'
                with self.assertRaises(ValueError):sync.output_assets(info,{})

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
