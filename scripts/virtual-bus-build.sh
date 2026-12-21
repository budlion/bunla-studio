#!/bin/bash
# Build only. Keep the HAL plug-in out of both the app and the system directory.
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ $(uname -sm) != "Darwin arm64" || $# != 1 || "$1" != /*/BunlaVirtualBus.driver ]]; then
  echo "Usage on Apple silicon: bash scripts/virtual-bus-build.sh /absolute/path/BunlaVirtualBus.driver" >&2
  exit 2
fi
parent=$(cd "$(dirname "$1")" && pwd -P)
case "$parent/" in
  /Library/Audio/*|/System/*|*/Library/Audio/Plug-Ins/*) echo "Choose a private staging folder." >&2; exit 2 ;;
esac
scratch=$(mktemp -d "$parent/.bunla-build.XXXXXXXX")
trap 'rm -rf -- "$scratch"' EXIT
bundle="$scratch/BunlaVirtualBus.driver"
mkdir -p "$bundle/Contents/MacOS"
cp AudioDriver/Info.plist "$bundle/Contents/Info.plist"
plutil -lint "$bundle/Contents/Info.plist"
xcrun clang -std=c11 -O2 -Wall -Wextra -Werror -arch arm64 -mmacosx-version-min=14.0 \
  -bundle -fvisibility=hidden -framework CoreFoundation AudioDriver/BunlaVirtualBus.c \
  -o "$bundle/Contents/MacOS/BunlaVirtualBus"
codesign --force --sign - --timestamp=none "$bundle"
codesign --verify --strict "$bundle"
mkdir "$1"
mv "$bundle/Contents" "$1/"
echo "Built local developer preview in $1"
