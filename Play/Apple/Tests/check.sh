#!/bin/bash
set -euo pipefail

cd "$(dirname "$0")/.."
if [[ ! -s ../Bundle/index.html ]]; then
  echo "Missing Play/Bundle/index.html. Run python3 Play/package.py at the repository root." >&2
  exit 1
fi

work=$(mktemp -d "${TMPDIR:-/tmp}/BunlaPlay.XXXXXXXX")
echo "Working directory: $work"
if [[ "${KEEP_PRODUCTS:-0}" != 1 ]]; then
  trap 'rm -rf -- "${work:?}"' EXIT
fi
mkdir -p "$work/Play/Apple" "$work/Sources"
cp ../../Sources/ScoreRecognition3.swift "$work/Sources/"
cp -R Sources Tests Assets.xcassets PrivacyInfo.xcprivacy DeveloperID.entitlements project.yml "$work/Play/Apple/"
cp -R ../Bundle "$work/Play/"
cd "$work/Play/Apple"

# Compile the small native fixtures and the same offscreen host used in the app.
compileCheck() {
  swiftc -parse-as-library -warnings-as-errors -module-cache-path "$work/Modules" "$@"
}
compileCheck Sources/Bridge.swift Tests/BridgeChecks.swift -o "$work/bridge"
"$work/bridge"
compileCheck Sources/{Bridge,PlayMIDI,WebCoordinator}.swift ../../Sources/ScoreRecognition3.swift Tests/HostChecks.swift -o "$work/Play/host"
"$work/Play/host"
compileCheck Sources/{Bridge,PlayMIDI,WebCoordinator}.swift ../../Sources/ScoreRecognition3.swift Tests/TransferTests.swift -o "$work/Play/transfer"
"$work/Play/transfer"

# A bare test executable cannot catch a WebKit process denied by the Mac sandbox.
# Use a dedicated test container, never the installed app's practice store.
probe="$work/HostChecks.app"
mkdir -p "$probe/Contents/MacOS" "$probe/Contents/Resources"
cp "$work/Play/host" "$probe/Contents/MacOS/HostChecks"
cp -R "$work/Play/Bundle" "$probe/Contents/Resources/"
python3 - "$probe/Contents/Info.plist" <<'PY'
import plistlib, sys
with open(sys.argv[1], "wb") as output:
    plistlib.dump(dict(CFBundleExecutable="HostChecks", CFBundlePackageType="APPL",
                       CFBundleIdentifier="app.bunla-studio.play.hostchecks", LSUIElement=True), output)
PY
codesign --force --sign - --options runtime --entitlements DeveloperID.entitlements "$probe"
codesign --verify --strict "$probe"
python3 - "$probe/Contents/MacOS/HostChecks" <<'PY'
import subprocess, sys
subprocess.run([sys.argv[1], "--sandbox-store"], check=True, timeout=30)
PY

xcodegen generate
buildApp() {
  local scheme="$1" destination="$2"
  xcodebuild -quiet -project BunlaPlay.xcodeproj -scheme "$scheme" -configuration Debug \
    -destination "$destination" -derivedDataPath "$work/Build" \
    CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO build
}
buildApp BunlaPlayMac 'generic/platform=macOS'
buildApp BunlaPlayMobile 'generic/platform=iOS Simulator'

mac="$work/Build/Build/Products/Debug/Bunla Play.app/Contents"
mobile="$work/Build/Build/Products/Debug-iphonesimulator/Bunla Play.app"
python3 Tests/check-products.py "$mac" "$mobile"
for asset in index.html LICENSE NOTICE.txt FluidR3-License.txt; do
  [[ -s "$work/Play/Bundle/$asset" ]]
  cmp "$work/Play/Bundle/$asset" "$mac/Resources/Bundle/$asset"
  cmp "$work/Play/Bundle/$asset" "$mobile/Bundle/$asset"
done
[[ "$(xcrun lipo -archs "$mac/MacOS/Bunla Play")" == arm64 ]]
[[ "$(plutil -extract LSMinimumSystemVersion raw "$mac/Info.plist")" == 14.0 ]]
[[ "$(plutil -extract MinimumOSVersion raw "$mobile/Info.plist")" == 17.0 ]]
[[ "$(plutil -extract UIDeviceFamily json -o - "$mobile/Info.plist")" == '[1,2]' ]]
echo "PASS unsigned macOS arm64 and iOS Simulator builds, platform targets, offline bundles and licenses"
