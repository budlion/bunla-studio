# Recording time and input checks

22 December 2026 · Apple silicon · macOS 27.4 · Xcode 27.2 (27B52) · [Baseline](https://github.com/budlion/bunla-studio/commit/4433a3a006419b7405cbb12c0632d0cfb08f0e8d) · [Tested source](https://github.com/budlion/bunla-studio/commit/538bbbfbe0bf382a18754f2614b4d659b2856a47)

Local self-review for [recording](https://github.com/budlion/bunla-studio/issues/14) and [routing](https://github.com/budlion/bunla-studio/issues/20). A musician can check the available time before starting, see the deadline while playing and monitor a long soundcheck without recording. These are simulated sources in native SwiftUI views. No hardware or receiver was connected.

![Simulated recording in the 880 × 480 pt routing view, eight seconds left, with a guitar peak and a disconnected stream](images/Audio-Recording-Time.png)

![The virtual bus panel shows the shared stop time before confirmation](images/Audio-Share-Limit.png)

## Timing and privacy decision

`LoopMixer3` owns the whole-frame limit. Reserve a 44-byte WAV header for each armed stereo bus, then four bytes per frame at 48 kHz. Divide the smaller of 96 MiB and the remaining project space equally between armed buses. Cap by the available timeline after the cursor. Below 4,800 frames, the session refuses to start before asking for device access. `LoopSession3` freezes the limit at Start and uses the mixer's host clock to show time left. A separate wall-clock timer could drift away from the actual recording.

The virtual sender silences any part of a pull beyond the deadline, even if the interface has yet to poll the mixer. A receiving device can drain audio it previously buffered. Automatically resuming a share could expose a private source. Handle pending takes, choose the destination and confirm sharing again. Closing the host and recovering a take retain the existing protections.

With all recording switches off, each bus retains only its 65,536-frame stereo ring (512 KiB of sample memory). No WAV is allocated. A delayed reader that falls outside the ring resumes at the current buffered position. Peaks are measured before input gain on the conversion worker. A card holds a peak briefly and distinguishes zero samples from half a second without fresh frames. The display opens no additional source and stores no soundcheck history.

No change to permissions, saved patches, commands, Opus files or undo ownership. To roll back, stop the session, handle pending WAVs and reopen the previous build. Earlier builds can end monitor-only sessions at 900 seconds.

## Reproduction

Run `bash Tests/editor.sh` with a dedicated `DEST` to keep the rendered frames. The final run passed 863 checks. `bash Tests/current-api.sh` passed with warnings and soft deprecations checked against the macOS 27.2 SDK.

| Case | Expected and observed |
| --- | --- |
| RT-01 · Capacity | One, four and eight armed buses give 08:44, 02:11 and 01:05 at the full budget. The project end and one byte below the minimum are handled. Moving the cursor during a take leaves the countdown unchanged. Undoing a record switch restores its deadline without activating a share. |
| RT-02 · Sharing | The last two-frame pull with one frame left contains one sample and one zero. The next pull is silent before any UI poll. The final WAV respects its exact size. |
| RT-03 · Monitor | The baseline failed the fresh-sample check at 901 seconds and the immediate Stop check. The candidate passes both. The first timing revision also cut the monitor tail on an armed 128-route stress case. Restricting the hard deadline to shared pulls restored the local monitor test while preserving immediate Stop. |
| RT-04 · Inputs | Two interfaces both use IN 2. A muted channel reports its pre-fader peak. A silent channel continues receiving zeros while the first stalls. The returning input replaces its old peak. Existing 44.1 and 96 kHz synthetic device tests pass. |
| RT-05 · UI | Inspected 720 pt Chinese and 880 pt English routing and send panels. Moved the peak alongside the standalone source title to keep the interface and channel visible at 720 pt. Checked the embedded clock and the last-ten-second highlight. |

An additional optimized mixer-only probe ran three passes of 90,100 consecutive 480-frame blocks, each representing 901 seconds on a synthetic 48 kHz clock. The first sample alternated in sign. Each pass checked the first and last left samples and right-channel isolation. All three returned zero mismatches and zero WAVs. Resident memory sampled once per simulated second after warmup increased by at most 0.032 MiB. This probe excludes the app, device drivers and UI.

Physical gain calibration, sustained clock drift with two real interfaces, hot unplug, receiver isolation and permission denial still need hardware acceptance. Keep synchronized MIDI and audio capture behind that check. This branch includes no new MIDI recorder.
