#!/bin/bash
set -euo pipefail
source "$(dirname "$0")/support.sh"
bash Tests/VirtualBusCheck.sh
"${swift_test[@]}" -module-cache-path "$d/cache" Sources/ExportFile3.swift Tests/ExportFileCheck.swift -o "$d/export-file"
"$d/export-file"
cp Tests/fixtures/web-answer.json Examples/Practice-room.bunla.json "$d/"
prepare_debug_suite editor
cd "$d"
./editor
