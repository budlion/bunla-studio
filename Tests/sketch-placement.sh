#!/bin/bash
# Synthetic WAV fixtures and an in-memory project. No I/O devices or application launch.
set -euo pipefail
source "$(dirname "$0")/support.sh"
compile_app_sources -Onone -j 6 Tests/SketchPlacement.swift -o "$d/sketch-placement"
cd "$d"
./sketch-placement
