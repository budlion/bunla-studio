"""Check the bundle inside an Xcode archive without accessing any signing credentials."""
import argparse
from pathlib import Path
import plistlib
import subprocess

def plist(path):
    with path.open("rb") as stream:
        return plistlib.load(stream)

def ensure(ok, message):
    if not ok:
        raise SystemExit(message)

p = argparse.ArgumentParser()
p.add_argument('archive', type=Path)
p.add_argument('platform', choices=['macosx', 'iphoneos'])
p.add_argument('bundle')
p.add_argument('version')
p.add_argument('build')
args = p.parse_args()
archive = args.archive.resolve(strict=True)
properties = plist(archive / 'Info.plist')['ApplicationProperties']
app = (archive / 'Products' / properties['ApplicationPath']).resolve(strict=True)
ensure(app.parent == archive / 'Products' / 'Applications', 'Unexpected product')
mac = args.platform == 'macosx'
contents = app / 'Contents' if mac else app
resources = contents / 'Resources' if mac else contents
info = plist(contents / 'Info.plist')
for field, expected in [
    ('CFBundleIdentifier', args.bundle),
    ('CFBundleShortVersionString', args.version),
    ('CFBundleVersion', args.build),
    ('CFBundleDisplayName', 'Bunla Tempo'),
    ('DTPlatformName', args.platform),
    ('ITSAppUsesNonExemptEncryption', False),
]:
    ensure(info.get(field) == expected, f'Unexpected {field}: {info.get(field)}')
ensure(not any('Microphone' in k or 'Camera' in k for k in info), 'Unexpected permission')
if not mac:
    ensure(sorted(info.get('UIDeviceFamily', [])) == [1, 2], 'Needs iPhone and iPad support')
    ensure(info.get('UIBackgroundModes') == ['audio'], 'Unexpected background modes')
    ensure(info.get('CFBundleIcons', {}).get('CFBundlePrimaryIcon', {}).get('CFBundleIconName') == 'AppIcon', 'Missing icon')
else:
    ensure((resources / 'AppIcon.icns').is_file(), 'Missing Mac icon')
privacy = plist(resources / 'PrivacyInfo.xcprivacy')
ensure(privacy['NSPrivacyTracking'] is False and privacy['NSPrivacyCollectedDataTypes'] == [], 'Privacy mismatch')
ensure(privacy['NSPrivacyAccessedAPITypes'] == [
    {'NSPrivacyAccessedAPIType':'NSPrivacyAccessedAPICategorySystemBootTime',
     'NSPrivacyAccessedAPITypeReasons':['35F9.1']}], 'Time declaration mismatch')
ensure((resources / 'Assets.car').stat().st_size > 0, 'Missing assets')
for lang in ('en','zh-Hans'):
    ensure((resources / (lang + '.lproj') / 'InfoPlist.strings').is_file(), 'Missing localization')
web = Path(__file__).resolve().parents[2] / 'Web'
subprocess.run(['diff','-qr',str(web),str(resources/'Web')],check=True)
executable = (contents / 'MacOS' if mac else contents) / info['CFBundleExecutable']
subprocess.run(['xcrun','lipo','-verify_arch','arm64', str(executable)],check=True)
def uuids(binary):
    out = subprocess.check_output(['xcrun','dwarfdump','--uuid', str(binary)], text=True)
    return {l.split()[1] for l in out.splitlines() if l.startswith('UUID:')}
symbols = archive / 'dSYMs' / (app.name + '.dSYM')
ids = uuids(executable)
ensure(ids and ids == uuids(symbols), 'Missing or incorrect symbols')
print('PASS',args.platform,args.bundle,args.version,args.build,'Web resources, privacy, localization, arm64, dSYM')
