# Web Studio scores and offline upgrades

21 December 2026 · Web build `4b3222420e21a9bda09f757a` · Apple silicon macOS, Node 26, Chrome 159 and WKWebView. The web build ID covers the runtime assets. The pull request and merge gate record the Git revision. Commands below run from `website/` after `npm ci --ignore-scripts` and `python3 sync.py --fixture`.

## Score checks

A fresh regular session previously opened a five-part, eight-bar exercise. The importer reduced a full arrangement to its initial tempo. The three bundled projects now match the published v3 inputs through Web JSON. The original study remains available in **Project → Short studies**.

| Project | Bars | Parts | Notes | Time to last barline |
| --- | ---: | ---: | ---: | ---: |
| Twin Echoes | 37 | 17 | 2,822 | 82.966 s |
| Jiangyue | 37 | 17 | 2,211 | 95.257 s |
| Three Violins | 57 | 5 | 2,894 | 245.845 s |

| Case | Reproduction and observed result |
| --- | --- |
| LIB-01 | `node scripts/canon-library.mjs --check` and `node --test checks/*.test.mjs checks/score.mjs` passed. Native and web copies retain notes, sections, mix, original instrument identities, scenes and ramps. Editing a copy leaves the next copy unchanged. |
| LIB-02 | `node checks/tempo-engine.mjs` passed. All attacks match the native timing at 8, 44.1, 48 and 192 kHz. Stereo renders include the effect tails. The time display uses the score clock. |
| LIB-03 | `node checks/studio.cjs` includes `checks/canons.cjs`. With networking off, open each score, seek to its penultimate bar, play, export, change tempo, extend and trim the arrangement, undo, redo and reload. An offline reload timed out once in the combined suite. The focused case passed three consecutive reruns, followed by complete local and mirror suite passes. |
| LIB-04 | `node checks/launch.cjs` and the site layout checks passed. Each record opens its own score in both languages. Declining a replacement leaves a saved draft intact. The English phone layout initially wrapped the help button. Condensing the mobile actions restored the help popover at 320 and 390 px. |
| MIDI-01 | `checks/stage.cjs` passed with simulated note-on, velocity, release, CC64, disconnection, recording and undo. No physical keyboard was attached for these tests. |
| CACHE-01 | `node checks/offline.cjs --html out/downloads/Bunla-Studio-Web.html` covers cold failures, corruption, offline restarts, a waiting worker, manual refresh, a second tab, playback, recording, a failed save and the portable files. |
| CACHE-02 | Load the previous website on a test origin. Save a 5-track, 89 BPM project, leave the tab open, serve the new site and open `studio.html?lang=en&update=1` in another tab. The first migration stalled after all 43 files were installed. Retrying activation after installation resolved it. Repeated with a 208-note draft carried through the earlier seven-sound build, Stage, mixer and scene releases. A separate normal launch could still stall. The standard launcher now repeats the check and the worker retries after its install task settles. The default homepage, bookmarked editor and update link all passed with an old tab open. The score, gain and pan survived an offline reload. |
| CACHE-03 | Rapid successive upgrades could abort a module request and strand the splash screen. Chromium reported an aborted fx-rig.js request. In the final worker the launcher or a loaded editor requests activation. Each fetch gets an independent response from the verified bytes. Twenty consecutive migration cycles passed. The committed offline test also pauses startup, checks that the update waits, then releases the editor and verifies automatic refresh. |
| CACHE-04 | Evict the WebAssembly module after a scan reads it, then request another offline check before the first result returns. The old worker could incorrectly report readiness. The worker now queues a fresh scan and coalesces only requests that arrived before that scan began. The forced eviction case detected the missing file and repaired it on reconnect. |
| XFER-01 | Open the standalone HTML offline and export every arrangement to Web JSON, native JSON, MIDI and stereo WAV. Reload the three native exports in the arm64 Preview 2 CLI, render, save and reimport in the web reader. All three matched their source web scores. The browser WAV files ran for 90.370, 99.650 and 250.238 seconds with tails. |
| WEB-01 | `python3 checks/webkit-mixer.py out` passed on the staged site for the graph, mixer, automation, Stage and stereo WAV. The isolated Chromium engine test initially omitted tempo.js from its server. Adding that module restored the worklet test. |

## Limits

The browser uses four substitute instrument patches. Compare score events and edits, as the web synthesis differs from the website recordings. Standard MIDI approximates ramps with tempo events and overlapping notes at one pitch have ambiguous pairings. Use Web or v3 JSON for editing. Offline upgrade tests used Chromium. Physical MIDI, installed mobile browsers and real device audio routing are outside this run.
