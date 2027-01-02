# Channel effects and the Audio menu bar

Mac development candidate `4d20fbe4f76638a511975b51f2ea7faf8acf9051` builds on `11ec68d` (Audio input isolation and visual-load work). Main was `abb726d`. The [signal path and rollback](FX-Graph.md#channel-boards-on-mac) apply to the Mac app and Studio’s embedded audio workspace. The status item belongs to the standalone app.

## Reproduction

1. With a stereo player, open its insert in Mixer. Choose **Left L**, add a delay and apply. Leave **Right R** dry. Apply a compressor to **Stereo L+R**. Bypassing one board must leave the others intact.
2. Connect both outputs to a bus. Click the R cable and **+ FX**. The highlighted channel must be R. Add a different effect and compare it with another send. In Overview check the destination before selecting **FX**. The app feeds its linked sends, while a send insert affects only that bus.
3. Open the waveform status item, switch workspaces and open a board. Press the status item again while editing. The editor must stay available. After closing the main window, reopen the floating workspace, edit the common board and close the panel. No new capture should start.

## Evidence

Apple silicon, macOS 27.4, Swift 6.4.2. All audio sources and pending takes were fixtures.

- `bash Tests/editor.sh` passed 1,695 checks from a clean build. It covered the editor, playback and sends, including 44.1 and 48 kHz sample-exact isolation, side-before-stereo processing, recording, monitoring, virtual output, memory limits, preset migration and per-owner undo. Review found delayed material could escape a mute, a timeline gap could leave the other side's history alive and a layout change could lose its undo step. Added targeted regressions.
- The original Audio window fixture passed 176 checks, including live workspace changes, pending takes, a closed main window and reopening. Launch Services returned -10810 for the external test bundle. Ran its executable in a private home and temp directory. An early menu-timing failure cleared on a separate run.
- `bash Tests/audio-window.sh --channel-panels` provides the additional native fixture. The final compiled host passed 35 checks twice at 960 × 580 pt. The test invokes the actual status button action and dispatches pointer events within its own windows. A previously closed SwiftUI window reused its view and lost close observation. Reattaching on key-window changes fixed the repeated toggle. The fixture now waits for sheet transitions. Reviewed the mixer, overview, and three board selectors. The cached full routing image sometimes omitted its canvas, so the routing assertions use a cable click and the resulting channel and editor identity.
- Both 37-page guides were regenerated. Checked the rendered pages 19–20 and ran `Tests/manuals.py` for bounds, contents and links.

## Remaining scope

No live Spotify tap, physical microphone, external interface audition, hardware routing change, system permission change or production install. The checks here cover the development branch. No merge, public download or TestFlight build is implied.
