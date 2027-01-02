#!/bin/bash
# Repackage a trusted, unsigned Mac release built with the BunlaAudioOnly entry.
# No launch, signing, sample banks or changes to the source bundle.
set -euo pipefail
unset CDPATH
if [[ $# != 2 || -z $1 || -z $2 ]]; then
  echo "Usage: bash scripts/audio-companion.sh SOURCE_BUNLA_APP DESTINATION_AUDIO_APP" >&2
  exit 2
fi
repo=$(cd "$(dirname "$0")/.." && pwd -P)
python3 -I - "$repo" "$1" "$2" <<'PY'
import os
from pathlib import Path
import plistlib
import shutil
import subprocess
import sys
import tempfile

repo, source, target = map(Path, sys.argv[1:])
if source.suffix != ".app" or target.suffix != ".app":
    sys.exit("Both paths must end in .app")
if target.exists() or target.is_symlink():
    sys.exit(f"Destination already exists: {target}")
source = source.resolve(strict=True)
target = target.parent.resolve() / target.name
if source in target.parents:
    sys.exit("Choose a destination outside the source app")

contents = source / "Contents"
resources = contents / "Resources"
binary = contents / "MacOS/Bunla"
info = contents / "Info.plist"
for item in (contents, resources, binary.parent, binary, info):
    if item.is_symlink() or not item.exists():
        sys.exit(f"Missing or linked bundle component: {item}")
if not binary.is_file() or not os.access(binary, os.X_OK):
    sys.exit("Expected an executable Contents/MacOS/Bunla")
if (contents / "_CodeSignature").exists() or (binary.parent / "Bunla.debug.dylib").exists():
    sys.exit("Use an unsigned Release build without a debug loader")

meta = plistlib.loads(info.read_bytes())
if (meta.get("CFBundleIdentifier") != "studio.rebuilt.bandroom3"
        or meta.get("CFBundleExecutable") != "Bunla"
        or meta.get("CFBundlePackageType") != "APPL"):
    sys.exit("Expected the Bunla Studio Mac app bundle")
subprocess.run(["bash", repo / "Tests/native-mac.sh", source], check=True)
icons = [p for p in resources.iterdir() if p.name == "Assets.car" or p.suffix == ".icns"]
if not icons or any(p.is_symlink() or not p.is_file() or not p.stat().st_size for p in icons):
    sys.exit("Expected regular, nonempty Mac icon resources")
icon = meta.get("CFBundleIconFile")
if icon and not any(p.name == icon or p.name == f"{icon}.icns" for p in icons):
    sys.exit("The declared app icon is missing")
meta.update(BunlaAudioOnly=True, CFBundleIdentifier="studio.rebuilt.bandroom3.audio",
            NSAppleEventsUsageDescription="按你的操作控制 Spotify 或「音乐」的播放、暂停与切歌，并显示播放状态。Control playback and show the play state of Spotify or Music when you use its controls.",
            CFBundleName="Bunla Audio", CFBundleDisplayName="Bunla Audio",
            CFBundleIconFile="BunlaAudio.icns")
# Leaving the Studio asset name here lets Finder select the wrong icon.
for key in ("CFBundleIconName", "CFBundleIcons", "CFBundleIcons~ipad"):
    meta.pop(key, None)

# Stage on the destination volume. Reserve the final name exclusively only after
# all copies and checks succeed, including when another build wins the race.
target.parent.mkdir(parents=True, exist_ok=True)
with tempfile.TemporaryDirectory(prefix=".bunla-audio-", dir=target.parent) as tmp:
    staged = Path(tmp) / "Contents"
    (staged / "MacOS").mkdir(parents=True)
    (staged / "Resources").mkdir()
    shutil.copy(binary, staged / "MacOS/Bunla")
    iconset = Path(tmp) / "BunlaAudio.iconset"
    iconset.mkdir()
    subprocess.run(["xcrun", "swift", "-module-cache-path", Path(tmp) / "module-cache",
                    repo / "scripts/audio-icon.swift", iconset], check=True)
    subprocess.run(["iconutil", "-c", "icns", "-o",
                    staged / "Resources/BunlaAudio.icns", iconset], check=True)
    (staged / "Info.plist").write_bytes(plistlib.dumps(meta, fmt=plistlib.FMT_BINARY))
    subprocess.run(["bash", repo / "Tests/native-mac.sh", tmp], check=True)
    target.mkdir()
    try:
        staged.rename(target / "Contents")
    except OSError:
        target.rmdir()
        raise
print(f"Created unsigned Bunla Audio at {target}")
PY
