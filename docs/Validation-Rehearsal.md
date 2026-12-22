# From a Canon entrance to a new track

22 December 2026 · Development build · Apple silicon, macOS 27.4, SDKs 27.2 and Chrome

[Starting point](https://github.com/budlion/bunla-studio/commit/4433a3a006419b7405cbb12c0632d0cfb08f0e8d) · [Combined code](https://github.com/budlion/bunla-studio/commit/b2e3cc6ab6224cb28ca0a75d0490355e3d45c7fd) · [Web guide](Studio-Guide.md#answer-a-phrase) · [Exchange formats](../website/studio/Formats.md)

Open **Learn → Three Violins**, listen, then choose **My turn**. At bar 7 play F♯5 with **H**. Stop and compare the two versions. Keep a copy and download **Last take · v3**. On Mac or iPad choose **Project → Insert part from JSON** in another song. Listen at the chosen bar, then insert or cancel.

![Web Studio comparing the player's entrance with the third violin in the Canon](images/Rehearsal-Compare.png)

## What changes

The rehearsal plays a temporary score. Only the answer interval of the third violin drops out. Closing leaves the current arrangement and mixer alone. Keeping the answer uses the editor history. Keeping an identical answer again restores focus without another undo step. The last take is a session snapshot of newly played notes. Download it before leaving. Saving the full song instead would include the backing.

Native insertion reuses the v3 reader and the existing project command. A stale destination requires another review. The destination retains its recordings, tempo and identity. [Part import checks](Validation-Web-Part-Import.md) cover the audition limit, leading rests, refusal and rollback. The transfer does not add a project schema, plug-in or scripting command. Existing Web JSON and v3 files remain the fallback. Download a full editable copy before switching versions.

## Acceptance

| Case | Local result |
| --- | --- |
| Learn | The missing beat opens on guzheng, bar 2. The hint stays hidden until requested. The duet accepts four beats. The Canon cues the third violin in bar 7. The pipa and guitar comparisons leave the mixer unchanged. |
| Repeated practice | Ignored input just before the cue. Accepted the same answer twice after navigating away, focused the answer both times and undid it once. Touch, computer keys and simulated MIDI were exercised. |
| Timing | Kept six attacks over a 100 ms synthetic guitar sweep through Web and v3 JSON. The first audio callback calibrates the clock even after a tap during startup. Sixteenth-note snapping remains the default. |
| Transfer | Compared downloaded note events against kept answers. A separate Web-generated fixture went through native reading, solo rendering, bar insertion, undo and redo. The OS file picker and a physical iPad remain manual checks. |
| Strudel | Checked all 39 individual Canon tracks and 7,927 notes in the converter. A full score above 2,048 notes refuses export. Inspect the tempo, instrument substitutions and omitted mix before saving a part. |
| Offline | Chrome ran English at 1280 × 840 and Chinese at 390 × 840 with reduced motion. Both exercises ran again from a single HTML file with networking disabled before launch. Update recovery, interrupted downloads and multi-tab behavior have separate coverage. |
| Audio | Both standalone desks keep the translucent native header and a solid lower edge. [Window evidence](Validation-Bunla-Audio.md) covers backdrop color, input and pending takes. [Mixer evidence](Validation-Audio-Deadline.md) covers per-input peaks, shared sends and three 901-second simulated monitor runs. |

![Native routing with fixture sources, translucent title bar, remaining recording time and a circular Start button at 800 × 468 pt](images/Audio-Rehearsal.png)

## Repeat the checks

From the repository root, run `bash Tests/editor.sh` (895 passes), `bash Tests/audio-window.sh` (21 passes in a logged-in Mac session) and `bash Tests/current-api.sh --with-ios`. The Swift sources in the combined code match native integration `541eb28`. Inspect the refreshed guides with `python3 Tests/manuals.py`. Both guides have 36 pages. The original page overflow was corrected and the affected pages were inspected in both languages.

From `website/` with dependencies installed and a local Chrome executable in `BROWSER_PATH`, run

```sh
python3 scripts/offline.py check
python3 sync.py --fixture
node --test checks/*.test.mjs checks/score.mjs
python3 -m unittest discover -s checks -p 'test_*.py'
node checks/studio.cjs
node checks/offline.cjs --html out/downloads/Bunla-Studio-Web.html
```

61 Node tests and four Python tests passed. Both browser suites passed. The Canon library check, engine, FX, scene, tempo and Stage strings, drums and winds checks also passed. At 48 kHz the 24-track test with a live monitor, five effects and seven curves measured 0.765 ms at the 99th percentile per 128 frames in one local run. This measures block processing only. Chrome ran muted. No listening panel or learner pilot took place.

The Release configuration built locally with code signing disabled. Both the Studio bundle and its standalone companion passed `bash Tests/native-mac.sh` for arm64 and native execution. There was no distribution signature, driver installation or public release.

The first CI run found missing local report and screenshot links in the staged documentation. The corrected kit includes the reports, screenshots and the two-note v3 fixture. Run `bash Tests/offline-kit.sh` to check the staged links and compare those assets byte for byte.

The learning team should observe whether a new player can add, replay and undo one note without coaching. Hardware QA still needs two interfaces, drift and unplug tests, a real MIDI keyboard, permission denial and a receiving app. Simultaneous MIDI and interface capture remains deferred to that hardware check. The integration lead still needs the full merge gate before any main-branch update.

## Mac distribution checks, 22 December 2026

From baseline `4433a3a`, candidate `46d4bbd` passed the local arm64 gate in 953 seconds. The 96-track audio-only test rendered 16.72 seconds in 1.00 second. The companion used the same native source and build number 36. The subsequent release changes affect packaging, site delivery and instructions. The native source, resources, project and bundle identifiers are unchanged.

Apple accepted separate Developer ID submissions for Studio 3.2.3 and Audio 3.2.3-dev.1. Both matched the uploaded SHA-256. After stapling, each fresh ZIP extraction passed the arm64, timestamp, hardened runtime, audio input entitlement, signature, ticket, Gatekeeper and distribution checks.

| Final Mac ZIP | SHA-256 |
| --- | --- |
| Studio 3.2.3 | `c51bb0929a559843f5e1fe31c28f1db0cf0023449dbf2770b7b5da283345fd26` |
| Audio 3.2.3-dev.1 | `c2920ab0751231bd4e5d0d6137024b2941bf3d8305cd1ddb7245690cbc803364` |

The first signed release uses a local signing step so no identity or private credentials need to enter the hosted runner. A tag can still build a test archive. Only a reviewed, downloaded draft can become a public release. The updater's existing signed naming convention lets older clients download the first signed copy for manual installation. Old archives remain immutable. Preserve the last verified channel if the signed package or its record fails validation.

Offline tests exercised a refused submission, altered checksum, wrong team, missing timestamp and recovery after a timeout. Six Python and 42 Node tests covered the website and distribution paths, including the unsigned 3.2.2 channel. Physical device drift, first launch on a second Mac and an unattended upgrade between two public Developer ID releases remain separate checks.
