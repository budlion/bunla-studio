# Mac output control verification

23 December 2026 · Apple silicon · macOS 27.4 · Xcode 27.2

Baseline `3ed185a` from #49. [Design](Audio-Devices.md) recorded in `e499e5d`. Implementation tested at `810f1e7d16f3efff96a4b3c09a75a3c6f61589f2`. Scope is the shared Mac audio workspace and standalone quit flow.

![Native Output settings, 672 × 440 pt, simulated devices](images/Audio-Output-Desk.png)

## Local evidence

| Case | Exercise | Result |
| --- | --- | --- |
| D1 | Private process selection, device-clock policy, virtual format validation, signed and floating point stereo, split buffers, startup and gap ramps | Passed in memory. At each of 44.1 and 48 kHz, the signed stereo test compared 2,047 blocks of 256 frames after the initial fade block. Both channels matched the fixture through neutral DSP. |
| D2 | Save and reopen preferences, identical names, higher-ranked return, rapid reconnection under a new object ID, manual pin, mute, cancellation, deferred system selection and Stop | Passed with fake ports, a playback driver and an injected default writer. No hardware changes. |
| D3 | Quit during startup and active playback, hidden window, duplicate quit, timeout, altered exports, late takes, review, cancel and deliberate discard | Passed. The simulated driver released callbacks, aggregate and tap before replying. A quit cancelled the pending default-output change. |
| D4 | Refresh with pending takes and during capture | Passed with injected device lists. Live connection notifications, sleep and wake still need a Mac hardware run. |
| D5 | Select a stereo pair, preserve offsets on linked moves, constrain all channels at the first limit, undo a drag, reject stale undo, refuse malformed settings and keep the shared feed intact | Passed. Fixed routes kept their pair. The native English and Chinese sheets opened with ⌘, and closed with Done. |

- `bash Tests/editor.sh` passed 1,136 checks. Coverage includes `AppPlaybackCheck3`, `PlaybackRackCheck`, `OutputDevicesCheck3` and `LoopRoutingCheck3`.
- `bash Tests/audio-window.sh` passed 156 checks in an isolated app with simulated devices. Both 672 × 440 pt sheet captures matched the reviewed images on the final run.
- Generic Mac Release build with signing disabled, `scripts/audio-companion.sh` and `Tests/native-mac.sh` passed for both arm64 bundles. No installation or distribution.
- English and Chinese guides passed `Tests/manuals.py` at 36 pages each. Pages 19–20 were inspected. The first English page 20 overflow was corrected by shortening the text. The first compilation exposed a name conflict, corrected before the successful runs. The initial English Auto label truncated the device name. Rebalancing the row made the example fit.
- Offline kit, repository checks, documentation coverage against `3ed185a` and Git whitespace checks passed.

## Hardware acceptance still open

The reported noise lasts from Route until Restore. Neither synthetic samples nor simulated UI demonstrate what the affected DAC sounds like.

1. On the Mac with Mojo 2, start with low hardware volume and a local, user-owned reference. Confirm normal direct playback. Check that the USB DAC is the sole stereo output used by the player. Start with the reported 44,100 Hz setting.
2. With neutral controls and other routes off, route to the same device. Read the path and rate in the player output menu. Expect **Device clock** and the matching rate for the eligible USB stream. Compare sustained playback with Restore. Stop immediately if noise recurs. Repeat at 48 kHz if supported and restore the original setting.
3. With private material paused, test switching and reconnection on two approved devices. Check the independent macOS switch both off and on, then turn it off and restore the original default. Check external selection, sleep, wake and quit. Verify physical outputs 1–2 and 3–4 on a multichannel interface.
4. Record the build, rate, mode, device and observation. Do not include raw audio, serial numbers or private application logs. Keep this change in review until live acceptance and required integration checks are complete.
