#!/bin/bash
# Run the real orchestration with disposable leaves. Never invoke Xcode or the user's app.
set -euo pipefail
cd "$(dirname "$0")/.."
root=$(mktemp -d "${TMPDIR:-/tmp}/bunla-gate-fixture.XXXXXXXX")
trap 'rm -rf -- "$root"' EXIT
mkdir -p "$root"/{bin,repo/{scripts,Tests,AudioDriver,Examples,Art,Sources,Config,Icons.xcassets,Bunla.xcodeproj}}
cp scripts/{merge-gate,verify}.sh "$root/repo/scripts/"
cp Tests/theme-evidence.py "$root/repo/Tests/"
touch "$root/repo/Bunla.xcodeproj/project.pbxproj" "$root/repo/scripts/"{xcode-product,virtual-bus-build}.sh
export LOG="$root/calls" REAL_PYTHON="$(command -v python3)" TMPDIR="$root"
cat > "$root/stub" <<'STUB'
#!/bin/bash
set -eu
leaf=${0##*/}
echo "$leaf $*" >> "$LOG"
case "$leaf" in
  xcodebuild) [[ $1 == -version ]] || exit 91 ;;
  python3) if [[ $2 == Tests/theme-evidence.py ]]; then exec "$REAL_PYTHON" "$@"; fi ;;
  plutil) echo "$BANDROOM_GATE_VERSION" ;;
  package.sh)
    mkdir "$2"
    cd "$2"
    for suffix in macOS-arm64-unsigned iOS-Simulator-arm64-unsigned docs-and-skill; do
      folder="Bunla-Studio-$1-$suffix"
      mkdir -p "$folder/Bunla.app/Contents/MacOS"
      printf '#!/bin/bash\nexit 0\n' > "$folder/Bunla.app/Contents/MacOS/Bunla"
      chmod +x "$folder/Bunla.app/Contents/MacOS/Bunla"
      /usr/bin/zip -qr "$folder.zip" "$folder"
      rm -rf -- "$folder"
    done
    shasum -a 256 "./Bunla-Studio-$1-"{docs-and-skill,iOS-Simulator-arm64-unsigned,macOS-arm64-unsigned}.zip > SHA256SUMS
    if [[ $FAIL == extra ]]; then cp "$folder.zip" extra.zip; fi
    if [[ $FAIL == corrupt ]]; then echo damage >> "$folder.zip"; fi ;;
  build-debug-suites.sh) mkdir "$DEST"; touch "$DEST/suites" ;;
  ideas3.sh|editor.sh|recovery.sh|studio3.sh)
    [[ -f "$BUNLA_SUITE_BUILD/suites" ]]
    mkdir "$DEST"
    if [[ $leaf == studio3.sh ]]; then
      [[ $1 == --themes ]]
      "$REAL_PYTHON" -I - "$DEST" <<'PY'
from pathlib import Path
import os, runpy, struct, sys, zlib
frame = runpy.run_path("Tests/theme-evidence.py")
def chunk(kind, data):
    return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))

# A real 64 x 64 grayscale image. Each scanline begins with filter type zero.
png = (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", 64, 64, 8, 0, 0, 0, 0))
       + chunk(b"IDAT", zlib.compress(bytes(65 * 64))) + chunk(b"IEND", b""))
for name in frame["EXPECTED"]:
    image = png
    if name == "Side-Keys.png":
        if os.environ["FAIL"] == "missing":
            continue
        if os.environ["FAIL"] == "truncated":
            image = png[:24]
    (Path(sys.argv[1]) / name).write_bytes(image)
PY
    fi ;;
esac
if [[ $leaf == "$FAIL" ]]; then exit 97; fi
STUB
chmod +x "$root/stub"
for tool in xcodebuild python3 plutil; do cp "$root/stub" "$root/bin/$tool"; done
for file in Tests/*.sh; do cp "$root/stub" "$root/repo/$file"; done
cp "$root/stub" "$root/repo/scripts/package.sh"
cd "$root/repo"
export PATH="$root/bin:$PATH" BANDROOM_GATE_VERSION=3.3.0 BUNLA_SUITE_BUILD=/invalid
for FAIL in none corrupt missing truncated extra package.sh editor.sh studio3.sh; do
  export FAIL BANDROOM_GATE_DIR="$root/$FAIL"
  : > "$LOG"
  code=0
  bash scripts/merge-gate.sh HEAD > "$root/out" 2>&1 || code=$?
  results=("$BANDROOM_GATE_DIR"/bandroom-gate.*)
  if [[ $FAIL == none ]]; then
    if [[ $code != 0 ]]; then cat "$root/out"; exit "$code"; fi
    for leaf in package build-debug-suites ideas3 editor recovery studio3 live3; do
      [[ $(grep -c "^$leaf[.]sh " "$LOG") == 1 ]]
    done
    [[ -s "$results/packages/SHA256SUMS" && -s "$results/themes/Side-Keys.png" ]]
    grep -q 'current-api.sh --with-ios' "$LOG"
  else
    [[ $code != 0 && ! -e "$results/packages" ]]
    grep -q 'FAIL' "$results/Report.md"
    case "$FAIL" in
      corrupt) grep -q FAILED "$root/out" ;;
      missing) grep -q 'missing: Side-Keys.png' "$root/out" ;;
      truncated) grep -q 'truncated PNG: Side-Keys.png' "$root/out" ;;
      *.sh) [[ $code == 97 && "$(tail -1 "$LOG")" == "$FAIL "* ]] ;;
    esac
  fi
  echo "PASS gate fixture $FAIL"
done
