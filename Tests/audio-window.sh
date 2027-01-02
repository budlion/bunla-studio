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
status=0
if [[ "${1:-}" == --channel-panels || "${1:-}" == --fusion ]]; then
  # Keep the fixture's actual process and its isolated environment together,
  # including for external build volumes where Launch Services may reject open.
  export BUNLA_WINDOW_OUTPUT="$d/tmp"
  python3 -c 'import subprocess,sys; sys.exit(subprocess.run(sys.argv[1:], timeout=65).returncode)' \
    "$bundle/Contents/MacOS/AudioWindowCheck" -ApplePersistenceIgnoreState YES "$1" \
    >"$d/observations.log" 2>"$d/diagnostics.log" || status=$?
  if [[ "$1" == --fusion ]]; then
    expected=("Four passive assignments, no sends" "Overview routes a single player to its selected DAC"
      "Compact player retains direct control")
  else
    expected=("Right wire selects its own pre-insert" "Stereo board opens without a main window"
      "Final dismissal does not start hidden capture")
  fi
else
  # Include the live Overview, language and shortcut cases in the UI time budget.
  python3 -c 'import subprocess,sys; sys.exit(subprocess.run(sys.argv[1:], timeout=65).returncode)' \
    open -n -W --env HOME="$HOME" --env CFFIXED_USER_HOME="$CFFIXED_USER_HOME" \
    --env TMPDIR="$TMPDIR" --env BUNLA_WINDOW_OUTPUT="$d/tmp" \
    --stdout "$d/observations.log" --stderr "$d/diagnostics.log" "$bundle" --args -ApplePersistenceIgnoreState YES || status=$?
  expected=("Command-3 returns to Overview during recording" "Reopening restores the pending take")
fi
cat "$d/observations.log"
for observation in "${expected[@]}"; do
  grep -Fxq "PASS $observation" "$d/observations.log" || status=1
done
if (( status != 0 )); then
  cat "$d/diagnostics.log" >&2
  exit 1
fi
