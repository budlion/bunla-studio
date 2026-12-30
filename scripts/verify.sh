#!/bin/bash
# Reproduce the release checks using the project in this checkout.
set -euo pipefail
unset CDPATH BUNLA_SUITE_BUILD
# The gate supplies a new output directory, never a prebuilt binary.
gate=""
if [[ $# == 4 && $1 == --with-ios && $2 == --gate && -n $3 && $4 == /* ]]; then
  version=$3
  mkdir "$4"
  gate=$(cd "$4" && pwd -P)
  set -- --with-ios
fi

if [[ $# -gt 1 || ( $# -eq 1 && "${1:-}" != --with-ios ) ]]; then
  echo "Usage: $0 [--with-ios]" >&2
  exit 2
fi
report=${BANDROOM_REPORT:-}
if [[ -n "$report" && "$report" != /* ]]; then report="$PWD/$report"; fi
diagnostics=${BANDROOM_DIAGNOSTICS:-}
if [[ -n "$diagnostics" ]]; then
  mkdir "$diagnostics"
  diagnostics=$(cd "$diagnostics" && pwd -P)
fi
cd "$(dirname "$0")/.."
bash Tests/native-mac.sh
source scripts/xcode-product.sh
if [[ ! -f Bunla.xcodeproj/project.pbxproj ]]; then
  echo "Missing Bunla.xcodeproj. Check out the complete repository." >&2
  exit 1
fi

# Keep Xcode's workspace metadata, builds, preferences and exports off the checkout.
scratch=$(cd "${TMPDIR:-/tmp}" && mktemp -d "$PWD/bandroom-verify.XXXXXXXX")
cleanup() {
  local code=$? file
  trap - EXIT
  if [[ -n "$gate" ]]; then
    for file in "$scratch"/studio/*-*.png; do
      [[ -f "$file" ]] || continue
      mv "$file" "$gate/" || { if [[ $code == 0 ]]; then code=1; fi; }
    done
  fi
  if [[ -n "$diagnostics" ]]; then
    for file in "$scratch"/ideas/Learn-*.png "$scratch"/editor/Editor*.png "$scratch"/stage/live-host.log \
        "$scratch"/studio/live3.log "$scratch"/dsp.json; do
      [[ -f "$file" ]] || continue
      cp "$file" "$diagnostics/" || { if [[ $code == 0 ]]; then code=1; fi; }
    done
  fi
  rm -rf -- "$scratch"
  exit "$code"
}
trap cleanup EXIT
if [[ -n "$gate" ]]; then
  echo "Building and checking release archives"
  bash scripts/package.sh "$version" "$scratch/packages" | tee "$gate/package.log"
  (cd "$scratch/packages" && shasum -a 256 -c SHA256SUMS)
  mac="Bunla-Studio-$version-macOS-arm64-unsigned"
  ditto -x -k "$scratch/packages/$mac.zip" "$scratch/extracted"
  app="$scratch/extracted/$mac/Bunla.app"
  [[ $(plutil -extract BunlaReleaseVersion raw "$app/Contents/Info.plist") == "$version" ]]
fi
export HOME="$scratch/home" CFFIXED_USER_HOME="$scratch/home" TMPDIR="$scratch/tmp/"
mkdir -p "$HOME/Library/Preferences" "$TMPDIR" "$scratch/tree"
cp -R Bunla.xcodeproj Sources Art Config Icons.xcassets Tests Examples "$scratch/tree/"
mkdir -p "$scratch/tree/Products" "$scratch/tree/Tempo"
cp -R Tempo/Web "$scratch/tree/Tempo/"
cp Products/Studio{Sketch,Set,Review,Reel,Sessions,Remote}.html "$scratch/tree/Products/"
mkdir -p "$scratch/tree/website/studio"
cp website/studio/{live-score.css,live-score.js,live-score-import.js,live-score-pdf.js,live-score-follow.js,live-score-repertoire.js,pdf-engine.js} "$scratch/tree/website/studio/"
# The isolated editor suite builds the virtual bus in a temporary folder.
cp -R AudioDriver "$scratch/tree/"
mkdir "$scratch/tree/scripts"
cp scripts/virtual-bus-build.sh "$scratch/tree/scripts/"
cd "$scratch/tree"

# Keep diagnostics for the exit trap. Each compiler cache is private to
# one suite because precompiled modules retain their absolute paths.
retire() {
  local directory="$scratch/$1" item
  for item in "$directory"/*; do
    case "${item##*/}" in Learn-*.png|Editor*.png|live-host.log|live3.log) continue ;; esac
    if [[ -n "$gate" && $1 == studio && $item == *-*.png ]]; then continue; fi
    rm -rf -- "$item"
  done
}

xcodebuild -version
build_release() {
  echo "Building $1 for $2"
  bunla_xcode_product "$1" -configuration Release \
    -destination "$2" -derivedDataPath "$scratch/build" SWIFT_TREAT_WARNINGS_AS_ERRORS=YES
}
if [[ -z "$gate" ]]; then
  build_release Bunla "platform=macOS,arch=arm64"
  if [[ "${1:-}" == --with-ios ]]; then
    build_release BunlaMobile "generic/platform=iOS Simulator"
  fi
  rm -rf -- "$scratch/build"/{Build/Intermediates.noindex,SDKExplicitPrecompiledModules,SDKStatCaches.noindex,ModuleCache.noindex,Build/Products/Release-iphonesimulator}
  app="$scratch/build/Build/Products/Release/Bunla.app"
fi
bash Tests/mac-resource-seal.sh "$app"
binary="$app/Contents/MacOS/Bunla"
echo "Checking Mac update feeds, integrity and rollback"
DEST="$scratch/updates" bash Tests/mac-updates.sh
retire updates
echo "Checking Strudel examples, CLI conversions and invalid input"
python3 -I Tests/StrudelCheck.py "$binary"
echo "Checking the capability map, rejected requests and matched-level comparisons"
python3 -I Tests/CapabilityCheck.py "$binary"
echo "Running CLI stress tests"
python3 -I Tests/Stress3.py "$binary" "${report:-$scratch/stress.json}"

echo "Checking simulated input, MIDI, MusicXML and notation"
DEST="$scratch/modules" bash Tests/check-modules.sh
retire modules
echo "Checking offline audio rendering"
DEST="$scratch/render" bash Tests/render3.sh
retire render
if [[ -n "$gate" ]]; then
  echo "Building the shared debug test executable"
  DEST="$scratch/suite-build" bash Tests/build-debug-suites.sh
  export BUNLA_SUITE_BUILD="$scratch/suite-build"
fi
echo "Checking proposals, undo, routing permissions, recovery and playback loops"
DEST="$scratch/ideas" bash Tests/ideas3.sh --lessons
retire ideas
echo "Checking editor transactions and recovery"
DEST="$scratch/editor" bash Tests/editor.sh
retire editor
DEST="$scratch/recovery" bash Tests/recovery.sh
retire recovery

# Each IPC client needs its matching test host and fixtures. Never attach to a user's app.
echo "Checking the performance desk, keyboard ranges, scripts and live control"
DEST="$scratch/stage" bash Tests/run.sh --callback
DEST="$scratch/stage" BANDROOM_BIN="$binary" bash Tests/live.sh
retire stage
echo "Checking Studio transactions and live control"
if [[ -n "$gate" ]]; then
  # --themes includes the normal Studio suite. Keep check3 for the IPC test.
  DEST="$scratch/studio" bash Tests/studio3.sh --themes | tee "$gate/themes.log"
else
  DEST="$scratch/studio" bash Tests/studio3.sh
fi
DEST="$scratch/studio" BANDROOM_BIN="$binary" bash Tests/live3.sh
retire studio
unset BUNLA_SUITE_BUILD
rm -rf -- "$scratch/suite-build"

echo "Checking 16 renders of one frozen Studio project"
"$binary" --cli studio --from demo --only project --out "$scratch/fixture"
DEST="$scratch/loop" bash Tests/loop3.sh "$scratch/fixture/project.json"
retire loop
echo "Checking polyphony, pedal chains and DSP stability"
DEST="$scratch/dsp" bash Tests/stress.sh | tee "$scratch/dsp.json"
retire dsp
rm -rf -- "$scratch/build"
bash Tests/current-api.sh "$@"
if [[ -n "$gate" ]]; then mv "$scratch/packages" "$gate/packages"; fi
echo "All Bunla Studio checks passed."
