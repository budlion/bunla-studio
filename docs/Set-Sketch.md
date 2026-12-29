# Bunla Set and Sketch

These two local tools have separate jobs. Set gives a player one entrance to rehearse. Sketch prepares an excerpt for an arrangement. Both use the Bunla UI purple surface, mint controls, gold position cues and explicit text for state. The shared stylesheet lives in `website/studio/suite.css`. Set has no microphone access. Sketch requests it only when the user starts recording. Both process files locally. See the [six-product guide](../Products/使用说明.md) for the v2 handoffs.

## Set · #71

Open **Export → Bunla Set** in Web Studio. A new tab asks the opening Studio tab once for the song title, tempo, length, track names and section names with one-based bars. Both ends check the window and origin. The request expires after 30 seconds. Switching projects or starting a recording cancels it. No project, notes, stems or raw takes travel through this channel.

Choose a player, set the revision, action and entry, then preview that player's copy. The leader may explicitly attach a reference mix. The **whole approved mix** travels with the copy, including any speech it contains. Listen before sharing. The reader opens the downloaded file with **打开排练单**. The revision panel lets a player open a separate local PDF. Changing handouts detaches it. The PDF never travels inside a handout. The version is a snapshot and its freshness must be checked with the leader.

- A `.bunlaset` file is UTF-8 JSON with `format` equal to `bunla-set`, `version` 1, title, positive revision, change, savedAt, timed, bpm, bars, sections and **one** role with name, position, old, action and prompt. Set uses a bounded projection on both sides. Unrecognized versions fail without replacing the current copy.
- Fixed 4/4 uses 40–220 BPM and one-based entry bars. Start two bars early, loop the four-bar window, or jump to entry. Without a supported map use elapsed seconds and a five-second lead-in where possible. Switching roles stops the old guide. Compare the previous cue without changing playback source.
- Optional mix data comes from a 16-bit PCM WAV up to 32 MiB. Only sample bytes, channel count and rate are serialized. There is no stem subtraction. Feedback is available as text and as a named reply file. Collect up to 100 distinct replies. The title, revision, player and entrance must match. A stale reply rejects the whole batch. Sender names are self-reported. Feedback never edits a project.
- Authoring and unsent feedback live in this page. Download each wanted copy and copy any feedback before closing it. Web Play links to the tool. The sample opens in Chinese. No native Play integration is required to open the standalone page.

## Sketch · #72

Use the foreground recorder in a supported secure browser context or the [iOS development target](../Products/sketch/README.md). Cancel, denial or interruption leaves earlier takes intact. Download any unsaved takes before leaving the page. The site permits same-origin microphone access on the Sketch page only.

Open **Bunla Sketch** in Web Studio or Web Play, or open the standalone copy. Choose up to three supported mono or stereo files (0.1–120 seconds and 24 MB each). Select a take, drag either end, use the arrow keys, or adjust by 0.1 seconds. A new batch opens the last successful take. Whole-take audition does not change the export bounds. Loss of focus stops audition.

Only one decode batch runs at a time. The editor is inert until it completes. Any pending playback start becomes invalid on pause, interruption or switching. A failed input leaves earlier takes available. Audio stays in page memory. Where available, session storage holds a file-content fingerprint, selection and bar for reselecting the same source in the tab. Identical files share that recovery key. Closing the tab can lose this state.

**Send to Studio** reviews the selection, including the start bar. Save or share writes a new 48 kHz, interleaved, signed little-endian PCM16 WAV of up to 90 seconds. Each endpoint rounds independently to a frame. No source path, file name, outside frames or source metadata are copied. A file request cannot confirm that Studio received the audio.

### Receive in matching native Studio

Choose **All Tools → Arrange and Edit → Import audio**. Keep the name `Bunla-Sketch-T2-B4.wav` for take 2 at bar 4. The parser accepts take 1–99 and bar 1–512 and a browser's parenthesized copy number. Arbitrary renames follow ordinary audio import, which can target the selected track. Older builds also use ordinary import. Choose the matching development build for preview and one-step insertion.

The native receiver validates a canonical 44-byte PCM WAV header and the actual payload before opening a temporary preview. Select the destination bar, listen and cancel or insert. Only a current draft may add one new track through the existing Studio installation path. The new track preserves its duration across tempo changes. Extra bars use the final meter and tempo. A single undo restores the previous project. Redo uses embedded bytes. Existing projects need no migration. Web Studio has no recorded audio track receiver.

## Development checks

Run from the repository root with the website's Playwright dependencies available. Set `BROWSER_PATH` if necessary. Use a fresh private directory for `BUNLA_TEST_DIR`.

```sh
node --test website/checks/sketch-pcm.test.mjs
BUNLA_TEST_DIR="$TEST_DIRECTORY" node website/checks/set-sketch.cjs
BUNLA_SKETCH_FIXTURE="$TEST_DIRECTORY/Bunla-Sketch-T2-B4.wav" bash Tests/sketch-placement.sh
python3 -B Play/package.py --check-worker
python3 -B website/scripts/offline.py check
```

The browser test uses silent browser output and synthetic samples. Do not replace the fixtures with private material. Roll back the entry links, companion assets, native receiver and both worker revisions together. Keep exported WAVs and handouts. A rollback does not require writing the user's project.
