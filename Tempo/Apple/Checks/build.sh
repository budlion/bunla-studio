#!/bin/bash
# Reproducible development builds. No code signing, install or device access.
set -euo pipefail
cd "$(dirname "$0")/../.."
work="${1:?Supply a scratch directory for generated projects and DerivedData}"
mkdir -p "$work"
work="$(cd "$work" && pwd -P)"
test -s Web/index.html && test -s Engine/TempoDSP.c || exit 1
snapshot="$(mktemp -d "$work/host.XXXXXXXX")"
cp -R Apple Engine Assets.xcassets Web project.yml "$snapshot/"
cd "$snapshot"
node <<'JS'
const fs = require('node:fs')
const html = fs.readFileSync('Web/index.html','utf8')
for (const [, ref] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
    if (!/^[\w./-]+$/.test(ref) || !fs.existsSync('Web/' + ref))
        throw new Error('Expected local Web asset: ' + ref)
}
JS
xcodegen generate
build() {
    local scheme="$1" destination="$2" log="$work/$3.log"
    if ! xcodebuild -project BunlaTempo.xcodeproj -scheme "$scheme" \
        -configuration Debug -destination "$destination" -derivedDataPath "$work/Derived" \
        CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO COMPILER_INDEX_STORE_ENABLE=NO \
        ARCHS=arm64 ONLY_ACTIVE_ARCH=YES build >"$log" 2>&1; then
        tail -60 "$log"
        exit 1
    fi
    echo "PASS: $scheme $destination unsigned arm64 ($log)"
}
build TempoMac 'generic/platform=macOS' TempoMac
build TempoMobile 'generic/platform=iOS Simulator' TempoMobile
build TempoMobile 'generic/platform=iOS' TempoDevice
products="$work/Derived/Build/Products"
mac="$products/Debug/Bunla Tempo.app/Contents"
mobile="$products/Debug-iphonesimulator/Bunla Tempo.app"
diff -qr Web "$mac/Resources/Web"
diff -qr Web "$mobile/Web"
diff -qr Web "$products/Debug-iphoneos/Bunla Tempo.app/Web"
test "$(plutil -extract UIBackgroundModes.0 raw "$mobile/Info.plist")" = audio
test "$(plutil -extract UIApplicationSceneManifest.UIApplicationSupportsMultipleScenes raw "$mobile/Info.plist")" = false
for resources in "$mac/Resources" "$mobile" "$products/Debug-iphoneos/Bunla Tempo.app"; do
    plutil -lint "$resources/PrivacyInfo.xcprivacy" > /dev/null
    test -f "$resources/zh-Hans.lproj/InfoPlist.strings"
    test -f "$resources/en.lproj/InfoPlist.strings"
    test -s "$resources/Assets.car"
done
echo "PASS: bundled Web resources, privacy declarations, icons and mobile playback configuration"
