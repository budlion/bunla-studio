#!/bin/bash
# Prepare a sealed internal ZIP. Distribution signing happens in notarize-mac.sh.
set -euo pipefail
cd "$(dirname "$0")/../.."
[[ $# == 1 && ! -e "$1" && ! -L "$1" ]] || {
  echo "Usage: $0 NEW_OUTPUT_DIRECTORY" >&2
  exit 2
}
bash Tests/native-mac.sh
work=$(mktemp -d "${TMPDIR:-/tmp}/BunlaTempoMac.XXXXXXXX")
trap 'rm -rf -- "${work:?}"' EXIT
mkdir "$work/Tempo"
cp -R Tempo/{Apple,Engine,Assets.xcassets,Web,project.yml} "$work/Tempo/"
(
  cd "$work/Tempo"
  xcodegen generate
  xcodebuild -quiet -project BunlaTempo.xcodeproj -scheme TempoMac -configuration Release \
    -destination 'generic/platform=macOS' -derivedDataPath "$work/Build" \
    ARCHS=arm64 CODE_SIGNING_ALLOWED=NO COMPILER_INDEX_STORE_ENABLE=NO build
)
app="$work/Build/Build/Products/Release/Bunla Tempo.app"
version=$(plutil -extract CFBundleShortVersionString raw "$app/Contents/Info.plist")
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]
root="Bunla-Tempo-$version-macOS-arm64"
stage="$work/$root"
mkdir "$stage"
cp LICENSE NOTICE THIRD_PARTY_NOTICES.md "$stage/"
cp Tempo/README.md "$stage/Bunla-Tempo.md"
ditto --norsrc --noextattr "$app" "$stage/Bunla Tempo.app"
app="$stage/Bunla Tempo.app"
diff -qr Tempo/Web "$app/Contents/Resources/Web"
codesign --force --sign - --options runtime --entitlements Tempo/Apple/DeveloperID.entitlements "$app"
bash Tests/native-mac.sh --sealed "$app"
ditto -c -k --norsrc --noextattr --keepParent "$stage" "$work/$root.zip"
mkdir "$1"
cp "$work/$root.zip" "$1/"
(cd "$1" && shasum -a 256 "$root.zip" > SHA256SUMS)
echo "Sealed internal build: $1/$root.zip"
