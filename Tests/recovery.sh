#!/bin/bash
# Uses only synthetic note events, an offline bounce and a private recovery folder.
set -euo pipefail
source "$(dirname "$0")/support.sh"
prepare_debug_suite recovery
cd "$d"
./recovery
