#!/bin/bash
set -euo pipefail
source "$(dirname "$0")/support.sh"
"${swift_test[@]}" -O -warnings-as-errors -module-cache-path "$d/cache" \
  Sources/IsolatedPlaybackBuffer3.swift Sources/PlaybackBus3.swift Tests/PlaybackBusCheck3.swift \
  -o "$d/playback-bus"
"$d/playback-bus"
