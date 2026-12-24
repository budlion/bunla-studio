#!/bin/bash
# Prepare a sealed internal ZIP. Distribution signing happens in notarize-mac.sh.
set -euo pipefail
cd "$(dirname "$0")/../.."
[[ $# == 1 && ! -e "$1" && ! -L "$1" ]] || {
  echo "Usage: $0 NEW_OUTPUT_DIRECTORY" >&2
  exit 2
}
bash Tests/native-mac.sh
python3 Play/package.py --check-worker
python3 Play/package.py
work=$(mktemp -d "${TMPDIR:-/tmp}/BunlaPlayMac.XXXXXXXX")
trap 'rm -rf -- "${work:?}"' EXIT
mkdir -p "$work/Play/Apple" "$work/Sources"
cp Sources/ScoreRecognition3.swift "$work/Sources/"
cp -R Play/Apple/{Sources,Assets.xcassets,PrivacyInfo.xcprivacy,project.yml} "$work/Play/Apple/"
cp -R Play/Bundle "$work/Play/"
(
  cd "$work/Play/Apple"
  xcodegen generate
  xcodebuild -quiet -project BunlaPlay.xcodeproj -scheme BunlaPlayMac -configuration Release \
    -destination 'generic/platform=macOS' -derivedDataPath "$work/Build" \
    COMPILER_INDEX_STORE_ENABLE=NO CODE_SIGNING_ALLOWED=NO build
)
app="$work/Build/Build/Products/Release/Bunla Play.app"
version=$(plutil -extract CFBundleShortVersionString raw "$app/Contents/Info.plist")
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]
root="Bunla-Play-$version-macOS-arm64"
stage="$work/$root"
mkdir "$stage"
cp LICENSE NOTICE THIRD_PARTY_NOTICES.md "$stage/"
base="https://github.com/budlion/bunla-studio/blob/play-v$version/Play"
sed -e "s|(Apple/README.md)|($base/Apple/README.md)|g" -e "s|(Validation.md)|($base/Validation.md)|g" \
  Play/README.md > "$stage/Bunla-Play.md"
ditto --norsrc --noextattr "$app" "$stage/Bunla Play.app"
app="$stage/Bunla Play.app"
for file in index.html LICENSE NOTICE.txt FluidR3-License.txt; do
  cmp "Play/Bundle/$file" "$app/Contents/Resources/Bundle/$file"
done
codesign --force --sign - --options runtime --entitlements Play/Apple/DeveloperID.entitlements "$app"
bash Tests/native-mac.sh --sealed "$app"
ditto -c -k --norsrc --noextattr --keepParent "$stage" "$work/$root.zip"
mkdir "$1"
cp "$work/$root.zip" "$1/"
(cd "$1" && shasum -a 256 "$root.zip" > SHA256SUMS)
echo "Sealed internal build: $1/$root.zip"
