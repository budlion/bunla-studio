#!/bin/bash
# Sourced by the standalone test runners. An explicit DEST keeps artifacts
# for inspection or a subsequent live test. Otherwise clean up on exit.
if [[ -n "${DEST:-}" ]]; then
  mkdir -p "$DEST"
  d=$(cd "$DEST" && pwd -P)
else
  d=$(cd "${TMPDIR:-/tmp}" && mktemp -d "$PWD/bandroom-tests.XXXXXXXX")
  trap 'rm -rf -- "$d"' EXIT
fi
cd "$(dirname "${BASH_SOURCE[0]}")/.."
bash Tests/native-mac.sh
export HOME="$d/home" CFFIXED_USER_HOME="$d/home" TMPDIR="$d/tmp/"
swift_test=(xcrun swiftc -swift-version 5 -target arm64-apple-macosx14.0 -D BANDROOM_TESTING)
mkdir -p "$HOME/Library/Preferences" "$TMPDIR"

engine=(Sources/{Song,Routing,Guitar,Hall,Catalog,Arrangements,Audio,HallDSP,Ensemble,FXPreset3,FXGraph3,FXGraphDSP3,FXColor3,FXTime3,Opus,ProjectData3,Master3,Render3,Library3,Plugins3,AUSource3}.swift)
compile_app_sources() {
  local files=() file
  for file in Sources/*.swift; do
    if [[ "$file" != Sources/App.swift ]]; then files+=("$file"); fi
  done
  "${swift_test[@]}" -module-cache-path "$d/cache" "${files[@]}" "$@"
}

compile_app_test() {
  cp Art/* "$d/"
  compile_app_sources "$@"
}

# The same fixture list drives the standalone and grouped builds. Keep the
# optimized Stage host and the Launch Services window host separate.
compile_debug_host() {
  local output=$1 suite inputs=()
  shift
  if (( $# > 1 )); then
    inputs=(-D BUNLA_DEBUG_SUITES Tests/DebugSuites.swift)
  fi
  for suite in "$@"; do
    case "$suite" in
      ideas) inputs+=(Tests/{IdeasCheck,PluginCheck,LearningCheck,FirstPieceCheck}.swift) ;;
      editor)
        inputs+=(Tests/{EditorCheck,InstrumentBoardCheck3,PartImportCheck,PlaybackRackCheck,PlayerTransportCheck3,AppOutputsCheck3,FXGraphCheck3,FXGraphDSPCheck3,FXPlaybackCheck3,AppPlaybackCheck3,PlaybackBusIntegration3,SystemVolumeCheck3}.swift
          Tests/{LoopRoutingCheck3,AppAudioCheck3,LoopHardwareCheck3,UnifiedAudioCheck3,OutputDevicesCheck3,M4RoutingCheck,LoopMixerCheck3,SendFXCheck3}.swift
          Tests/{AudioScoreCheck3,TranscriptionCheck,TransportCheck,ArchitectureCheck,CommandHistoryCheck}.swift
          Tests/{StageHistoryCheck,NativeCodeCheck,LinkedPatternCheck,StrudelDraftCheck}.swift) ;;
      recovery) inputs+=(Tests/RecoveryCheck.swift) ;;
      check3) inputs+=(Tests/{StudioCheck,StringCheck}.swift) ;;
      *) echo "Unknown debug suite: $suite" >&2; return 2 ;;
    esac
  done
  compile_app_sources -Onone -j 6 "${inputs[@]}" -o "$output"
}

prepare_debug_suite() {
  local suite=$1 build=${BUNLA_SUITE_BUILD:-}
  cp Art/* "$d/"
  if [[ -z "$build" ]]; then
    compile_debug_host "$d/$suite" "$suite"
    return
  fi
  # Reuse only in the staged verification tree, never from an existing
  # checkout, another gate, or a previous standalone DEST.
  if [[ "$build" != /* || ! "$build" -ef ../suite-build || -L "$build" ||
        ! "$d/.." -ef .. || ! "$PWD" -ef ../tree || ! -f "$build/suites" ||
        ! -x "$build/suites" || -L "$build/suites" || -e "$d/$suite" || -L "$d/$suite" ]]; then
    echo "Expected a fresh debug host from this verification run." >&2
    return 1
  fi
  cp "$build/suites" "$d/$suite"
}

start_test_server() {
  # Keep the socket path short enough for sockaddr_un, even under a long TMPDIR.
  cd "$d"
  BANDROOM_SOCKET_DIR=$(mktemp -d /private/tmp/bandroom-live.XXXXXXXX)
  export BANDROOM_SOCKET_DIR
  "$1" "$2" >"$3" 2>&1 &
  server_pid=$!
  trap 'touch "$BANDROOM_SOCKET_DIR/stop"; wait "$server_pid" || true; rm -rf -- "$BANDROOM_SOCKET_DIR"' EXIT
  for i in {1..100}; do
    if [[ -S "$BANDROOM_SOCKET_DIR/live.sock" ]]; then return; fi
    if ! kill -0 "$server_pid" 2>/dev/null; then break; fi
    sleep 0.1
  done
  echo "Could not start the test server. See $d/$3." >&2
  exit 1
}
