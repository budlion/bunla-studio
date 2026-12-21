# Timed effects in Web Studio

21 December 2026 · Apple silicon macOS · Node 26 · Chromium 159. Use **Project → Canon in D · Four guitar sounds** or open [the eight-bar study](https://bunla-studio.app/studio/?lang=en&scenes=1) in a fresh profile. Existing drafts take priority. The project keeps four tracks and 184 notes. The lead switches from nylon strings to a muted guitar, crunch and a parallel rig at beats 8, 16 and 24. Room A changes at 16 and 24. Leave Room B alone and listen for the shared space.

## Regression cases

The browser checks are in the website workflow. Run commands from `website/` after `npm ci --ignore-scripts` and `python3 sync.py --fixture`. For local work that changes files under Studio, regenerate the worker with `python3 scripts/offline.py build` before staging.

| Case | Check | Expected result |
| --- | --- | --- |
| SCN-01 | `node --test checks/*.test.mjs checks/score.mjs` | Sorted and unique cues survive Web and v3 round trips. Bad links, positions, budgets and shapes are rejected. Shrinking a project removes scenes on or beyond the new end. |
| SCN-02 | `node checks/scene-engine.mjs` | Switching on a block boundary or within a block changes the intended sample. Seek and loop restore the correct rig, source and Room A. Solo bar previews keep local automation and end at the next downbeat. |
| SCN-03 | `node checks/studio.cjs` runs `checks/scenes.cjs` | Bypassing a later scene leaves earlier samples intact and changes the affected passage. Undo restores the original stereo WAV. Add at bar 4, beat 2.25, jump, remove, undo and redo. Edit and replace a room without changing the base hall. Reload offline and shorten to six bars, then undo. |
| SCN-04 | `node checks/offline.cjs --html out/downloads/Bunla-Studio-Web.html` | Without a network, open the project copy and jump to the fifth bar from Rooms and the seventh from FX. |
| SCN-05 | From the repository root, set `BUNLA_BIN` to the packaged Mac executable and run `node Tests/web-mixer-native.mjs --scenes` | Native loading, rendering and re-import preserve the study, including all five cues, sidechain, seven lanes, graphs and gain values. |

## Measurements and limits

- The Apple silicon CLI rendered a stereo 48 kHz, 24-bit WAV at −22.70 LUFS and −6.58 dBTP. The Web render is stereo 48 kHz, 16-bit PCM. Compare the project settings between renderers. Timbre, dynamics, room tails and PCM can differ.
- The stress case exercises 24 tracks with 512 insert changes each plus 512 Room A changes. The fixed WebAssembly heap is 72,351,744 bytes. Browser score data, compiled cue tables, the export worker and the WAV use additional memory. Projects still have an 8 MiB file limit.
- One run under parallel native builds exceeded a 128-frame quantum at the 99th percentile. Throughput and callback latency measure different things. A busy computer can still glitch during live playback. Hardware latency and physical tablets remain unmeasured.
- In short landscape, expand the timeline before changing the project length. Jumping from an effect restores the exact fractional beat. The expanded desk keeps the faders visible. The original test tried to use a hidden timeline button. The revised case explicitly returns to the timeline.
- The editor writes at sixteenth-note resolution and retains exact imported cue positions. A Room A scene changes that return. Convolution impulse responses, hardware routing, audio clips and Audio Units still require the original native project.
