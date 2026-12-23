#!/bin/bash
# Build once per isolated verification run. Each runner keeps its own process,
# preferences, fixtures, temporary files and (where needed) live socket.
set -euo pipefail
[[ "${DEST:-}" == /* ]] || { echo "Set DEST to a new absolute directory." >&2; exit 2; }
mkdir "$DEST"
source "$(dirname "$0")/support.sh"
compile_debug_host "$d/suites" ideas editor recovery check3
