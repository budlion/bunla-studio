#!/bin/bash
# SPDX-License-Identifier: Apache-2.0
# Starts one real app at a time in a logged-in macOS GUI session.
set -euo pipefail
[[ $# -ge 1 ]] || { echo "Usage: $0 DIRECTORY [set sketch remote review reel sessions]" >&2; exit 2; }
out=$(cd "$1" && pwd -P)
shift
if [[ $# == 0 ]]; then set -- set sketch remote review reel sessions; fi
for slug in "$@"; do
  case "$slug" in set|sketch|remote|review|reel|sessions) ;; *) exit 2;; esac
  title=$(echo "$slug" | awk '{print toupper(substr($0,1,1)) substr($0,2)}')
  app="$out/Bunla $title.app"
  info="$app/Contents/Info.plist"
  executable="$app/Contents/MacOS/Bunla $title"
  codesign --verify --strict "$app"
  [[ $(plutil -extract CFBundleIdentifier raw "$info") == "app.bunla-studio.$slug" ]]
  [[ $(plutil -extract CFBundleShortVersionString raw "$info") == "1.0.0" ]]
  [[ $(lipo -archs "$executable") == arm64 ]]
  [[ -s "$app/Contents/Resources/AppIcon.icns" ]]
  codesign --display --entitlements - --xml "$app" 2>/dev/null | python3 -c '
import plistlib, sys
entitlements = plistlib.loads(sys.stdin.buffer.read())
info = plistlib.load(open(sys.argv[1], "rb"))
capture = sys.argv[2] in ("remote", "sketch")
keys = {"app-sandbox", "network.client", "files.user-selected.read-write"}
if capture:
    keys.add("device.audio-input")
assert all(entitlements.get("com.apple.security." + k) is True for k in keys)
assert bool(entitlements.get("com.apple.security.device.audio-input")) == capture
assert bool(info.get("NSMicrophoneUsageDescription")) == capture
assert not entitlements.get("com.apple.security.device.camera")
assert not entitlements.get("com.apple.security.network.server")
' "$info" "$slug"
  "$executable" --bunla-self-check
done
