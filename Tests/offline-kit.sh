#!/bin/bash
# Stage the real allowlist on Linux or macOS. A link that works in a checkout
# can still point at a report that the offline download omits.
set -euo pipefail
unset CDPATH
cd "$(dirname "$0")/.."
root=$(mktemp -d "${TMPDIR:-/tmp}/bandroom-kit.XXXXXXXX")
trap 'rm -rf -- "$root"' EXIT
kit="$root/Offline guide"
bash scripts/stage-docs.sh "$kit"
python3 -I Tests/CanonSessions.py
for file in website/public/assets/{rabbit,audio}.png website/play/icon.png Tempo/Web/icon.png \
    docs/images/companions/suite-{en-picker-1280,zh-picker-1024}.png docs/{Studio-Workspaces,Set-Sketch}.md \
    Products/{README,使用说明,sketch/README}.md Products/screens/{Sketch,Sessions,Remote,Reel,Review}.png; do
  cmp "$file" "$kit/$file"
done
[[ ! -e "$kit/Products/StudioRemote.html" && ! -L "$kit/Products/StudioRemote.html" ]]
for file in Examples/Practice-room.bunla.json docs/Play-Performance-Design.md docs/images/{Play,Studio}-Pedalboard.png Play/Evidence/{keyboard,effects,library-mac,library-ipad}.png; do
  cmp "$file" "$kit/$file"
done
for file in docs/Validation-{Audio-Workflows,Capture-Recovery,Studio-Recipes}.md \
    docs/images/{Audio-Outputs,Audio-Priority,FX-Rig,Studio-Recipe-Practice,Studio-Recipe-Teaching,Studio-Recipe-Review}.png; do
  cmp "$file" "$kit/$file"
done
cmp docs/Repertoire.md "$kit/docs/Repertoire.md"
cmp docs/images/Bunla-Audio-Glass-Start.png "$kit/docs/images/Bunla-Audio-Glass-Start.png"
for file in website/public/assets/audio-overview.png Tests/fixtures/web-answer.json docs/images/{Rehearsal-Compare,Web-Part-Import,Audio-Rehearsal,Audio-Recording-Time,Audio-Share-Limit}.png; do
  cmp "$file" "$kit/$file"
done
grep -Fq '(../Tests/fixtures/web-answer.json)' "$kit/docs/Validation-Web-Part-Import.md"
for file in docs/Family-Music.md docs/pdf/Family-Music{,-zh-CN}.pdf docs/images/Web-Studio-{en,zh}.png docs/images/Bunla-Studio.png docs/pdf/Bunla-Studio-Guide-{en,zh-CN}.pdf Examples/Canon-{Jiangyue,Twin,Classical,Pipa}.json Examples/{CanonSessions,ThreeViolins}.js docs/audio/{Jiangyue,Twin,Classical}.mp3 docs/images/{Jiangyue,Twin,Classical}.webp; do
  cmp "$file" "$kit/$file"
done
report=Validation-Studio-3.2.md
cmp "docs/$report" "$kit/docs/$report"
grep -Fq "($report)" "$kit/docs/Verification.md"
[[ ! -e "$kit/bunla-studio/scripts/runtime-path" ]]
mv "$kit/docs/$report" "$root/omitted.md"
if python3 -I scripts/check-bundle.py "$kit" > "$root/missing.log" 2>&1; then
  echo "Missing offline validation report was accepted" >&2
  exit 1
fi
grep -Fq "docs/Verification.md missing offline target — $report" "$root/missing.log"
echo "Offline report present, linked and required. No local runtime path."
