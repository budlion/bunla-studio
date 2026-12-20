# Studio 3.2 verification

19 December 2026 · [Architecture decision](https://github.com/budlion/bunla-studio/issues/12) · [Regression procedure](Verification.md) · [Architecture supplement](pdf/Bandroom-Studio-Architecture-3.2.pdf)

## Candidate and scope

Base `79ef583`. Candidate `31cf871` includes the menu, history, project/session, Strudel provenance, blueprint and Mac scrollbar branches, plus the arm64 and SDK migrations. The header reads the installed app version. This run includes the [motion changes](Interaction-Motion.md), title colors and headphone rabbit icons. The follow-up commit adds evidence only. Host was an Apple Silicon Mac running macOS 27.3, Xcode 27.2 (27B52). Tests used isolated homes and generated fixtures. No user recordings were used.

| Case | Verification | Observed result |
| --- | --- | --- |
| NAV-32 | `Tests/workspace-switch.sh` on a logged-in Mac | 81 checks passed, including the live title bar on launch and across both desks. Blueprint display callbacks started on attachment and stopped offscreen. At 936 × 560 the native scroll control moved the clip to the last row, scrolling back updated the thumb, and a menu command closed the directory. All eight editor actions and three advanced destinations worked. |
| FOCUS-32 | Same Mac test with the actual app scene | 20 round trips between Strudel and Mixer retained text, project, revision and selection. Small windows expanded and restored. Both Edit menu clicks and keyboard equivalents restored the same track IDs. Stage → Studio → Notes entered the requested editor. |
| CONTEXT-32 | `Tests/ArchitectureCheck.swift` | Checked the 27 tools in 24 contexts, stale menu dispatch, disabled track actions, recording protection and simultaneous Live start requests. |
| HIST-32 | `Tests/CommandHistoryCheck.swift` and `Tests/StageHistoryCheck.swift` | Rejected edits retained the previous branch. Tested gestures, forty-step bounds, take and note identity, independent styles, no-op blueprint sessions, stale destinations, settings and expired permission responses. |
| STORE-32 | Project and draft suites | Injected archive failure retained unsaved work and the previous file. An edit during an asynchronous save prevented a late switch. Failed draft index writes left the history cursor in place. |
| PATTERN-32 | `Tests/LinkedPatternCheck.swift` and `Tests/StrudelDraftCheck.swift` | Source metadata protected a restored project with a different ordered track set. Unlinked and older drafts stayed readable. Edited notes and stale previews could not be silently overwritten. |
| ARCHIVE-32 | Extracted arm64 Mac app | All three SHA-256 checksums matched. The CLI reproduced the original Strudel file and the 24.82-second, stereo 24-bit 44.1 kHz Canon rehearsal byte for byte. |
| CANON-32 | Separate Mac window exercise on `688ef9d`, both interface languages | In a three-track Canon in D, open Advanced after scrolling, edit the first pipa F sharp 5 to A5, preview, wait for rendering, update, undo and redo. Preview preserved the revision. Only the pipa notes changed. Undo recovered the score exactly, redo retained all three track IDs. |
| NATIVE-32 | `Tests/native-mac.sh` | The build host and extracted Mac executable passed arm64 verification. An earlier dual-architecture executable failed as intended. A missing, false or string-valued native-execution key failed separately. |
| SDK-32 | `Tests/current-api.sh --with-ios` | The initial early-deprecation pass found 144 Mac and 115 simulator diagnostics across 149 distinct positions. The new check covers all shipping Swift sources at the current OS level. Both 27.2 SDKs passed with Swift warnings and supported early deprecations treated as errors. The deployment builds also treat Swift warnings as errors. |
| FILE-32 | `Tests/CapabilityCheck.py` and `Tests/ExportFileCheck.swift` | The CLI handled stdin, Unicode, spaces, a literal percent sequence, a hash and a trailing slash. Refused file collisions. Ten typed file cases passed content-type and byte checks, including empty Strudel and Unicode text. |
| PANEL-32 | Native Mac save panel with a test-only host | Cancel produced no file. The next panel opened in an empty temporary folder. Clicking Export produced exactly one JSON file. The bytes matched the input, including Chinese and an emoji. |
| MENU-32 | Direct Mac UI test on `9aac92e` | Opened All tools and expanded Advanced. The Studio menu opened the Strudel workspace. Return to arrangement restored the 13-track demo. With the search field focused and “mix” entered, Studio → Editors → Mixer closed the directory and opened the mixer. The obsolete version label seen in that run prompted the patch and repeat gate. |
| MOTION-32 | Direct Mac UI test on `3bc3ec9` | The Studio header read 3.2. On the 13-track demo, Blueprint went from 120% to 150%, reset to 100%, then fit at 120%. The inspector and file browser closed and reopened independently. The source stayed available. Returning from Strudel restored Mixer. Both history buttons remained disabled. |
| TITLE-32 | `Tests/studio3.sh --themes` | All nine themes retained the system window title. Exactly one visible label fit beside the controls across five layouts and repeated palette changes. The smallest calculated contrast of the title against the three primary backgrounds was 5.47 to 1. |
| ICON-32 | Catalog and icon tests | Three primary images plus the eight pairs of Dock and Home Screen icons decoded. Alternate files had distinct content. Inspected the simplified 16 and 32 px artwork, full purple icon and light variants. |
| MOBILE-32 | `Tests/ios-smoke.sh RESULTS --build-only` | App and UI tests compiled for the generic iOS Simulator. The local host lacked a runnable simulator. The separate [GitHub iPhone test](https://github.com/budlion/bunla-studio/actions/runs/50452106731/job/155672594196) passed recording, rotation and recovery after backgrounding. |

## Mac title bar and Dock

An isolated app with the same SwiftUI scene and compiled icon catalog exercised all nine skins, light and dark Strudel, light and dark Stage, and the return to Candy Purple. AppKit can return a 1,024 px representation of a 512 px resource. The initial byte comparison failed on that difference in resolution. The corrected test compares the same size and color space. At 128 px in sRGB, every alternate Dock image differed from its source by less than one code value per channel on average. All eight were distinct. Switching back restored the initial purple pixels and kept the project intact.

A plain `NSWindow` test missed an opaque toolbar material applied later by the SwiftUI scene. In the first live captures only the text reflected the palette. A second launch with a saved theme could also restore the default title. The scene now sets a clear window toolbar background and removes the standard title item where available. The macOS 14 fallback hides the title after the toolbar update. The original window name remains available to the Window menu. The deployment check for macOS 14.0 verifies compilation. Older Mac runtime behavior still needs a device test.

## Corrections retained

- A synthetic uppercase key event could report a handled shortcut without invoking Redo. The test now uses the system key layout and separately clicks the named Edit items. Both paths assert document state.
- The first directory fix allowed scrolling, but the legacy gutter cut into the right-hand tile edges. A dedicated scroller beside the grid fixed the clipping. Verified both ends in the short native window. Repeated the full gate on the corrected candidate.
- One rehearsal attempted to apply while the audio comparison was still rendering. The editor blocked the action. Waiting for preview completion allowed the linked edit in both languages.
- A raw Data export prototype lost file-specific types. The shared typed Transferable keeps the advertised type and payload together. A synthetic save-button press could not submit the system panel. Clicking the actual Export button verified the file.
- Xcode 26 flagged an availability annotation on the private compatibility adapter. The annotation and the three replacement audio methods now use the same compiler boundary. Xcode 27 uses the new methods from system version 27. Earlier supported SDKs and systems keep the private compatibility path for playback, monitoring and recording.
- A simulator test initially polled for the Stop control and its hit target in two separate waits. The test now checks both together during the rolling playhead. The corrected [integration run](https://github.com/budlion/bunla-studio/actions/runs/50444888623) passed iPhone rotation, stop and background recovery.
- The workspace test needs a foreground key window. Its runner now launches an isolated app bundle through Launch Services. The test uses the current activation API. It exercises real window commands without touching an existing library.

## Offline documentation

The [first main build](https://github.com/budlion/bunla-studio/actions/runs/50454352079) failed because the verification index linked to this report after the candidate build and the archive omitted the new file. The repository link checker saw a valid path. The staged archive did not contain that path. The delivery change shares the same staging script between CI and packaging. The positive test compares this offline report with its source. The negative fixture removes the staged report and confirms that the checker identifies the missing target. Run `bash Tests/offline-kit.sh` on the exact documentation commit before merging.

## Merge checks

The local gate passed in 972 seconds on `31cf871`. The animation branch `3bc3ec9` passed in 1,043 seconds and the initial icon build `688ef9d` in 1,102 seconds. Earlier full runs passed on `9aac92e` (1,211 seconds) and `6d827c5` (1,046 seconds). The [GitHub integration run](https://github.com/budlion/bunla-studio/actions/runs/50452106731) includes the iPhone Simulator lifecycle case. Versions of the test packages are `3.2.0-dev.1`. No release tag or signing step was used.

| Local check | Status | Seconds |
| --- | --- | ---: |
| repository | PASS | 0 |
| docs-self-test | PASS | 0 |
| docs-diff | PASS | 0 |
| bundle-self-test | PASS | 0 |
| verification | PASS | 693 |
| themes | PASS | 111 |
| package | PASS | 166 |

The render checks included a 96-track score with 8,640 notes, repeated mix hashes and 16 renders of one frozen project. The visual runs retained 63 layout and palette images and 40 editor and learning images outside Git. The archives, raw logs and stress results are in the local verification folder. Use the [reproduction steps](Verification.md) to repeat these checks on a new checkout.

## Interaction timing

Desktop comparison using the same macOS test scene, a 936 × 560 arrangement window, a 13-track project and 20 round trips per run. Both binaries used Swift optimization (`-O`). The test switches from the mixer to the full IDE and back, including automatic window expansion and restoration. Display link callback arrival times on the main thread are in milliseconds. Each row is a separate run.

| Trial | Version | Gaps | Median | p95 | p99 | Longest | Above 50 ms |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | `6d827c5` | 1111 | 8.33 | 27.19 | 172.98 | 310.80 | 50 |
| 2 | `3bc3ec9` | 1255 | 8.33 | 22.30 | 126.55 | 141.70 | 44 |
| 3 | `3bc3ec9` | 1259 | 8.33 | 22.89 | 127.57 | 150.01 | 45 |
| 4 | `6d827c5` | 1123 | 8.33 | 24.88 | 160.16 | 232.39 | 51 |

The probe uses the same traversal as `Tests/WorkspaceSwitch.swift`. To reproduce, use `-O` in the runner, save the reference frame just after setting the 936 × 560 content size, and run the two checkouts in the order shown. For the older build omit the display-link attachment check, which uses the new graph view. That check is outside the measured loop. In the full native test it runs before the directory opens.

The two optimized runs on the motion branch reduced p99 from 160–173 ms to 127–128 ms. The mean of the two p99s fell from 166.57 ms to 127.06 ms, about 24%. Median gaps were unchanged. Both runs still had intervals over 50 ms. These four runs focus on the change from `6d827c5` to `3bc3ec9`. The final title and icon candidate passed 81 native window checks in a separate debug build during a concurrent full build. Those debug timings are excluded from the comparison.

One preliminary baseline run completed the timed loop but missed the window restoration assertion at the next 360 ms check. That failure is logged separately. A fresh sequence of four tests in the order shown above passed all 76 shared assertions each. Keep testing automatic expansion and exact restoration under load.

The first debug experiment increased p99 from 205.92 to 223.30 ms. A short profile showed repeated layout work under the opaque IDE. The revision keeps the covered arrangement at its original size, reuses the mixer for unchanged music and defers the window redraw to AppKit. Timing includes menu dispatch, keyboard handling and layout. The probe cannot measure actual frame presentation or audible latency. Pauses can still occur on window changes.

## Stability and limits

The final synthetic audio run recorded 0 late blocks out of 132,898. Correctness passed, along with 1,000 simulated edits, 161 tempo cases and 5,475 key checks. Earlier builds recorded five and three late blocks respectively out of 132,898. During a separate isolated run, two blocks exceeded the deadline in the maximum-load 256-frame case. Its p99 was 0.411 ms. The same workload at 512 frames had no late blocks, with p99 of 0.632 ms. These figures are specific to this host.

Physical iPad gestures, external MIDI, live monitoring on an audio interface, VoiceOver, high-load recording, older hardware and signed distribution remain separate checks. A camera test verifies 30, 60, 90 and 120 Hz sample times, interrupted zoom, skipped ticks and the reduced-motion endpoint. It does not establish a sustained hardware refresh rate. Undo applies to editable app state. External files, previous audio output and hardware actions are outside the history.

## Learning and motion verification

21 December 2026 · [Final candidate](https://github.com/budlion/bunla-studio/tree/0dfb7ed157d02b3e4292dbcc4670f1cd35b476e5) · [Learning and motion candidate](https://github.com/budlion/bunla-studio/tree/211589806d9d70a00c50422e45646234a79b9618) · [Comparison base](https://github.com/budlion/bunla-studio/tree/653e520) · [Design review](https://github.com/budlion/bunla-studio/issues/13)

The Apple silicon test Mac ran macOS 27.3 and Xcode 27.2. Fixtures used disposable preferences and projects. The local checks built native arm64 macOS and iOS Simulator targets. The package identifiers are `3.2.0-dev.5` and `3.2.0-dev.6`. These unsigned builds are intended for testing.

### Export memory and audio output

Forty consecutive Stage exports of the 105-second Canon exposed increasing peak resident memory. A standalone test reproduced the growth by appending bytes to an empty buffer. The [fix](https://github.com/budlion/bunla-studio/commit/0dfb7ed) reserves space for the 44-byte header and the complete PCM payload before writing. The separate Studio mastering path already allocated its output up front.

| Peak RSS | Pass 1 | Pass 10 | Pass 20 | Pass 30 | Pass 40 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 2115898 | 33.55 MiB | 114.69 MiB | 204.06 MiB | 292.66 MiB | 381.27 MiB |
| 0dfb7ed | 31.81 MiB | 33.75 MiB | 33.75 MiB | 33.75 MiB | 33.75 MiB |

The final peaks differed by 91.1% in this pair of runs. The 9,261,044-byte output had the same SHA-256 across both runs. The [regression case](https://github.com/budlion/bunla-studio/blob/0dfb7ed/Tests/Soak.swift) checks output consistency on every pass and limits peak growth after ten warmup passes to less than eight output buffers. Run `bash Tests/stress.sh --soak` on each revision. Compare the returned digest and memory series. The packaged apps also produced byte-identical mixes and track 0 stems for `--cli render --from canon` and `--cli render --from jade`, covering mono and stereo at 44.1 kHz.

### Three musical tasks

| Action | Expected result and evidence |
| --- | --- |
| Place a piano note in bar 1 | [Lesson tests](https://github.com/budlion/bunla-studio/blob/0dfb7ed/Tests/LearningCheck.swift) accept C4 at beat three and D4 halfway through it. Starts on beats one, two and four fail. Changing a source note or moving to another bar fails. Undo and redo refresh the current result. Historical credit is awarded once. |
| Inspect a note after changing pages | [Editor tests](https://github.com/budlion/bunla-studio/blob/0dfb7ed/Tests/EditorCheck.swift) retain the key at the note onset even outside the current page. Inherited, absent and changed keys are distinct. The optional major, natural minor and pentatonic guides preserve the score, revision and redo history. E-flat remains editable outside A minor pentatonic and a single undo removes it. |
| Play uneven quarter notes | [Practice tests](https://github.com/budlion/bunla-studio/blob/0dfb7ed/Tests/StudioCheck.swift) separate pitch success from interval feedback. At 80 BPM the 920 ms gap is 170 ms long. The next 750 ms gap is steady. Wrong pitches, demonstration events, repeated MIDI note-on messages, release, interruption and disconnect have separate cases. Practice does not write to the song. |

Two defects emerged during cross-review. The key inspector had used the visible page for an offscreen selection. A repeated MIDI press could count a held key twice. Both corrections are in the tested source. An additional model sweep covered 20,400 inspector cases, including 16,260 selections outside the visible page.

### Playback and motion

The extra window and panel samples below used 2115898. The follow-up commit changes only the WAV writer, its test and documentation. Both revisions ran the transport layout test.

At 1180 points the earlier transport shifted by up to 81 points and issued six document notifications as the percentage changed. [TransportCheck](https://github.com/budlion/bunla-studio/blob/0dfb7ed/Tests/TransportCheck.swift) measured six SwiftUI frames through 0%, 9%, 10%, 11%, 99%, 100%, elapsed time and a 12/16 bar. Every tested width had **zero displacement and zero document notifications from progress**. The English widths were 420, 1180 and 1700 points. The Chinese widths were 936, 990 and 2500 points. The counter resumed at 00:02.

An optimized test window passed 92 checks. Space started a cold render and cancelled it after the counter reached 10%. The display returned to 00:00 without stale progress. The native title and the Studio controls held their positions. Escape closed five panels. Menu routing, keyboard undo and redo, the native scrollbar and 20 Strudel round trips passed. During the workspace loop, the 99th percentile callback interval was 150.97 ms and the longest was 191.67 ms. Other verification jobs ran concurrently, so use this as a responsiveness warning. The screenshot strip uses controlled percentages to compare identical positions. A separate log records the live render.

The following samples cover the same three cycles of All tools, Learning center, Blueprint, Mixer and Notes, plus interrupted transitions. The original run used a native learning sheet. Subsequent runs used an in-window card. See [interaction cases](Interaction-Motion.md) and the [panel harness](https://github.com/budlion/bunla-studio/blob/0dfb7ed/Tests/PanelMotionCheck.swift).

| Window callback interval | 653e520 | b7c5a5b | 2115898 during build | 2115898 after build |
| --- | ---: | ---: | ---: | ---: |
| Samples | 2,035 | 2,179 | 2,135 | 2,209 |
| Median | 8.33 ms | 8.33 ms | 8.33 ms | 8.33 ms |
| 99th percentile | 33.33 ms | 29.65 ms | 25.64 ms | 30.74 ms |
| Longest | 395.17 ms | 149.99 ms | 201.53 ms | 141.68 ms |
| Over 50 ms | 14 | 7 | 13 | 10 |
| First learning open | 395.17 ms | 60.48 ms | 75.01 ms | 66.67 ms |
| First blueprint open | 75.00 ms | 91.66 ms | 144.93 ms | 75.00 ms |

Each column represents one run. Both candidate passes used the same executable. All 35 panel checks passed each time. A native sheet can interrupt callbacks to its parent window. The figures describe delivery of callbacks to that window. Displayed frames and audio latency need separate measurements. First opening costs varied with the workload. Cold panels and repeated workspace changes still need profiling.

### Reproduction and results

Run the following in a clean checkout of the tested revision. The last two commands require a logged-in Mac desktop.

```sh
BANDROOM_GATE_VERSION=3.2.0-dev.6 bash scripts/merge-gate.sh 653e520
bash Tests/workspace-switch.sh --panels
bash Tests/workspace-switch.sh
```

On 2115898, the local gate passed all eight stages in 1,174 seconds. The 96-track fixture contained 8,640 notes. Its 16.72 seconds of audio took 1.24 seconds to render in audio-only mode. The frozen-project test completed 16 renders. Both DSP runs on that version passed correctness checks. During parallel builds, 21 of 132,898 simulated blocks exceeded their time budget. The separate run recorded two over budget across the same number of blocks. Both occurred on the maximum workload with 256-frame buffers. These tests use no external audio interface.

The final 0dfb7ed gate passed in 1,013 seconds. The same 96-track audio-only render took 1.39 seconds. The final DSP correctness run measured zero over-budget blocks out of 132,898. Scheduling numbers vary with load. They cannot establish a guarantee against dropouts. The [final workflow](https://github.com/budlion/bunla-studio/actions/runs/50649945981) passed, including both iPhone Air Simulator tests, the Apple builds, downloaded archives and the merge gate.

Screenshot review covered 43 lesson and editor captures, 65 layout and theme captures, six panels and three mobile states per build. All 65 theme images matched byte for byte. The changed editor captures were reviewed separately. The 1.3 beat label and empty third beat were visible. Scale captions distinguished a missing key from a subsequent D major declaration. English and Chinese timing feedback appeared above the keyboard in the tall layout. All three local archive checksums matched. The extracted Mac app required native arm64 execution. Its CLI capability and catalog results matched the earlier comparison.

The [learning and motion workflow](https://github.com/budlion/bunla-studio/actions/runs/50647149580) passed repository, simulator, palette, build, archive and download checks and the merge gate. Both [mobile UI tests](https://github.com/budlion/bunla-studio/blob/0dfb7ed/Tests/Mobile/StageLifecycle.swift) passed on an arm64 iPhone Air Simulator running iOS 26.5. The test enters Stage twice with real taps and checks its controls, rotates during recording, backgrounds and resumes the app, restores the bar and exercises search, advanced tools, Strudel and settings. In the reviewed screenshots, the stop control remained visible in landscape and Studio returned to bar 1. At accessibility text sizes, horizontal help text extends beyond the phone viewport. Test its discoverability with a screen reader.

An [earlier attempt](https://github.com/budlion/bunla-studio/actions/runs/50644140307) exposed Stage entry and audio startup failures. iOS now defers Stage audio setup until needed. The correction passed on [two](https://github.com/budlion/bunla-studio/actions/runs/50646457450) [runs](https://github.com/budlion/bunla-studio/actions/runs/50647149580). A separate dispatch failure came from comparing a multi-commit feature to its last parent. The documentation check now uses the common ancestor with the default branch for that workflow.

### Remaining evidence

Test touch targets, VoiceOver, large text and Reduce Motion on a physical iPad. Check first-note latency, pedal release, disconnects and reconnects with a MIDI keyboard and an audio interface. The classroom question remains open. Can a first-time player hear the change, repeat it without a hint and explain their choice? No learner study was conducted.

## Bunla Studio integration · 21 December 2026

This pass compares the application at `1dcb7df` with `a7d999b`. The [GitHub run](https://github.com/budlion/bunla-studio/actions/runs/50659505051) passed all seven applicable jobs, including the optional iPhone Simulator lifecycle test. No version tag was involved. Refer to [delivery status](Feature-Delivery.md) for outstanding physical tests.

| Case | Result and evidence |
| --- | --- |
| MERGE-03 | The local arm64 gate passed nine stages in 1,002 seconds, including the mobile build, app and companion checks, 70 layout captures, offline bundle and all three archive hashes. Earlier attempts exposed a disk limit, a bundle name mismatch and a shared compiler-cache path. The passing build retires scratch products, checks the bundle identity and uses private caches. |
| SCALE-03 | The 96-track, 8,640-note audio render took 1.319 s for 16.721 s of music. This measures offline throughput. Microphone and monitor latency are separate tests. |
| INTERACT-03 | 93 native window checks passed, including Stage undo and redo, text focus, language and editor handoff. The diagnostic run logged 1,503 UI callback gaps, median 8.33 ms, p95 8.37 ms, p99 89.63 ms and 36 above 50 ms. Inspect a release build on the target display before claiming smooth motion. |
| CANON-03 | Each saved project and its script produced byte-identical stereo 48 kHz 24-bit WAV data in the same Mac build. The cases count 2,211, 2,822 and 2,894 notes, respectively. The classical case checks offsets, repeated ground, ending notes and rests. |
| SITE-03 | Deployment `544190e` passed Chromium tests at eight widths in two languages. Checked silent arrival, all six audio choices, seek beyond one minute, shared state, language changes, touch input, movie interruption, feature search and three downloaded projects. The public projects matched the local bytes. Safari and physical touch devices remain open. |
| GUIDE-03 | English 18 pages and Simplified Chinese 14 pages. Both passed qpdf. Checked 65 and 60 HTTPS links respectively, including 49 and 43 distinct repository paths. |

The follow-up change for embedded Quit has its own regression case in the routing suite. It was found after the run above. Use the merge checks for its commit to verify that change. Tests use local fixtures and never authorize real capture.
