# Insert a Web Studio performance

22 December 2026 · [Baseline](https://github.com/budlion/bunla-studio/commit/4433a3a006419b7405cbb12c0632d0cfb08f0e8d) · [Native candidate](https://github.com/budlion/bunla-studio/commit/c366d549d11d67f3b1a776ca2703f25212011241) · [Editing and command ownership](https://github.com/budlion/bunla-studio/issues/12)

## Try it

Save the [two-note violin fixture](../Tests/fixtures/web-answer.json). In a project with a second bar, choose **Project → Insert part from JSON**, select the file and set **Bar 2**. Press **Listen to part**. The first half-beat is silent. **Insert track** puts the two notes on a new violin track. Undo and redo work after you move the original file. **Cancel** leaves the session intact.

![The part starts after half a beat and follows a tempo ramp](images/Web-Part-Import.png)

The 450 × 410 pt English and Chinese screenshots came from the native SwiftUI view on an Apple silicon Mac. The backing vocal in the fixture uses generated PCM. The preview renders the imported notes alone with the destination bars, tempo changes and meter. The native importer rebuilds the note track with fresh IDs. No plug-in from a file can run during preview. It does not alter the original stage recording.

## Local checks

| Case | Test and result |
| --- | --- |
| PART-01 | Canceled the sheet, chose the same file again and attempted the old confirmation. The score and undo history stayed intact. |
| PART-02 | Rendered the isolated part over a 120 → 156 BPM bar. Checked silence before the half-beat entry plus 15 ms delay and an audible signal afterward. |
| PART-03 | Reused incoming IDs in the backing project. The new track and notes had fresh IDs. The backing, voice clip bytes, existing bars and project ID stayed identical. |
| PART-04 | One undo restored the original project and playhead. Redo restored the exact accepted track, its IDs and focus. A second confirmation could not apply. |
| PART-05 | Changed the loop during review and used undo while picking a file. Both stale attempts were rejected. Verified refusal of empty, multi-track, audio, Audio Unit and oversized files. Tested track capacity and automatic bar extension. |

The first run found that typing the complete English command title failed to find the project submenu. The missing term was added. The full rerun of `bash Tests/editor.sh` passed 862 checks, including both languages. `bash Tests/recovery.sh` passed 25 checks. `bash Tests/current-api.sh --with-ios` type-checked the Mac and iOS Simulator targets against the 27.2 SDKs with warnings treated as errors.

An additional cross-host run generated a new Violin I file via Web Studio’s `takeScore` and `toNative` functions. The Mac candidate read that v3 JSON through `Desk3.load`, rendered F♯5 and E5 at offsets 0.5 and 1.5 quarter notes, then added one track to a session beginning with 3/4. At bar 2 the absolute offsets were 3.5 and 4.5. Undo and redo restored the expected states.

These checks use synthetic audio, model actions and offscreen layouts. The system file picker, physical playback, VoiceOver and device interactions on iPad still need hands-on testing.
