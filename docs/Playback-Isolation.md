# Playback isolation and clock recovery

24 December 2026 · #20 and #21 · Baseline 968d264

A player routed to a duplex interface must never acquire its microphone. Recording physical inputs remains an explicit action in the recording patch. Existing profiles, app selection, mute policy, project history, system output preferences and the native USB clock path stay intact.

Claude Code recommended fail-closed inventory checks and explicit stereo mapping. Antigravity challenged relying on stream masks and identified the extra drift risk of two independent clocks. The M4 experiment in [the original report](Validation-M4-App-Playback.md) showed a physical stream even with zero requested inputs. Codex selected two paths.

- Output-only devices keep the original clock and tap. An unknown device inventory stops setup. If the output acquires physical inputs, invalidate the route.
- For duplex devices, the private recording side contains only the selected process tap. Start a separate output-only HAL unit, explicitly disable and verify input, pin the UID and validate the channel layout. Use the [HAL output unit](https://developer.apple.com/library/archive/technotes/tn2091/_index.html) with a planar client channel for each physical output. Clear unused lanes. This avoids relying on a driver's default channel map. A bounded queue bridges the clocks. Stop on overflow, source change, format change, sleep or device loss. Never fall back to global capture, default output or a physical input.
- On an invalid or nonmonotonic output timestamp, discard the gap baseline. Preserve the current envelope. A following valid interval can detect a genuine interruption again.

No private authorization queries, new entitlements or data migration. Routing may still require System Audio Recording permission. Validate the OS prompt on a Mac with separate grants before signing off. Revert the adapter and its tests together to roll back. Do not change stored preferences or retry an unavailable route automatically.

## Verification

The local baseline was 968d264 on Apple silicon with the macOS 27.2 SDK. The pull request identifies the final tested head and merge tree.

- Before the timing change, the first repeated timestamp sequence failed the neutral USB path. After the fix, the 2,048-block cases at 44.1 and 48 kHz, the genuine gap case and all 1,249 editor checks passed. The separate buffer simulation covered unequal rates, clock drift, startup, underrun and overflow. The four-plane fixture verified that selecting 3–4 leaves 1–2 silent.
- On a MOTU M4 at 48 kHz with four output channels, the output unit reported input disabled and the correct output device. A private self tap reported one input stream, one sub-tap, zero physical subdevices and zero output streams. Both temporary objects were removed.
- A second local process emitted silence on the M4. The test pinned its bundle ID and PID, called the production start and restore methods and counted 207 callbacks over 2.2 seconds with zero faults. Microphone authorization was unchanged before and after. No other app was routed. Neither probe changed the hardware rate, volume or default output.
- The local device check does not establish the first-run permission prompt or audible quality. Repeat with System Audio Recording allowed and Microphone denied, then check a separate physical recording. Check sustained listening, unplug and restore on the user's Mojo 2 at both rates. No native release is included.
