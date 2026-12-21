# Web mixer and effects verification

21 December 2026 · Web Studio mixer candidate · Apple silicon macOS · Chromium 159 · English and Simplified Chinese. The previous Web Studio had four strip controls and reduced imported rigs to a single drive setting. The acceptance project is **Project → Parallel Canon in D**. It has four parts and 184 notes.

## Reproduction and outcome

Run commands in website unless noted. Use a current Chromium with Playwright. Rebuild the cache manifest before staging both downloads. The release pipeline runs the screen and signal checks on the same site output.

| Case | What the check proves | Local result |
| --- | --- | --- |
| MIX-01 | `node --test checks/*.test.mjs checks/score.mjs` checks score bounds, cycles, seven automation lanes, two sends, native interchange, sidechain source remapping, MIDI saturation and meter reference tones. | 33 tests passed |
| MIX-02 | `node checks/fx-graph.cjs` patches by touch and drag, rejects a feedback loop and exercises A/B, gain, cable mute, pedal order, keyboard dials, preview cancellation, zoom and teardown. | Passed |
| MIX-03 | `node checks/automation.cjs` edits values and segments, draws one stroke, cancels another, verifies undo, zoom guards, bounds, touch and playhead feedback. | Passed |
| MIX-04 | `node checks/studio.cjs` loads the real app. The mixer, Stage and desk subtests check actual meters, mobile scrolling, two send returns, sidechain, master gain analysis, guitar routing, playback while patching, automation and restored drafts. | Passed |
| MIX-05 | `node checks/fx-engine.mjs` checks each of 13 effects, graph order, normalised summing, both rooms, ducking, sample-peak limiting, 250,000 knots, seeks, loops and offline/live waveform agreement. | Passed |
| MIX-06 | `node checks/offline.cjs --html out/downloads/Bunla-Studio-Web.html` exercises ZIP and cold standalone launches. Meter analysis and WAV rendering work with networking disabled. | Passed |
| MIX-07 | In the repository root set `BUNLA_BIN` to the extracted Mac executable and run `node Tests/web-mixer-native.mjs`. Preview 2 accepted the graph, all lanes, room pair, sidechain and master. Its resaved v3 project decoded to the original web mix. | Passed, 48 kHz stereo 24-bit, −24.25 LUFS, −8.16 dBTP |
| MIX-08 | Run `node checks/launch.cjs`, the design and full site checks. Open the homepage, mixer and blueprint, then a duet via both routes. Review the English and Chinese views. | Passed, 28 layout and help checks |
| MAC-09 | Run `bash Tests/editor.sh` with an isolated DEST. The mock update response takes 650 ms. Two fixed screenshot delays previously raced detached cache verification. Both language snapshots now wait for a terminal state, with a 10 s failure deadline. | Passed, unsigned offer remained manual |

The browser test compares exported PCM. Removing the parallel preset with one undo returned the exact dry bytes. Redo returned the exact processed bytes. Bypass matched the dry signal across the common duration. Drawing a pan curve changed the audio. The packaged Mac and browser use different renderers and tail lengths. Their waveforms are not expected to match each other.

## Small screens and WebKit

Run `python3 checks/webkit-mixer.py out` on macOS after staging the site. The runner uses a loopback server, temporary homes and a fresh WKWebView for each size. At 1280×840, 390×844, 320×667 and 844×390 it checked the parallel graph, bypass, undo, automation, mix analysis, Stage and a non-silent stereo WAV. Short landscape windows now open the console expanded, with a separate button to restore the timeline.

The Linux browser job exposed an overflow on the 390 px master strip. A −60.0 dB readout could expand the entire column. The grid now reserves space for the value, meters and scale. The browser case sets the gain to its lower limit in every compact layout. Local checks at 390 px found no excess width in either language with system UI, Helvetica, Courier, Arial Black and Verdana.

## Stress results

With `BUNLA_FX_REALTIME=1 node checks/fx-engine.mjs`, 24 tracks plus a monitor at 48 kHz, two rooms and a master used a fixed 72,024,064-byte WASM instance. Each render has its own instance. Values are from one local run and exclude device, OS and input latency.

| Load | Render throughput | 99th percentile for 128 frames |
| --- | ---: | ---: |
| Overdrive, amp, EQ, delay and reverb | 14.49× real time | 0.221 ms |
| Same chain plus seven automation lanes | 12.21× | 0.261 ms |
| Twelve delays per strip | 9.73× | 0.317 ms |
| Twelve reverbs per strip | 7.93× | 0.403 ms |

## Boundaries

- A/B comparisons live in the open editor. The selected rig is stored in the project. The [scene checks](Validation-Web-Scenes.md) cover subsequent timed room and pedal changes. Room impulse responses, Audio Units and captured audio need the native session.
- Mono inserts feed a stereo mix. The limiter follows sample peaks. The analysis worker estimates true peaks and gated loudness on the finished PCM16 WAV. Tail time is bounded at nine seconds.
- Keep Web JSON to preserve the independent Drive slider and implicit defaults. A native save can replace defaults or convert a single quick overdrive to a pedal. If a separate Drive adjustment is layered on a graph, a native save can drop that adjustment.
- Touch automation and MIDI fixtures cover event behavior. No physical tablet, controller, recording interface or end-to-end latency measurement was used.
