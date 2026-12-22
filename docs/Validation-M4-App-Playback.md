# MOTU M4 app playback

Related to #20 and #21. The app mixer baseline is 8174796. The tested change is e90e34a. The fix affects the shared Mac playback adapter. The Studio workspace, stored settings, undo history, capture graph and other platforms are unchanged.

## Reproduction and decision

Select M4 in a playing app's strip and click **Route**. The reported Spotify failure asked for a stereo output even with a working M4 selected. Testing used a separate diagnostic process on Apple silicon and the attached MOTU M4 at 48 kHz. It created a private tap restricted to its own process. No third-party audio was tapped or saved.

1. The control path found the M4, four outputs and a stereo tap. The original sub-tap property write failed with status 560947818. The sub-tap ID was visible but its drift property was unavailable. Retrying the same write on the published ID failed again.
2. The adapter now snapshots the physical streams, attaches the exact tap to the private aggregate with drift compensation, and checks the returned composition. Three consecutive setup and teardown runs confirmed a single matching tap. A missing or mismatched tap, missing compensation or a changed device prevents playback.
3. Live testing then exposed a second failure. After the verified hardware-disable mask, the M4 still supplied an eight-channel buffer. Requiring a null pointer interrupted every block. Requesting zero input channels at device creation did not remove that stream.
4. The renderer checks only the channel count of the disabled multichannel buffer. It never dereferences that audio. Only the newly identified stereo tap is read. A non-null mono or stereo hardware buffer, an unexpected channel count, a missing tap or changed stream identities fail closed. The control queue verifies the usage mask before and after starting. No retries or property reads were added to the realtime callback.

Reverting the change restores the old start failures and requires no project or preference migration. Do not remove hardware isolation, fall back to system-wide capture, or select a different output automatically.

## Verification

- A process-local diagnostic harness exercised the production HAL setup and renderer with its own 440 and 660 Hz tones at a 2 to 1 amplitude ratio. The process callback counted blocks and measured peaks, then zeroed both output channels. The M4 supplied 115 blocks and 58,880 frames. Peaks were 0.0050 and 0.0025. An optimized repeat with the unmodified production adapter processed 116 blocks and 59,392 frames with the same peaks. Initializing the diagnostic engine on the main thread took about two minutes in that repeat. The production control path uses a routing queue. Both runs completed without interruption and released the private aggregate and tap.
- Run bash Tests/editor.sh for the synthetic cases in Tests/AppPlaybackCheck3.swift, including a populated eight-channel hardware buffer, a changed layout and a second stereo source. The complete run passed 937 checks. Only outputs 1 and 2 received the expected samples. Channels 3 and 4 remained silent.
- The first sandboxed editor build could not load SwiftUI macros. It passed on the host. The strict current API check caught two meter label calls. After conversion to foregroundStyle the macOS 27.2 SDK check and the full editor suite passed again.
- Both regenerated 36-page guides and both family sheets passed link and layout checks. The local arm64 3.2.5-dev.2 ZIP passed extraction, resource seal and checksum verification. It uses an ad hoc signature.

## Remaining listener check

Use the test build with Spotify playing and M4 selected. Confirm headphones 1–2 carry Spotify, move its fader and confirm unrelated audio is unaffected. Pause playback before restoring the route. A live Spotify session, acoustic listening, hot unplug and sustained clock accuracy were not tested. This report is a local self-review and does not authorize a release.
