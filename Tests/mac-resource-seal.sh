#!/bin/bash
# Test only a disposable copy. A matching CPU and a launchable executable
# were insufficient to catch the missing resource envelope in 3.2.0.
set -euo pipefail
unset CDPATH
check=$(cd "$(dirname "$0")" && pwd -P)/native-mac.sh
[[ $# == 1 && -d "$1/Contents" ]] || { echo "Expected Bunla.app" >&2; exit 2; }
bash "$check" --sealed "$1"
scratch=$(mktemp -d "${TMPDIR:-/tmp}/bunla-resource-check.XXXXXXXX")
trap 'rm -rf -- "$scratch"' EXIT
app="$scratch/Bunla.app"
ditto "$1" "$app"
bash "$check" --sealed "$app"
reject() {
  if bash "$check" --sealed "$app" > "$scratch/result" 2>&1; then
    echo "Bundle passed despite $1" >&2
    exit 1
  fi
  echo "PASS rejected $1"
}
resource="$app/Contents/Resources/0.png"
[[ -f "$resource" && ! -L "$resource" ]]
printf 'changed' >> "$resource"
reject "modified sealed artwork"
cp "$1/Contents/Resources/0.png" "$resource"
bash "$check" --sealed "$app"
mv "$app/Contents/_CodeSignature" "$scratch/signature"
reject "missing resource seal"
