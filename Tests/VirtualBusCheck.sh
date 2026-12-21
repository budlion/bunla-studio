#!/bin/bash
# Exercise a private copy of the plug-in without installing it or opening a device.
set -euo pipefail
cd "$(dirname "$0")/.."
scratch=$(mktemp -d "${TMPDIR:-/tmp}/bunla-bus-check.XXXXXXXX")
trap 'rm -rf -- "$scratch"' EXIT
bundle="$scratch/BunlaVirtualBus.driver"
bash scripts/virtual-bus-build.sh "$bundle"
xcrun clang -std=c11 -O2 -Wall -Wextra -Werror -arch arm64 -mmacosx-version-min=14.0 \
  Tests/VirtualBusHost.c -o "$scratch/fixture" -framework CoreFoundation
"$scratch/fixture" send | "$scratch/fixture" host "$bundle" | "$scratch/fixture" receive
