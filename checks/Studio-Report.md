# Bunla Studio Web · Browser verification

**Build 196f438a76e3156b91ab88ed** · Apple silicon, macOS 27.3 · Chrome 159.0.8154.110 · Node 26.13.1 · esbuild 0.28.2

The browser opened a clean score, saved revisions on this device, worked with the network blocked and exported the same stereo mix before and after disconnection. The public studio occupies a separate service worker scope. The listening room and native download pages stay outside that scope.

| Area | What was exercised | Result |
| --- | --- | --- |
| WebAssembly | Instantiate the checked-in module without imports, load the instrument bank, run 40 distinct instrument signals, eleven drums, sample rates, envelopes, mix changes, drive, pan, reverb and block size parity | Pass |
| Live audio in Chromium | Verify actual signal from the worklet with an analyser, quick tap, long hold, two fingers on one key, blur, playback cancellation, unmute into a held note, seek, loop, click and natural end | Pass |
| Dense arrangement | Export 64 bars at 40 BPM with 16,384 notes during playback. Confirm stereo PCM16, 48 kHz, 74,016,044 bytes, audible samples and active transport. The local run took 669 ms. | Pass on this host |
| Interchange | 19 score and pattern cases, native examples, MIDI types 0 and 1, a 24-track MIDI round trip, malformed input, unsupported patterns and non-execution | Pass |
| First use | Both languages, homepage link, two-bar duet, confirmation before opening a copy, undo to the prior project, sample selection and local versions | Pass |
| Workstation | Record held and tapped keys as one undoable edit, move a note and set length, paste and audition a bar, trim, undo, duplicate and delete tracks, mix, apply a pattern, reject recording into a full score | Pass |
| Offline | Check installability, 24 verified files totaling 8,744,525 bytes, stale updates, cache repair, two tabs, disconnected browser restart after the local server stops and first launch of the standalone HTML with the network disabled | Pass |
| Persistence | Offline edit, reopen, prevent stale writes from a second tab and verify byte-identical WAV exports on both sides of disconnection | Pass |
| Responsive layout | 320, 390, 768, 844, 1024, 1280 and 1440 CSS pixels. Verify no page, header or transport overflow. Review the keyboard, notes, mixer, pattern and lesson views. | Pass in Chromium |
| Listening room | Existing bilingual site checks including the three arrangements, touch, keys, galleries, downloads, audio error recovery and the four-step duet | Pass |
| WebKit on previous build a9167f2d1637a3fd10657c99 | Native macOS web view, isolated storage, trusted click, loading, edits, undo, WebAssembly and non-silent WAV in a dedicated worker | Pass for editing, rendering and the suspended-output fallback. Live playback unverified. |

## Instrument library verification

The Pages worktree at `e9f8869` gained the 40-instrument runtime from `6dfdf15`. Every runtime file matches that source byte for byte. Chromium showed seven instrument families, searched across both languages, auditioned erhu without adding a track, selected harmonica and switched to accordion. Undo and redo restored the instrument and its keyboard register. Erhu remained playable after disconnection. Web scores, in-register native files and MIDI kept all 40 choices. The [format guide](../studio/Formats.md) describes the sounds that need substitutions in Strudel.

The 8,321,291-byte bank contains 398 source regions. The portable HTML is 11,393,211 bytes and the ZIP is 6,573,208 bytes. The ZIP test checked all 25 runtime files, including the worker, against their source bytes. Both packages retain the recording credits. The [checksums](../downloads/SHA256SUMS) apply to the Pages packages with their site-specific guides and credits.

## Interpretation

Chrome ran muted. Audio checks measure the generated signal and exported file. They do not assess room acoustics, subjective quality or speaker latency. A 669 ms export is a single local observation. Shorter or longer times are expected elsewhere.

The previous embedded macOS WebKit test stayed suspended even with a separate one-buffer AudioContext outside the Bunla engine. The application now stops waiting and offers **Render & listen**. The test verified a non-empty rendered audio stream and non-silent stereo WAV bytes. It did not establish audible output on that device. WebKit was not rerun on the expanded bank. The Safari app, Firefox, iPhone and iPad hardware remain unverified. Small-screen checks use browser viewports.

The web edition records on-screen and computer keyboard notes. Hardware recording, MIDI device input, native plug-ins and application routing remain native workflows. Browser data may be evicted. Export Web JSON before clearing storage.

## Repeat the checks

The [packaging guide](../scripts/offline-build.md) lists the commands. Keep tests in this directory with each change. Run the offline tests on a fresh profile and repeat the application suite against the deployed URL. Verify the two [package checksums](../downloads/SHA256SUMS) before distribution.
