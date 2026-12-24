# Mac pedalboard verification

Implementation tested at `30381e81acf0729fd91ef7477885b80b207858e8` against `80259f2ecf81b5588f1ca57a30d2e591f614bb8b`. The working source and tests matched the two isolated snapshots used for the final runs. See the [scope, design and native captures](FX-Graph.md) and the [user guide](Bunla-Audio.md#wire-a-parallel-effect). The captures show test setups.

| Check | Local result |
| --- | --- |
| macOS arm64 Debug | Shared Mac target built with signing disabled |
| `bash Tests/editor.sh` | 1,464 passing assertions across the full editor suite. Covers graph validation, both persistence paths, recording guards, rate changes, UI layout and existing editor behavior |
| `bash Tests/audio-window.sh` | 171 passing assertions on the native window with simulated devices and applications. Opened both graph entry points, inserted a parallel branch, applied it, toggled the switch, dragged Blend without moving the case and verified undo and recovery |
| DSP fixtures | Stereo identity, impulse responses, bounded processing, bypass and reset at 44.1, 48 and 192 kHz. Checked the previous send rack against its graph form at 48 kHz |
| Documentation | Repository links, documentation paths and PDF checks passed. English and Chinese Studio guides have 36 pages each. The portable kit includes the native rig image and verifies it byte for byte |
| Visual review | Original case geometry and live controls at 1380 × 614, parallel wiring at 1100 × 670 and the interactive return sheet at 1000 × 640 |

The repository workflow caught a missing image in the first offline kit. Adding the screenshot to the staging list and checking the copied file resolved the local reproduction. The kit passed with 419 local links checked.

The window test uncovered a popover-to-sheet focus race and an undo conflict. Opening on the next main turn, restricting the shortcuts to the focused editor and tracking host history fixed the observed failures. A control drag makes one undoable change.

No physical interface, live application, user recording or system setting was used for the window test. Listening on hardware, sustained load with many graphs and remote integration checks remain unverified. Structural changes can shorten an existing delay or reverb tail. This build does not migrate the Play instrument rack or Studio instrument tracks. No signing, distribution or installation was performed.
