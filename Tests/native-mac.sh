#!/bin/bash
# Require a native build host. If supplied, inspect the app without running it.
set -euo pipefail
[[ $(uname -s) == Darwin && $(uname -m) == arm64 ]] || {
  echo 'Bunla requires a native Apple silicon Mac environment.' >&2
  exit 1
}
if [[ $# == 0 ]]; then exit 0; fi
seal=false
if [[ $1 == --sealed ]]; then seal=true; shift; fi
[[ $# == 1 ]] || { echo "Usage: $0 [--sealed] [Bunla.app | Bunla Audio.app | Bunla Play.app | Bunla Tempo.app]" >&2; exit 2; }
contents=$1/Contents
plist="$contents/Info.plist"
identifier=$(plutil -extract CFBundleIdentifier raw -expect string "$plist")
executable=Bunla
case "$identifier" in
  studio.rebuilt.bandroom3) name="Bunla Studio"; audio=false ;;
  studio.rebuilt.bandroom3.audio) name="Bunla Audio"; audio=true ;;
  app.bunla-studio.tempo) name="Bunla Tempo"; executable="$name"; audio=false ;;
  app.bunla-studio.play) name="Bunla Play"; executable="$name"; audio=false ;;
  *) echo "Unexpected Bunla bundle identifier: $identifier" >&2; exit 1 ;;
esac
for key in CFBundleName CFBundleDisplayName; do
  [[ $(plutil -extract "$key" raw -expect string "$plist") == "$name" ]] || {
    echo "Expected $key to be $name" >&2
    exit 1
  }
done
if [[ $audio == true ]] || plutil -extract BunlaAudioOnly raw "$plist" >/dev/null 2>&1; then
  [[ $(plutil -extract BunlaAudioOnly raw -expect bool "$plist") == "$audio" ]] || {
    echo "Unexpected BunlaAudioOnly mode for $name" >&2
    exit 1
  }
fi
[[ $(plutil -extract CFBundleExecutable raw -expect string "$plist") == "$executable" && -x "$contents/MacOS/$executable" ]] || {
  echo "Expected an executable Contents/MacOS/$executable" >&2
  exit 1
}
architectures=$(xcrun lipo -archs "$contents/MacOS/$executable")
[[ "$architectures" == arm64 ]] || {
  echo "Expected only arm64, found $architectures" >&2
  exit 1
}
[[ $(plutil -extract LSRequiresNativeExecution raw -expect bool "$plist") == true ]] || {
  echo 'Missing native execution requirement' >&2
  exit 1
}
if [[ $seal == true ]]; then
  # The arm64 linker signs the binary even when the bundle has no resource seal.
  # This verifies bundle integrity only. It does not establish publisher trust.
  [[ -s "$contents/_CodeSignature/CodeResources" ]] || {
    echo "Missing Mac app resource seal: $1" >&2
    exit 1
  }
  codesign --verify --strict --deep --verbose=2 "$1"
fi
echo "$name verified (arm64 only, native execution required)."
