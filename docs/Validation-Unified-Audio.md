# Unified audio engine verification

**Mac development branch · #20 · design 684357b · implementation 62eca3f · base 69c9cd6**

The [design](Unified-Audio-Engine.md) covers the playback-first path in Bunla Audio and Studio. This report separates deterministic results from the listening checks still needed before release.

## Native window

![One routed player feeds the main mix and USB headphones while the metronome stays private](images/Unified-Audio-Overview.png)

This 720 × 468 pt English window comes from the native app fixture. Its guitar, player, metronome, playback states, hardware labels and virtual destination are simulated. The same window was checked in Simplified Chinese. The two paths from Music represent one headphone output and one bus carrying the processed sound. The metronome has no recording cable.

## Reproduction

Run on an Apple silicon Mac with a logged-in desktop. Use separate, empty temporary directories for each test run. Run the native suites sequentially so their windows do not compete for focus. The editor suite injects a playback driver and a host clock. Only the in-memory tests use the virtual output callback. They never start a system-wide recording or install a virtual device.

| ID | Action | Expected and observed |
| --- | --- | --- |
| UA1 | In the injected driver, route one player at half gain. Connect L and R to one recording bus. Start, Stop and start again. | One driver start. Neither an independent tap nor a scoped fallback for this player. One linked row. Output stays at half gain after stopping the take. A second subscriber is refused. |
| UA2 | Apply master mute during the local fade. Change mute generations, deliver a stale block, then read the WAV and virtual stereo. Separately deliver a block across a cable unmute. | The muted recording is silent. Pending virtual audio and stale input are excluded. A fresh generation reaches both destinations. Already recorded samples and the unmuted sibling bus survive. |
| UA3 | Restore while starting and during a take. Reconnect the same app. Remove the only solo that suppresses a linked app. | Pending startup is cancelled. Restore keeps the valid take and ends the subscription. The previous plan rejects the replacement. Automatic solo removal stops capture before the other player can enter the send. |
| UA4 | Add a second monitor or dormant destination. Review a share, then remove the owner or release an unrelated solo. Add independent apps. | Monitor and dormant paths are refused. The review snapshot becomes stale. Other selected players remain partitioned between their exact capture paths. |
| UA5 | Drive 200 ms of planar data at 44,100 and 48,000 Hz. Omit a hardware timestamp after a valid callback. | Each take contains 9,600 stereo frames at 48 kHz. The constant test planes keep polarity and level within the test tolerance. Missing timestamps advance by the negotiated frame duration. |

## Checks

- Native arm64 on macOS 27.4, Xcode 27.2. `bash Tests/editor.sh` passed 1,072 checks including 60 unified-engine checks. `bash Tests/audio-window.sh` passed 152 checks. See [engine fixtures](../Tests/UnifiedAudioCheck3.swift) and [window checks](../Tests/AudioWindowCheck.swift).
- Unsigned Release build of the Bunla scheme for generic macOS, then `scripts/audio-companion.sh` on that bundle. Both passed `Tests/native-mac.sh`. The standalone bundle identifies itself as Audio. No package was installed or distributed.
- `Tests/manuals.py` checked both 36-page guides and both worksheets. Pages 19 and 20 were visually reviewed in each language. `Tests/offline-kit.sh` checked the staged guide set and 396 local links.
- Follow-up review covered delayed blocks across unmute, missing hardware timestamps, a muted player losing its owner and a solo disappearing during share confirmation. Code review and simulation cannot measure actual DAC latency or receiver behavior.

## Physical acceptance still required

Use an authorized diagnostic source and a separate test receiver. Keep private applications disconnected. Check one audible copy, headphone continuity during Stop, output loss and sleep/wake on both an output-only 44.1 kHz DAC and a 48 kHz duplex interface. Avoid any shared input and output device. Verify that the receiver never hears the return, a private player or muted material. Export and inspect the local take separately. Stop the send before changing cables.

Log buffer sizes, CPU, physical round-trip latency, input skew, dropouts and duration over a 30-minute run. Repeat access denial, app restart and contention between Studio and Audio. Treat unexpected routing, stale audio or playback interruption as release blockers. The optional virtual driver needs a separate test Mac. No claim of hardware acceptance, signing or release is made here.
