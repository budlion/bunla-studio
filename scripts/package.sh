#!/bin/bash
# Seal the Mac bundle locally. No Developer ID, notarization or publication.
set -euo pipefail
unset CDPATH
invalid() { echo "$*" >&2; exit 2; }
[[ $# -eq 2 && -n ${2:-} ]] || invalid "Usage: $0 VERSION EMPTY_OUTPUT_DIRECTORY"
version=$1
number='(0|[1-9][0-9]*)'
identifier="($number|[0-9]*[A-Za-z-][0-9A-Za-z-]*)"
pattern="^$number\\.$number\\.$number(-$identifier(\\.$identifier)*)?$"
[[ ${#version} -le 64 && $version =~ $pattern ]] || invalid "Expected e.g. 3.0.0 or 3.0.0-rc.1"

# Resolve the caller's destination before changing directories. Never clean it.
out=$2
[[ $out == /* ]] || out="$PWD/$out"
[[ ! -L $out ]] || invalid "Refusing a symbolic link as output"
mkdir -p "$out"
out=$(cd "$out" && pwd -P)
check_empty() {
  local entry
  for entry in "$out"/* "$out"/.[!.]* "$out"/..?*; do
    if [[ -e $entry || -L $entry ]]; then invalid "Output must be empty: $out"; fi
  done
}
check_empty
cd "$(dirname "$0")/.."
bash Tests/native-mac.sh
source scripts/xcode-product.sh
repo=$PWD
scratch=$(cd "${TMPDIR:-/tmp}" && mktemp -d "$PWD/bandroom-package.XXXXXXXX")
trap 'rm -rf -- "$scratch"' EXIT
export HOME="$scratch/home" CFFIXED_USER_HOME="$scratch/home" TMPDIR="$scratch/tmp/"
mkdir -p "$HOME/Library/Preferences" "$TMPDIR" "$scratch/src" "$scratch/dist"

prefix="Bunla-Studio-$version"
build_release() {
  echo "Building $1 for $2 ($3)"
  bunla_xcode_product "$1" -configuration Release \
    -destination "generic/platform=$2" -derivedDataPath "$scratch/build" \
    "ARCHS=$3" ONLY_ACTIVE_ARCH=NO SWIFT_TREAT_WARNINGS_AS_ERRORS=YES \
    MARKETING_VERSION="${version%%-*}" BUNLA_RELEASE_VERSION="$version"
}

# Include upstream credits with every download. Omit Finder metadata and xattrs.
archive() {
  local dir="$scratch/$1" zip="$scratch/dist/$1.zip"
  if [[ "$1" != "$kit" ]]; then
    mkdir -p "$dir/Art"
    cp "$repo"/{LICENSE,NOTICE,THIRD_PARTY_NOTICES.md} "$dir/"
    cp "$repo"/Art/*.txt "$dir/Art/"
  fi
  ditto -c -k --keepParent --norsrc --noacl --noextattr "$dir" "$zip"
  unzip -tq "$zip"
}

# Reject missing offline targets before starting either Apple build.
kit="$prefix-docs-and-skill"
bash scripts/stage-docs.sh "$scratch/$kit"
archive "$kit"
cp -R Bunla.xcodeproj Sources Art Config Icons.xcassets "$scratch/src/"
mkdir -p "$scratch/src/Products" "$scratch/src/Tempo"
cp -R Tempo/Web "$scratch/src/Tempo/"
cp Products/Studio{Sketch,Set,Review,Reel,Sessions,Remote}.html "$scratch/src/Products/"
mkdir -p "$scratch/src/website/studio"
cp website/studio/{live-score.css,live-score.js,live-score-import.js,live-score-pdf.js,live-score-follow.js,live-score-repertoire.js,pdf-engine.js} "$scratch/src/website/studio/"
cd "$scratch/src"
xcodebuild -version
build_release Bunla macOS arm64
build_release BunlaMobile "iOS Simulator" arm64

products="$scratch/build/Build/Products"
mac="$prefix-macOS-arm64-unsigned"
ios="$prefix-iOS-Simulator-arm64-unsigned"
mkdir -p "$scratch/$mac" "$scratch/$ios"
ditto "$products/Release/Bunla.app" "$scratch/$mac/Bunla.app"
ditto "$products/Release-iphonesimulator/BunlaMobile.app" "$scratch/$ios/BunlaMobile.app"
rm -rf -- "$scratch/build"
bash "$repo/Tests/native-mac.sh" --sealed "$scratch/$mac/Bunla.app"
[[ $(plutil -extract BunlaReleaseVersion raw "$scratch/$mac/Bunla.app/Contents/Info.plist") == "$version" ]] || invalid "Mac updater version mismatch"
[[ $(plutil -extract CFBundleDisplayName raw "$scratch/$ios/BunlaMobile.app/Info.plist") == "Bunla Studio" ]] || invalid "Incorrect mobile display name"
[[ $(xcrun lipo -archs "$scratch/$ios/BunlaMobile.app/BunlaMobile") == arm64 ]] || invalid "Expected arm64 simulator"
for asset in Art/* Products/Studio*.html Tempo/Web/*; do
  for target in "$scratch/$mac/Bunla.app/Contents/Resources" "$scratch/$ios/BunlaMobile.app"; do
    resource="$target/${asset##*/}"
    if [[ $asset == Tempo/Web/* ]]; then resource="$target/${asset#Tempo/}"; fi
    [[ -s $resource ]] || { echo "Missing packaged resource: $resource" >&2; exit 1; }
    # Xcode can re-encode PNGs during an iOS release build.
    if [[ $asset != *.png ]]; then cmp "$asset" "$resource"; fi
  done
done
archive "$mac"
archive "$ios"

# Exercise the actual downloaded layout, including launcher permissions and resources.
cd "$scratch/dist"
ditto -x -k "$mac.zip" "$scratch/check"
ditto -x -k "$kit.zip" "$scratch/check"
bash "$repo/Tests/native-mac.sh" --sealed "$scratch/check/$mac/Bunla.app"
cmp "$scratch/$mac/Bunla.app/Contents/MacOS/Bunla" "$scratch/check/$mac/Bunla.app/Contents/MacOS/Bunla"
export BUNLA_BIN="$scratch/check/$mac/Bunla.app/Contents/MacOS/Bunla"
"$scratch/check/$kit/bunla-studio/scripts/bunla" studio --from demo \
  --out "$scratch/render" --only audio > "$scratch/report.json"
[[ -s "$scratch/render/mix.wav" && -s "$scratch/render/project.json" ]]
"$scratch/check/$kit/bunla-studio/scripts/bunla" studio \
  --from "$scratch/check/$kit/Examples/Canon.strudel" --only strudel-source \
  --out "$scratch/roundtrip" > "$scratch/strudel.json"
cmp "$scratch/roundtrip/original.strudel" "$repo/Examples/Canon.strudel"
launcher="$scratch/check/$kit/bunla-studio/scripts/bunla"
printf '%s\n' 'studio.note(0,60,0,1);studio.note(0,64,2,1);' > "$scratch/notes.js"
"$launcher" studio --from blank --js "$scratch/notes.js" --only project --out "$scratch/notes" > "$scratch/notes.json"
"$launcher" studio --from "$scratch/notes/project.json" --scope 0 1 0 \
  --plugin "$scratch/check/$kit/Examples/Chamber-Pulse.plugin.json" > "$scratch/pulse.json"
"$launcher" studio --from "$scratch/notes/project.json" --scope 0 1 0 \
  --proposal "$scratch/pulse.json" > "$scratch/proposal.json"
LC_ALL=C shasum -a 256 "./$prefix-"{docs-and-skill,iOS-Simulator-arm64-unsigned,macOS-arm64-unsigned}.zip > SHA256SUMS
check_empty
cp -n ./*.zip SHA256SUMS "$out/"
cd "$out"
shasum -a 256 --check SHA256SUMS
