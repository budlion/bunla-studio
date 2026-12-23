#!/bin/bash
set -euo pipefail
source "$(dirname "$0")/support.sh"
prepare_debug_suite check3
ditto Icons.xcassets "$d/Icons.xcassets"
cd "$d"
./check3 "$@"
