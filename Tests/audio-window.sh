#!/bin/bash
# Run in a logged-in session with Launch Services so the test owns a real key window.
set -euo pipefail
source "$(dirname "$0")/support.sh"
bundle="$d/AudioWindowCheck.app"
mkdir -p "$bundle/Contents/MacOS"
compile_app_test -Onone -j 4 Tests/AudioWindowCheck.swift -o "$bundle/Contents/MacOS/AudioWindowCheck"
cat > "$bundle/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
  <key>CFBundleIdentifier</key><string>studio.rebuilt.bandroom.audio-window-check</string>
  <key>CFBundleExecutable</key><string>AudioWindowCheck</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>LSRequiresNativeExecution</key><true/>
</dict></plist>
PLIST
: >"$d/observations.log"
: >"$d/diagnostics.log"
# Include the live Overview, language and shortcut cases in the UI time budget.
status=0
python3 -c 'import subprocess,sys; sys.exit(subprocess.run(sys.argv[1:], timeout=65).returncode)' \
  open -n -W --env HOME="$HOME" --env CFFIXED_USER_HOME="$CFFIXED_USER_HOME" \
  --env TMPDIR="$TMPDIR" --env BUNLA_WINDOW_OUTPUT="$d/tmp" \
  --stdout "$d/observations.log" --stderr "$d/diagnostics.log" "$bundle" --args -ApplePersistenceIgnoreState YES || status=$?
cat "$d/observations.log"
if (( status != 0 )) ||
   ! grep -Fxq "PASS Command-3 returns to Overview during recording" "$d/observations.log" ||
   ! grep -Fxq "PASS Reopening restores the pending take" "$d/observations.log"; then
  cat "$d/diagnostics.log" >&2
  exit 1
fi
