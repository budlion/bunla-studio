#!/bin/bash
set -euo pipefail
source "$(dirname "$0")/support.sh"
prepare_debug_suite ideas
cd "$d"
BANDROOM_SOCKET_DIR=$(mktemp -d /private/tmp/bandroom-ideas.XXXXXXXX)
export BANDROOM_SOCKET_DIR
trap 'rm -rf -- "$BANDROOM_SOCKET_DIR"; if [[ -z "${DEST:-}" ]]; then rm -rf -- "$d"; fi' EXIT
./ideas "$@"
