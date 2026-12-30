# Bunla Tempo 1.0

Tempo is a standalone metronome. Open [the web app](https://bunla-studio.app/tempo/index.html) or read [the controls and privacy notes](../Tempo/README.md). The instrument faces share one transport. A circular drag changes tempo only. The separate start/stop control and TAP remain available across faces. The visual beat, quiet bars and trainer share the audio clock. The local journal measures practice time, never performance quality.

## Verification for #77

Base revision `96b87f065c0962d8290b402c88060bc7403e117b`. These are browser captures of the development interface, not photos of physical devices.

| Phone | Instrument picker |
| --- | --- |
| [402 × 874](../Tempo/Evidence/01-phone.png) | [402 × 874](../Tempo/Evidence/07-models.png) |

[Desktop controls](../Tempo/Evidence/08-mac.png)

Run from `Tempo/` on a Mac with Xcode, XcodeGen, Node, Chrome and the website Playwright dependency. Use a fresh scratch directory. No device, signing service or audio input is required.

```sh
work=$(mktemp -d)
export NODE_PATH="$PWD/../website/node_modules"
node Tools/build.cjs "$work/Tempo.html"
for t in model durability reconcile face; do node "Tests/$t.cjs" || exit 1; done
for t in layout windows locale; do node "Tests/$t.cjs" Web/index.html || exit 1; done
node Tests/hosted.cjs Web
LONG=1 node Tests/browser.cjs "$work/Tempo.html" "$work/screens"
clang -std=c11 -Wall -Wextra -Werror -IEngine Tests/clock.c Engine/TempoDSP.c -lm -o "$work/clock"
"$work/clock"
bash Apple/Checks/offline.sh "$work"
bash Apple/Checks/build.sh "$work"
```

The offline clock test covers 20,640 scheduled onsets at 44.1 and 48 kHz. The Apple bridge exercises 54 patterns at both rates. Browser checks include 144 layouts, swipes, cancel, preview, rest, two concurrent windows, an interrupted session, English, Chinese and the hosted content policy. Both release archives must pass `Apple/Checks/verify-archive.py` with the expected SDK, identifier, version and build. Archive checks do not measure speaker latency, Bluetooth, pedal hardware, screen locking or real calls. Repeat those on devices during TestFlight. Keep publication, Apple processing and beta availability separate in the release record.
