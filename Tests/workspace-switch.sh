#!/bin/bash
# Run in a logged-in macOS session. Use the real app scene with an isolated home.
set -euo pipefail
source "$(dirname "$0")/support.sh"
sed 's/Root3(s: studio).frame/Root3(s: studio).onAppear { DispatchQueue.main.async { SwitchCheck.inspect(studio) } }.frame/' \
  Sources/App.swift > "$d/Entry.swift"
grep -q 'SwitchCheck.inspect' "$d/Entry.swift"
if [[ ${1:-} == --panels ]]; then
  flags=(-O -D PANEL_MOTION_CHECK Tests/PanelMotionCheck.swift)
  expected="PASS Panel changes leave project intact"
else
  flags=(-Onone)
  expected="PASS Menu hands off from performance to the requested editor"
fi
compile_app_test "${flags[@]}" -j 5 "$d/Entry.swift" Tests/WorkspaceSwitch.swift -o "$d/switch-check"
# Launch Services grants foreground activation to a real application bundle.
# A command-line process calling activate() cannot assume key-window focus.
bundle="$d/WorkspaceCheck.app"
mkdir -p "$bundle/Contents/MacOS" "$bundle/Contents/Resources"
cp "$d/switch-check" "$bundle/Contents/MacOS/WorkspaceCheck"
cp Art/* "$bundle/Contents/Resources/"
cat > "$bundle/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
  <key>CFBundleIdentifier</key><string>studio.rebuilt.bandroom.workspace-test</string>
  <key>CFBundleExecutable</key><string>WorkspaceCheck</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>LSRequiresNativeExecution</key><true/>
</dict></plist>
PLIST
: >"$d/observations.log"
: >"$d/diagnostics.log"
python3 -c 'import subprocess,sys; sys.exit(subprocess.run(sys.argv[1:], timeout=100).returncode)' \
  open -n -W --env HOME="$HOME" --env CFFIXED_USER_HOME="$CFFIXED_USER_HOME" \
  --env TMPDIR="$TMPDIR" --env BANDROOM_PANEL_OUTPUT="$d/tmp" --stdout "$d/observations.log" --stderr "$d/diagnostics.log" "$bundle"
cat "$d/observations.log"
if ! grep -Fxq "$expected" "$d/observations.log"; then
  cat "$d/diagnostics.log" >&2
  exit 1
fi
