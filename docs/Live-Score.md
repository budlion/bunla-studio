# Live Score in Play and Studio

## Decision

A musician should be able to open a score and change the way playback is shown without disturbing the performance. The approved front-facing design uses the Studio purple background and the existing mist-blue light treatment. Note heads scale to 85% of their original size on larger views and 90% below 500 CSS pixels. An additional horizontal factor of 0.88 narrows the glass head and its stem attachment. Stems scale with staff size and retain a minimum stroke. Beams group consecutive equal short values within a beat. Controls keep their own hit areas.

Codex integrated the interaction and visual decisions. Claude Code contributed the MIDI reader, Antigravity supplied the MusicXML reader, and independent work covered the Play shell, Studio Web and native Studio bridges. The shared implementation is in `website/studio/live-score*`. Play reuses those files on the web and in its offline document. Studio packages the same resources locally for its WKWebView and portable HTML. No remote renderer or project-format change is needed.

## Timing and state

- One modal reader opens at a time. Its isolated styles do not restyle the host. The host provides a snapshot of the score and optional transport, MIDI and instrument callbacks.
- Studio owns the arrangement clock. The web bridge interpolates between audio positions. The native bridge sends beats and instantaneous tempo, with bounded extrapolation and a decaying adjustment for small callback timing errors. An explicit seek takes effect directly. A drag previews the target locally before sending a single seek.
- The steady guide is linear in beat position. Three trails places one marker above each visible staff, using its own distinct onset times. Equal onsets share a landing. Reduced Motion removes bounce and tails. Switching guide or theme changes only the visual layer.
- Imported scores and practice can run independently of the project. Local preview dispatches note transitions through the host. Closing releases preview notes and drops subscriptions. Web Studio can append a selected imported part only after confirmation and validation. The native Studio reader does not edit a project.
- Appearance and motion are local preferences. The last Play import stays in memory while the page is open. No file is uploaded by the reader.

## Limits and verification

The viewer accepts MIDI format 0 or 1 and uncompressed score-partwise MusicXML. Import limits are 8 MiB, 64 tracks, 16,384 notes and 4,096 quarter beats. The viewer is a performance transcription. It does not preserve full engraving, PDF layouts, compressed MXL or every tempo change from a file. Existing editor limits still apply to editable tracks.

Run `python3 Play/package.py`, `python3 website/scripts/offline.py check` and `node website/checks/live-score.cjs` with Playwright available. Set `CHROME_BIN` to select a local browser. Set `PLAY_HTML` and `STUDIO_HTML` to exercise both single-file products as well. The harness serves local assets, uses the existing classical score fixture and checks the two host entry points, simulated touch layouts, guide persistence, cancellation, invalid import recovery, active transport switches and wait-for-input. It does not test audible output.

## Local test record

The feature builds on `77b4d56` (shared instrument board). Tested implementation `a9f4b5d081d3488bdf829b015bfa8ff2e62bffe1` on Apple silicon, with these results.

- Both Studio and Play passed unsigned Debug builds for arm64 macOS and the generic arm64 iOS Simulator. The bundled Studio resources and both Play HTML files matched the generated sources byte for byte.
- Headless Chrome exercised the two web entries and both local HTML bundles at widths from 320 to 1366 CSS pixels. It covered motion changes while running, theme changes, modal close and reopen, visible practice targets, wrong and correct input, and release of simulated preview notes. A stale contrast flag broke the light renderer during cleanup. After removing the stale references the entire case passed again.
- An offscreen Mac WKWebView loaded the Play bundle and Studio's local document with the same CSP and scripts. Both showed the three parts, kept position, switched between the two guides and themes, entered practice and closed. The bridge probe waited for the JavaScript result. A previous check without a returned result was discarded.
- Play's accessibility, tablet touch-picker and offline worker tests passed, including opening the reader after an offline reload. The portable Web Studio smoke build used locally installed esbuild 0.27.2. The repository pins 0.28.2.
- Open validation includes physical iPad interaction, real MIDI and audible latency, the full repository gate, and independent review. These are local development checks only.
