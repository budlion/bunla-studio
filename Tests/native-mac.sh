#!/bin/bash
# Require a native build host. If supplied, inspect the app without running it.
set -euo pipefail
[[ $(uname -s) == Darwin && $(uname -m) == arm64 ]] || {
  echo 'Bunla requires a native Apple silicon Mac environment.' >&2
  exit 1
}
if [[ $# == 0 ]]; then exit 0; fi
[[ $# == 1 ]] || { echo "Usage: $0 [Bunla.app | Bunla Audio.app]" >&2; exit 2; }
contents=$1/Contents
plist="$contents/Info.plist"
identifier=$(plutil -extract CFBundleIdentifier raw -expect string "$plist")
case "$identifier" in
  studio.rebuilt.bandroom3) name="Bunla Studio"; audio=false ;;
  studio.rebuilt.bandroom3.audio) name="Bunla Audio"; audio=true ;;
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
[[ $(plutil -extract CFBundleExecutable raw -expect string "$plist") == Bunla && -x "$contents/MacOS/Bunla" ]] || {
  echo 'Expected an executable Contents/MacOS/Bunla' >&2
  exit 1
}
architectures=$(xcrun lipo -archs "$contents/MacOS/Bunla")
[[ "$architectures" == arm64 ]] || {
  echo "Expected only arm64, found $architectures" >&2
  exit 1
}
[[ $(plutil -extract LSRequiresNativeExecution raw -expect bool "$plist") == true ]] || {
  echo 'Missing native execution requirement' >&2
  exit 1
}
echo "$name verified (arm64 only, native execution required)."
