#!/bin/bash
# Shared by the portable CI check and the archive builder. Only stage into a fresh folder.
set -euo pipefail
unset CDPATH
[[ $# -eq 1 && -n ${1:-} ]] || { echo "Usage: $0 NEW_DIRECTORY" >&2; exit 2; }
docs=$1
[[ $docs == /* ]] || docs="$PWD/$docs"
mkdir "$docs"
cd "$(dirname "$0")/.."
mkdir "$docs/Art"
cp LICENSE NOTICE THIRD_PARTY_NOTICES.md "$docs/"
cp Art/*.txt "$docs/Art/"
# Package only the documented files. In particular, omit any local runtime-path.
mkdir -p "$docs/docs"/{pdf,audio,images} "$docs/bunla-studio"/{agents,references,scripts} "$docs/Examples"
mkdir -p "$docs/website/studio"
cp website/studio/Formats.md "$docs/website/studio/"
cp README.md CONTRIBUTING.md RELEASE_NOTES.md "$docs/"
cp docs/Family-Music.md docs/Getting-Started.zh-CN.md docs/RELEASING.md "$docs/docs/"
cp docs/Interaction-Motion.md docs/Studio-Guide.md "$docs/docs/"
cp docs/{Architecture-3.2,Architecture-Review-2026-12-19,Engineering-Review,Verification,Validation-Web-Canons,Validation-Studio-3.2,Verification-2026-12-18,Strudel,Take-Transfer,Agent-Capabilities,Strudel-Live-Decision,MIDI-Clock,Validation-3.0.0}.md "$docs/docs/"
cp docs/pdf/Bandroom-Studio-Architecture-3.2.pdf docs/pdf/Bandroom-Engineering-Review-2026-12-18.pdf "$docs/docs/pdf/"
cp docs/pdf/Family-Music{,-zh-CN}.pdf docs/pdf/Bunla-Studio-Guide-{en,zh-CN}.pdf "$docs/docs/pdf/"
cp docs/{Audio-Routing-Review,Bunla-Audio,Validation-Bunla-Audio,Feature-Delivery,Canon-Sessions}.md "$docs/docs/"
cp docs/images/{Listening-Room.svg,Concert-Harp.webp,Guitar.webp} "$docs/docs/images/"
cp docs/images/{Bunla-Studio.png,Session.png,Jiangyue.webp,Twin.webp,Classical.webp} "$docs/docs/images/"
cp docs/pdf/Bandroom-Studio-{Architecture-zh-CN,Guide-en,Guide-zh-CN}.pdf "$docs/docs/pdf/"
cp docs/images/{Automation,BlueprintEN,Mixer,Stage,PianoHints,CandyPurple,CandyPink,CandyBlue,CandyGreen,Celadon,Mint,Rose,Sky}.png "$docs/docs/images/"
cp docs/images/{Audio-Routing-Preview,App-Mixer-Preview,App-Mixer-Effects,Bunla-Audio-Toolbar,Bunla-Audio-Mixer-Compact}.png "$docs/docs/images/"
cp docs/images/Bunla-Audio-Glass-Start.png "$docs/docs/images/"
cp docs/images/Web-Studio-{en,zh}.png "$docs/docs/images/"
cp docs/images/{Arrange,LargeKeys,GraphWorkspace}.png "$docs/docs/images/"
cp docs/audio/{Jiangyue,Twin,Classical}.mp3 "$docs/docs/audio/"
cp Examples/*.js Examples/*.strudel Examples/Canon-*.json Art/*.plugin.json "$docs/Examples/"
cp bunla-studio/SKILL.md "$docs/bunla-studio/"
cp bunla-studio/agents/openai.yaml "$docs/bunla-studio/agents/"
cp bunla-studio/references/*.{md,js} "$docs/bunla-studio/references/"
cp bunla-studio/scripts/bunla "$docs/bunla-studio/scripts/"
python3 -I scripts/check-bundle.py "$docs" --commit "$(git rev-parse HEAD)"
