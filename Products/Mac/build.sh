#!/bin/bash
# SPDX-License-Identifier: Apache-2.0
# Produce ad hoc local apps only. Developer ID and notarization are separate steps.
set -euo pipefail
[[ $# -ge 1 && ! -e "$1" && ! -L "$1" ]] || {
  echo "Usage: $0 NEW_DIRECTORY [set sketch remote review reel sessions]" >&2
  exit 2
}
mkdir -p "$1"
out=$(cd "$1" && pwd -P)
shift
cd "$(dirname "$0")/../.."
if [[ $# == 0 ]]; then set -- set sketch remote review reel sessions; fi
for slug in "$@"; do
  case "$slug" in set|sketch|remote|review|reel|sessions) ;; *) exit 2;; esac
done
stage=$(mktemp -d "${TMPDIR:-/tmp}/BunlaCompanions.XXXXXXXX")
trap 'rm -rf -- "$stage"' EXIT
for path in "$stage" "$out"; do
  [[ $(df -kP "$path" | awk 'NR==2 {print $4}') -gt 10747904 ]] || {
    echo "Build paused to keep 10 GiB available" >&2
    exit 1
  }
done
python3 Products/build.py "$stage/pages" "$@"
mac=Products/Mac
xcrun swiftc -target arm64-apple-macos14.0 -module-cache-path "$stage/modules" \
  -O -whole-module-optimization -warnings-as-errors -parse-as-library \
  "$mac/Companion.swift" "$mac/LaunchCheck.swift" -o "$stage/Companion"

for slug in "$@"; do
  title=$(echo "$slug" | awk '{print toupper(substr($0,1,1)) substr($0,2)}')
  app="$out/Bunla $title.app"
  resources="$app/Contents/Resources"
  info="$app/Contents/Info.plist"
  mkdir "$app"
  mkdir -p "$resources" "$app/Contents/MacOS"
  cp "$stage/Companion" "$app/Contents/MacOS/Bunla $title"
  cp "$stage/pages/$title.html" "$resources/index.html"
  cp "$mac/PrivacyInfo.xcprivacy" LICENSE NOTICE THIRD_PARTY_NOTICES.md "$resources/"
  sed -e "s/@TITLE@/$title/g" -e "s/@SLUG@/$slug/g" "$mac/Info.plist" > "$info"
  policy="$mac/Standard.entitlements"
  if [[ $slug == sketch || $slug == remote ]]; then
    policy="$mac/Capture.entitlements"
    plutil -insert NSMicrophoneUsageDescription -string "Bunla $title records audio on this Mac when you start a take." "$info"
    mkdir -p "$resources/zh-Hans.lproj"
    echo "\"NSMicrophoneUsageDescription\" = \"Bunla $title 仅在你开启录音后使用麦克风，录音保留在这台 Mac 上。\";" > "$resources/zh-Hans.lproj/InfoPlist.strings"
    if [[ $slug == remote ]]; then
      plutil -insert NSLocalNetworkUsageDescription -string "Pair with a controller you choose on the local network." "$info"
      echo '"NSLocalNetworkUsageDescription" = "通过局域网配对你选择的遥控设备。";' >> "$resources/zh-Hans.lproj/InfoPlist.strings"
    fi
  fi
  iconset="$stage/$slug.iconset"
  mkdir "$iconset"
  for size in 16 32 128 256 512; do
    for scale in 1 2; do
      pixels=$((size*scale))
      suffix=""
      if [[ $scale == 2 ]]; then suffix="@2x"; fi
      sips -s format png -z "$pixels" "$pixels" "website/public/assets/night/$slug.webp" \
        --out "$iconset/icon_${size}x${size}${suffix}.png" >/dev/null
    done
  done
  iconutil -c icns "$iconset" -o "$resources/AppIcon.icns"
  plutil -lint "$info"
  codesign --force --sign - --options runtime --entitlements "$policy" "$app"
  codesign --verify --strict "$app"
  echo "Created $app ($policy)"
done
