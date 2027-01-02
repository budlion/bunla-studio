#!/bin/bash
# Exercise packaging with a tiny, never-launched Mach-O fixture and generated resources.
set -euo pipefail
unset CDPATH
repo=$(cd "$(dirname "$0")/.." && pwd -P)
bash "$repo/Tests/native-mac.sh"
scratch=$(cd "$(getconf DARWIN_USER_TEMP_DIR)" && mktemp -d "$PWD/bunla-audio-test.XXXXXXXX")
trap 'rm -rf -- "$scratch"' EXIT
cd "$scratch"
src="Mac Build/Bunla.app"
dst="Audio Build/Bunla Audio.app"
contents="$src/Contents"
mkdir -p "$contents/MacOS" "$contents/Resources"
xcrun clang -arch arm64 -Wl,-no_adhoc_codesign -x c - -o "$contents/MacOS/Bunla" <<'C'
int main(void) { return 77; }
C
cat > "$contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleExecutable</key><string>Bunla</string>
  <key>CFBundleIdentifier</key><string>studio.rebuilt.bandroom3</string>
  <key>CFBundleName</key><string>Bunla Studio</string>
  <key>CFBundleDisplayName</key><string>Bunla Studio</string>
  <key>CFBundleIconFile</key><string>AppIcon</string>
  <key>CFBundleIconName</key><string>AppIcon</string>
  <key>CFBundleVersion</key><string>123</string>
  <key>LSRequiresNativeExecution</key><true/>
  <key>NSMicrophoneUsageDescription</key><string>Test mic</string>
</dict></plist>
PLIST
for name in AppIcon.icns Assets.car Ensemble.dat Sample.wav; do
  printf '%s\n' "$name" > "$contents/Resources/$name"
done
cp "$contents/Info.plist" original.plist
helper="$repo/scripts/audio-companion.sh"
bash "$helper" "$src" "$dst"
out="$dst/Contents"
cmp "$contents/MacOS/Bunla" "$out/MacOS/Bunla"
[[ -x "$out/MacOS/Bunla" && ! -e "$out/_CodeSignature" ]]
[[ $(find "$out/Resources" -type f | wc -l) -eq 1 ]]
plist="$out/Info.plist"
[[ $(plutil -extract CFBundleIconFile raw "$plist") == "BunlaAudio.icns" ]]
if plutil -extract CFBundleIconName raw "$plist" >/dev/null 2>&1; then exit 1; fi
iconutil -c iconset "$out/Resources/BunlaAudio.icns" -o Audio.iconset
[[ -s Audio.iconset/icon_16x16.png && -s Audio.iconset/icon_512x512@2x.png ]]
[[ ! -e "$out/Resources/Assets.car" && ! -e "$out/Resources/AppIcon.icns" ]]
[[ $(plutil -extract BunlaAudioOnly raw -expect bool "$plist") == true ]]
[[ $(plutil -extract NSAppleEventsUsageDescription raw -expect string "$plist") == *Spotify* ]]
[[ $(plutil -extract CFBundleIdentifier raw "$plist") == studio.rebuilt.bandroom3.audio ]]
[[ $(plutil -extract CFBundleExecutable raw "$plist") == Bunla ]]
for key in CFBundleDisplayName CFBundleName; do
  [[ $(plutil -extract "$key" raw "$plist") == "Bunla Audio" ]]
done
[[ $(plutil -extract CFBundleVersion raw "$plist") == 123 ]]
[[ $(plutil -extract NSMicrophoneUsageDescription raw "$plist") == "Test mic" ]]
refuse() {
  if bash "$helper" "$src" "$1" > rejected.log 2>&1; then
    echo "Unexpected success for $1" >&2
    exit 1
  fi
}
touch "$out/keep"
refuse "$dst"
[[ -f "$out/keep" ]]
refuse "$contents/Nested.app"
[[ ! -e "$contents/Nested.app" ]]
ln -s missing.app link.app
refuse link.app
[[ -L link.app && ! -e missing.app ]]
plutil -replace CFBundleDisplayName -string "Bunla" "$contents/Info.plist"
refuse mislabeled.app
[[ ! -e mislabeled.app ]]
cp original.plist "$contents/Info.plist"
plutil -replace BunlaAudioOnly -bool true "$contents/Info.plist"
refuse mode.app
[[ ! -e mode.app ]]
cp original.plist "$contents/Info.plist"
mkdir "$contents/_CodeSignature"
refuse signed.app
[[ ! -e signed.app ]]
cmp original.plist "$contents/Info.plist"
echo "PASS standalone identity, executable, icon-only resources, privacy keys and overwrite protection"
