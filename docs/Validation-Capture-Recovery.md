# Capture and output recovery · #53

## Scope

macOS arm64, 23 December 2026. Baseline `22f5ec3`. Tested code `98ad08ffdf8868ca17526a4797aae27030528936`. The existing Mac routing session owns the take. Every start binds its mixer to the selected input UIDs, device objects, channel layout and sample rates. The monitor has a separate engine and fault signal. Losing a capture owner, input or usable clock stops the send and closes the take once. An interruption keeps the common recording timeline through the last valid frame, including short takes. A fresh share always requires separate confirmation.

A pinned player keeps its existing process tap until **Restore**. On output loss the control queue requests mute, checks the returned description and closes output I/O. If the system does not confirm mute, the interface warns that the app may play on speakers. Automatic routing can only choose an eligible remembered output under the existing playback rules. The code leaves the macOS Follow choice unchanged.

## Local evidence

On the baseline, removing the pinned output twice left the player marked as playing. The new CR1 assertion failed. On the tested revision, **339 assertions passed** using a disposable test host on macOS 27.4, Apple Swift 6.4.2, targeting arm64 macOS 14 in Swift 5 mode with warnings treated as errors. The host used `Tests/support.sh` and called the existing `run` functions in OutputDevicesCheck3, LoopHardwareCheck3, LoopMixerCheck3, UnifiedAudioCheck3 and LoopRoutingCheck3. The regular editor suite includes these checks.

| Case | Observed result in local fixtures |
| --- | --- |
| CR1 | Repeated removal and replug closed output I/O once. The original tap stayed held until explicit restoration. No new destination opened. |
| CR2 | Inventory order was immaterial. Duplicate UIDs, replacement objects and changed channel labels were rejected. |
| CR3 | Monitor removal left the recording and send active. Replug preserved the warning and left the monitor off. |
| CR4 | Input removal closed the take once. The 4,800-frame WAV survived repeated events, blocked Retry and Cancel. Export verification matched every byte. |
| CR5 | A changed rate before the first buffer produced a warning and no WAV. Retry refused an empty inventory and relabeled channels. |
| CR6 | Simulated loss of microphone authorization kept a 256-frame take and displayed a localized reason. |
| CR7 | Explicit Retry with a linked player created a fresh take without starting a second player or resuming sharing. |
| CR8 | At 44.1, 48 and 96 kHz the converter delivered 48 kHz stereo with the selected channels isolated. Callbacks after stream closure were rejected. |

## Open checks

- Verify physical interface removal, reconnection, mode changes and real permission denial on a Mac. Check native USB and compensated process taps independently. A successful mute readback cannot establish acoustic silence or guarantee what a player does with another process or device.
- In both languages, test VoiceOver and keyboard focus in Studio and the standalone window. Return on **Review** should open output settings. **Review take** should expose the export controls. Check several simultaneous interruptions in a narrow window.
- This run used in-memory fixtures and a fake playback driver. No real devices, player sessions, permission prompts, audio playback or live virtual sends were exercised. It provides no hardware latency or listening measurements.

Rollback can revert the session, player and UI changes together. No project, preset, preferences or WAV format migration is required. Preserve exported files and resolve pending takes before changing builds.
