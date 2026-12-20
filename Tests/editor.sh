#!/bin/bash
set -euo pipefail
source "$(dirname "$0")/support.sh"
"${swift_test[@]}" -module-cache-path "$d/cache" Sources/ExportFile3.swift Tests/ExportFileCheck.swift -o "$d/export-file"
"$d/export-file"
compile_app_test -Onone -j 6 Tests/EditorCheck.swift Tests/{LoopRoutingCheck3,AppAudioCheck3,LoopHardwareCheck3,M4RoutingCheck,LoopMixerCheck3,AudioScoreCheck3,TranscriptionCheck,TransportCheck,ArchitectureCheck,CommandHistoryCheck,StageHistoryCheck,NativeCodeCheck,LinkedPatternCheck,StrudelDraftCheck}.swift -o "$d/editor"
cd "$d"
./editor
