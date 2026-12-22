#!/bin/bash
set -euo pipefail
source "$(dirname "$0")/support.sh"
mkdir -p "$d/Fixture/Bunla.app/Contents"
printf fixture > "$d/Fixture/Bunla.app/Contents/check"
mkdir -p "$d/Fixture/Bunla Audio.app/Contents"
printf audio > "$d/Fixture/Bunla Audio.app/Contents/check"
printf skip > "$d/Fixture/NOTICE"
ditto -c -k --keepParent --norsrc --noacl --noextattr "$d/Fixture" "$d/Fixture.zip"
"${swift_test[@]}" -warnings-as-errors -module-cache-path "$d/cache" \
  Sources/{MacUpdate3,MacInstall3,MacUpdates3}.swift Tests/MacUpdateCheck.swift -o "$d/update-check"
python3 -I Tests/MacUpdateHTTP.py "$d/update-check" "$d/Fixture.zip"
