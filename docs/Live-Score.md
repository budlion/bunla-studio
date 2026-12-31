# Live Score in Play and Studio

## Decision

A musician should be able to open a score and change the way playback is shown without disturbing the performance. The approved front-facing design uses the Studio purple background and the existing mist-blue light treatment. Note heads scale to 85% of their original size on larger views and 90% below 500 CSS pixels. An additional horizontal factor of 0.88 narrows the glass head and its stem attachment. Stems scale with staff size and retain a minimum stroke. Beams group consecutive equal short values within a beat. Controls keep their own hit areas.

Codex integrated the interaction and visual decisions. Claude Code contributed the MIDI reader, Antigravity supplied the MusicXML reader, and independent work covered the Play shell, Studio Web and native Studio bridges. The shared implementation is in `website/studio/live-score*`. Play reuses those files on the web and in its offline document. Studio packages the same resources locally for its WKWebView and portable HTML. No remote renderer or project-format change is needed.

## Timing and state

- One modal reader opens at a time. Its isolated styles do not restyle the host. The host provides a snapshot of the score and optional transport, MIDI and instrument callbacks.
- Studio owns the arrangement clock. The web bridge interpolates between audio positions. The native bridge sends beats and instantaneous tempo, with bounded extrapolation and a decaying adjustment for small callback timing errors. An explicit seek takes effect directly. A drag previews the target locally before sending a single seek.
- The steady guide is linear in beat position. Three trails places one marker above each visible staff, using its own distinct onset times. Equal onsets share a landing. Reduced Motion removes bounce and tails. Switching guide or theme changes only the visual layer.
- Imported scores and practice can run independently of the project. Local preview dispatches note transitions through the host. Closing releases preview notes and drops subscriptions. Studio on the web and Apple devices can append a selected imported part after confirmation and validation. Both Studio hosts can add a [repertoire study or loop](Repertoire.md) to a new track. Opening a code never edits the arrangement.
- Appearance and motion are local preferences. A standalone Play score can stay in memory while the page is open. A PDF comparison ends when the reader closes. No file is uploaded by the reader.

## Instrument follow V2

Practice works with the selected part only. A full-width system holds up to four measures. Dense bars consume more space. The page follows the current bar and the view uses both clefs for parts spanning low and high registers. This is a simplified concert-pitch transcription. The original PDF remains the source for editorial marks and written transpositions.

- Tap a note on the staff to move there. Choose Guitar or Piano to change the playing surface at the same location. The choice changes the input diagram only. The host keeps its original voice.
- The solid marker is the current target. The ring shows the next onset. Toggle the light bulb to hide the preview. The layers menu and **N** cycle through hidden names, targets only, the current measure and all positions. Piano C labels help with orientation. The same pitch can appear in multiple places on a guitar.
- The six-string diagram uses standard tuning and frets 0 through 22. A MusicXML string and fret that match the decoded pitch take priority. Otherwise the reader maximizes playable notes on different strings near the fifth fret. These positions are suggestions, with no inference of the player's real fingering or hand reach. Out-of-range chords offer a switch to piano.
- Wait for me accepts the target pitches in any order. Follow uses the local preview clock. Practice loops, including custom A–B ranges, can fade hints, dropping the preview on pass two and both instrument markers on pass three. Seeking beyond the selection cancels the loop. Closing the sheet releases local voices. None of these controls write to a project.

The practice deck uses the same score, part selection, pitch input and playback lifetime as the existing reader. A separate timer or a second embedded player would drift on a seek and duplicate notes. Instrument geometry is cached between onsets and hit targets remain accessible buttons. The score, controls and touch surfaces are local assets. Roll back the practice code and its offline and native resource lists together. No data migration is needed.

## Corrections and track transfer

**Edit imported score** works on a local copy of a MIDI or MusicXML part, including an XML score paired with an original PDF. Select an individual chord member on the staff. Change its pitch by a semitone, halve or double its duration, or toggle a rest. These edits leave the other notes in place. Undo keeps the most recent 64 edits. A changed part stays dirty even if the oldest edit has fallen out of history. Returning to the original or replacing a file checks for unsaved changes, including those in other parts. Keep the original file for comparison.

Choose the part and starting bar in Studio. Confirming creates one track at the project tempo. Undo removes that insertion in one operation. Cancel to keep editing. The reader retains a single supported GM program when the notes fit its range. Ambiguous pitched parts fall back to piano. Drum mapping can use the nearest available Studio pad. MusicXML percussion without pitched notes is unsupported.

A practice code refers to a built-in study and its settings. Use a **Play take** to move an actual performance instead. In free play choose one voice and apply a board before recording. The first note selects the on-screen and computer keyboard input or one MIDI channel. Save a `.bunla-take.json` file. Open it in Studio’s score importer on Apple devices or the Web Studio project picker. The portable file carries note events, sustain and the applied board. Wheel gestures, practice effects, backing audio and device identities stay local.

### Play take v1

- UTF-8 JSON up to 1 MiB, kind `bunla.play.take`, version 1, one supported voice, integer tempo 40–220 BPM. Times are quarter-note beats relative to the take.
- 1–4,096 notes in onset order with pitch, velocity, start and duration. The last note must end by beat 256.
- The sustain list can be empty. Otherwise it starts at beat zero and contains at most 8,192 strictly increasing hold points, with values of 0 or 1. The last point releases the pedal by beat 256.
- The optional board is validated before insertion. Each host enforces its own track and project limits. A failed import leaves the current project intact. Existing projects still open without a take.

For a local regression run, use `node --test website/checks/score-edit-model.cjs website/checks/score-instruments.cjs Tests/score-repertoire.cjs`, then run the browser checks `score-ranges.cjs`, `score-correction.cjs`, `study-bridge.cjs` and `study-resume.cjs` in `website/checks`. Run `node Play/Tests/take-transfer.cjs`, `bash Play/Apple/Tests/check.sh` and `bash Tests/editor.sh` for the receiving hosts and undo behavior.

## PDF comparison and recognition

Open the original before requesting recognition. The first page must render before a new document can replace the current one. A recognition result must pass the same MusicXML reader and score normalization as a manual import. Only then does the reader show the two panes. Codex chose a session-local copy to avoid uploading scans or adding large attachments to projects. The external PDF remains untouched. The user keeps the original and any corrected MusicXML for reuse.

- **PDF-01**. Read and turn pages without an engine. Zoom, fit, use the arrows or swipe at fit, and preserve the page across view changes. A PDF is limited to 32 MiB. Encrypted files requiring a password need an unlocked copy. PDF.js renders a single page at a time with a five megapixel canvas cap. A second offscreen canvas prevents a cancelled render from replacing the last complete page. Non-embedded fonts and unusual scans may need checking in the original PDF viewer.
- **PDF-02**. Pair a single MusicXML file or MXL archive. Landscape compares left and right. Portrait stacks the views. Verify notes, rhythms and parts before practicing. Corrections can be linked again. The PDF stays on the page the musician chooses. Recognition cannot guarantee an exact map from a reflowed beat to the printed page. Live Score keeps its existing two guides, playback and practice behavior.
- **PDF-03**. On a nonsandboxed Mac host with an independently installed [Audiveris](https://github.com/Audiveris/audiveris) in the system or user Applications folder, the musician can explicitly request local recognition. The host checks the app identity and main frame. It calls the [batch export command](https://audiveris.github.io/audiveris/_pages/guides/advanced/cli/) with a fixed filename in a private temporary directory. No command or user path comes from the page. Cancel, timeout after five minutes, host teardown, failure and successful completion release the job. Bunla removes the working directory when the process exits. Audiveris manages its own preferences and logs. Its executable, runtime and models are separate from Bunla.
- **PDF-04**. Play's sandbox, iOS and web use manual linking. [Audiveris exports](https://audiveris.github.io/audiveris/_pages/reference/outputs/mxl/) can include separate movements. Link one movement at a time. Multiple results, a damaged archive or an empty score leave the PDF and the last valid comparison available. A stale result cannot replace a newer import. The MXL reader accepts stored or deflated entries, checks bounds and CRC, and reads just the manifest and selected root in memory. The score and its archive are each limited to 8 MiB.

The CLI approach avoids a hosted conversion service, embedded JVM and new sandbox entitlements. If local recognition is unavailable, retain the two ordinary pickers. Reverting this feature requires reverting both asset manifests and the native resources together. The project format has not changed.

## Limits and verification

The viewer accepts MIDI format 0 or 1, score-partwise MusicXML and compressed MXL. Import limits are 8 MiB, 64 tracks, 16,384 notes and 4,096 quarter beats. The performance transcription can simplify engraving and tempo changes. The PDF view keeps the original layout for checking. Existing editor limits still apply to editable tracks.

Run `python3 Play/package.py`, `python3 website/scripts/offline.py check` and `node website/checks/live-score.cjs` with Playwright available. Set `CHROME_BIN` to select a local browser. Set `PLAY_HTML` and `STUDIO_HTML` to exercise both single-file products as well. The harness serves local assets, uses the existing classical score fixture and checks the two host entry points, simulated touch layouts, guide persistence, cancellation, invalid import recovery, active transport switches and wait-for-input. It does not test audible output.

## PDF test procedure

Run `node website/checks/score-pdf.cjs` with the same browser and optional file paths. On Mac, compile `swiftc -parse-as-library Sources/ScoreRecognition3.swift Tests/ScoreRecognitionCheck.swift -o "$scratch/ScoreRecognitionCheck"` with a private scratch directory and run that executable. It launches itself as a fixture for the CLI contract. It cannot measure recognition quality. For a real check, use a local Audiveris installation accepted by macOS and a printed score you are allowed to process. Check each staff against the original, change views, cancel another run and confirm the PDF remains on the chosen page.

## Previous Live Score test record

The feature builds on `77b4d56` (shared instrument board). Tested implementation `a9f4b5d081d3488bdf829b015bfa8ff2e62bffe1` on Apple silicon, with these results.

- Both Studio and Play passed unsigned Debug builds for arm64 macOS and the generic arm64 iOS Simulator. The bundled Studio resources and both Play HTML files matched the generated sources byte for byte.
- Headless Chrome exercised the two web entries and both local HTML bundles at widths from 320 to 1366 CSS pixels. It covered motion changes while running, theme changes, modal close and reopen, visible practice targets, wrong and correct input, and release of simulated preview notes. A stale contrast flag broke the light renderer during cleanup. After removing the stale references the entire case passed again.
- An offscreen Mac WKWebView loaded the Play bundle and Studio's local document with the same CSP and scripts. Both showed the three parts, kept position, switched between the two guides and themes, entered practice and closed. The bridge probe waited for the JavaScript result. A previous check without a returned result was discarded.
- Play's accessibility, tablet touch-picker and offline worker tests passed, including opening the reader after an offline reload. The portable Web Studio smoke build used locally installed esbuild 0.27.2. The repository pins 0.28.2.
- Open validation includes physical iPad interaction, real MIDI and audible latency, the full repository gate, and independent review. These are local development checks only.

## PDF comparison verification

Implementation `17cd43d3ac44c68cc213740cb2fe04b3957f7917` extends `571524f`. Claude Code contributed the archive reader, Antigravity contributed the PDF page renderer, and Codex integrated both with the host bridges, interaction logic and regression fixtures.

- PDF-01 and PDF-02 passed in local browser sessions with both web entries and both bundled HTML files. Tests read actual canvas pixels, checked page and zoom controls, compared landscape and portrait placement, and verified the selected beat after changing guides. The layout check covered widths of 320, 390, 540, 740, 834 and 1194 CSS pixels. A 37-page Chinese handbook also rendered locally.
- PDF-03 passed the isolated Mac runner's 25 input, argument, output and cleanup checks using a substitute process. Separate cancellation checks covered a cooperative and an unresponsive child. The official Audiveris 5.11.0 arm64 image matched its published SHA-256 and its app passed integrity verification. Gatekeeper rejected the ad hoc signed executable. It was neither installed nor run. Real recognition and accuracy remain unverified.
- PDF-04 passed the browser cases for standalone XML and MXL, cancellation, late replies after close, broken PDF, CRC mismatch, oversized entries and invalid archive paths. Tests kept the previous comparison and position. A hidden WKWebView initially stalled waiting for the display frame. The offscreen rendering path then passed both the Studio local document with its nonce policy and Play's bundled HTML, including the second page, compressed score, comparison and practice keyboard.
- Both products built unsigned on arm64 macOS and for the arm64 iOS Simulator. Source and bundled assets matched byte for byte. The Play desktop test host passed the sandboxed and ordinary checks. Simulated tablet touch, accessibility, offline recovery, document packaging, handbook layout and link checks passed. The two guides contain 37 pages each. The portable Studio check used local esbuild 0.27.2.
- Physical iPad input, audible playback quality, independent review and the full integration gate remain outside this local check. No installed Bunla app, production service or release was changed.
