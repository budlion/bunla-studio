# Audio transport refinement

Local Mac development build 3.4.2-dev.4 (47), Apple silicon, macOS 27.4, Xcode 27.2. Baseline `f0d59fcb1101b429fed5e8c9fc6cb334e038aab5`, tested source `7ab5b48fb03a625af30033170dd3402c856d0c1c`.

- Ran `bash Tests/audio-window.sh --fusion` with simulated players, 20 checks passed. Inspected the console, overview, outputs and compact captures at 1220 and 720 pt window widths. The play/pause disk stands above a thinner glass strip. Its target is wider than both skip targets, which keep their width and do not overlap it.
- Clicking the center action still addresses just one simulated player. No command was sent to a real player. This change leaves the audio engine, automation and routing logic alone.
- Built the release configuration, checked the sealed arm64 bundle and verified Developer ID, notarization, stapled ticket, Gatekeeper and matching entitlements. Verified the old backup, requested normal quit, exchanged the app in place, reopened and compared the installed bundle with the signed kit. No public release.
