#!/bin/bash
set -euo pipefail
source "$(dirname "$0")/support.sh"
cp Tests/example.js "$d/"
compile_app_test -O -whole-module-optimization Tests/Check.swift -o "$d/check"
cd "$d"
if [[ "${1:-}" == --callback ]]; then
  # A stalled audio service must fail the gate and leave a useful report.
  python3 -c '
import subprocess, sys
try:
    result = subprocess.run(sys.argv[1:], timeout=180)
except subprocess.TimeoutExpired:
    sys.exit("Stage audio callback tests exceeded 180 seconds. Check Core Audio and retry the gate.")
sys.exit(result.returncode)
' ./check "$@"
else
  ./check "$@"
fi
