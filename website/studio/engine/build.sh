#!/bin/sh
# SPDX-License-Identifier: Apache-2.0
set -eu
if [ "$#" -eq 1 ]; then set -- "$(cd "$1" && pwd)"; fi
cd "$(dirname "$0")"
if [ "$#" -eq 1 ]; then python3 bank.py "$1"; fi

work=$(mktemp -d)
trap 'rm -f "$work/engine.o"; rmdir "$work"' EXIT
"${CC:-clang}" --target=wasm32-unknown-unknown -std=c11 -O3 -Wall -Wextra -Werror \
  -ffreestanding -fno-builtin -fvisibility=hidden -mbulk-memory -c engine.c -o "$work/engine.o"

if [ -n "${WASM_LD:-}" ]; then
  set -- "$WASM_LD"
elif command -v wasm-ld >/dev/null 2>&1; then
  set -- wasm-ld
else
  rustld="$HOME/.rustup/toolchains/stable-$(rustc -vV | awk '/^host:/ {print $2}')/lib/rustlib/$(rustc -vV | awk '/^host:/ {print $2}')/bin/rust-lld"
  set -- "$rustld" -flavor wasm
fi
"$@" --no-entry --export-dynamic --export-memory --strip-all "$work/engine.o" -o engine.wasm
chmod 644 engine.wasm
