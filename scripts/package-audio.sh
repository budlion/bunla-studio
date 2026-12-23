#!/bin/bash
# Build the standalone menu-bar app. Never install a driver or register a login item.
set -euo pipefail
unset CDPATH
number='(0|[1-9][0-9]*)'
pattern="^$number\\.$number\\.$number(-(dev|preview|beta|rc)\\.$number)?$"
if [[ $# != 2 || ${#1} -gt 64 || ! $1 =~ $pattern || -z $2 ]]; then
  echo 'Usage: bash scripts/package-audio.sh VERSION NEW_OUTPUT_DIRECTORY' >&2
  echo 'Expected X.Y.Z with an optional -dev.N, -preview.N, -beta.N or -rc.N suffix.' >&2
  exit 2
fi
version="$1"
out="$2"
[[ "$out" == /* ]] || out="$PWD/$out"
if [[ -e "$out" || -L "$out" ]]; then echo 'Choose a new destination.' >&2; exit 2; fi
cd "$(dirname "$0")/.."
bash Tests/native-mac.sh
scratch=$(mktemp -d "${TMPDIR:-/tmp}/bunla-audio-package.XXXXXXXX")
trap 'rm -rf -- "$scratch"' EXIT
export HOME="$scratch/home" CFFIXED_USER_HOME="$scratch/home" TMPDIR="$scratch/tmp/"
mkdir -p "$HOME/Library/Preferences" "$TMPDIR" "$scratch/stage" "$scratch/check"
xcodebuild -quiet -project Bunla.xcodeproj -scheme Bunla -configuration Release \
  -destination 'generic/platform=macOS' -derivedDataPath "$scratch/build" \
  CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO COMPILER_INDEX_STORE_ENABLE=NO \
  ARCHS=arm64 ONLY_ACTIVE_ARCH=NO MARKETING_VERSION="${version%%-*}" BUNLA_RELEASE_VERSION="$version" build
name="Bunla-Audio-$version-macOS-arm64"
root="$scratch/stage/$name"
mkdir "$root"
bash scripts/audio-companion.sh "$scratch/build/Build/Products/Release/Bunla.app" "$root/Bunla Audio.app"
cp LICENSE NOTICE THIRD_PARTY_NOTICES.md "$root/"
# The standalone archive has no website tree. Keep the caption readable offline.
sed 's|^!\(\[.*\]\)(\.\./website/public/assets/audio-overview\.png)$|\1(https://bunla-studio.app/assets/audio-overview.png)|' \
  docs/Bunla-Audio.md > "$root/Bunla-Audio.md"
codesign --force --sign - --timestamp=none "$root/Bunla Audio.app"
bash Tests/native-mac.sh --sealed "$root/Bunla Audio.app"
ditto -c -k --keepParent --norsrc --noacl --noextattr "$root" "$scratch/$name.zip"
unzip -tq "$scratch/$name.zip"
ditto -x -k "$scratch/$name.zip" "$scratch/check"
app="$scratch/check/$name/Bunla Audio.app"
grep -Fq '](https://bunla-studio.app/assets/audio-overview.png)' "$scratch/check/$name/Bunla-Audio.md"
cmp "$root/Bunla-Audio.md" "$scratch/check/$name/Bunla-Audio.md"
bash Tests/native-mac.sh --sealed "$app"
[[ $(plutil -extract CFBundleShortVersionString raw "$app/Contents/Info.plist") == "${version%%-*}" ]]
[[ $(plutil -extract BunlaReleaseVersion raw "$app/Contents/Info.plist") == "$version" ]]
[[ $(plutil -extract BunlaAudioOnly raw "$app/Contents/Info.plist") == true ]]
[[ -n $(plutil -extract NSAudioCaptureUsageDescription raw "$app/Contents/Info.plist") ]]
[[ $(plutil -extract CFBundleIconFile raw "$app/Contents/Info.plist") == BunlaAudio.icns ]]
[[ -s "$app/Contents/Resources/BunlaAudio.icns" && ! -e "$app/Contents/Resources/Assets.car" ]]
mkdir "$out"
cp "$scratch/$name.zip" "$out/"
(cd "$out"; shasum -a 256 ./*.zip > SHA256SUMS; shasum -a 256 -c SHA256SUMS)
echo "Created $out with an ad hoc signature. Developer ID signing and notarization are separate."
