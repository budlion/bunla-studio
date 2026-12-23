# Master routing and USB stereo playback on Mac

Baseline 435ed96, issues #20 and #21. The focused checks used Apple silicon on 23 December 2026. The shared Mac playback source had SHA-256 prefix 28b36ad839cbfd7c and the console had 411a48a3733b4a77. The integration gate records the full candidate commit separately.

## Reproduction and decisions

The Master status looked like a button but consisted of text. With an output-only DAC at 44.1 kHz and the app tap at 48 kHz the old adapter also rejected a real stereo output during setup. A physical format in Audio MIDI Setup does not identify the format of a virtual stream in a callback.

- Codex chose a native menu with one explicit action per app. Opening or dismissing it leaves playback alone. An idle favorite explains that it needs playback. Choosing a device only edits that player's destination. Starting a route still goes through the session owner. Restore and Cancel recheck the connection UUID, rack and current state. Avoid a global takeover or a second mixer.
- Claude Code proposed bounded checks of the complete layout. A positional skip can mistake an input for the tap if the streams reorder. Antigravity also recommended comparing stream identities and retaining the DSP rate limit. We kept the before-and-after ID check, the existing hardware mask and a bounded wait on the control queue. A different source rate is acceptable only with the exact tap and verified drift correction. The output must still match the device clock and every block must have matching frame counts. No automatic retries of a failed start, sample rate changes, default-device changes or new recording permissions.
- The renderer accepts native Float32 or packed signed Int32 output. A format change can leave byte counts and IDs identical. Pin the tap and output descriptions, observe format changes, and recheck before and after start and while active. Refuse an ambiguous layout. Keep property reads out of the render callback. Independent review flagged the format and stale action risks and rechecked the changes.
- No document or profile migration. Rolling back restores the passive status and the prior clock restriction. Keep the previous verified packages until both new Mac distributions pass the release checks.

## Repeatable checks

| Case | Procedure and expected result |
| --- | --- |
| MASTER-01 | Run `bash Tests/audio-window.sh` with a logged-in Mac desktop. Click **No routes** at 1220 × 708. Check the native menu lists the fixture players and cancel it. No connection starts. This run passed 144 checks. |
| MASTER-02 | Run `bash Tests/editor.sh`. Check waiting, output selection, routing, cancellation, restoration and stopping. Change a failed destination and undo it. Only that route's stale error should clear. |
| USB-01 | Run the same editor suite for mixed clocks, stereo and split taps, signed samples, clipping, ambiguous hardware streams, same-width format changes, mismatched frames and bounded retries. |
| USB-02 | With explicit permission, use an idle non-default stereo USB device and a process-local silent source. Verify the output rate, callbacks, cleanup and restoration. Do not tap a player or the system mix. |
| USB-03 | On the reported Mac, select Mojo2 for an authorized player and route it. Check channels 1–2 and Restore after pausing. Repeat after reconnecting the DAC. This listener test is still open. |

## Observations

The non-default CalDigit Headphone had zero inputs and two outputs. The initial start timed out with Core Audio 268451843 at both rates. This does not establish a permissions denial. A repeat with the same probe succeeded. The final adapter, including virtual-format monitoring, processed 73 blocks (37,376 frames) at 48 kHz and 65 blocks (33,280 frames) with a 48 kHz tap and 44.1 kHz output. The diagnostic restored 48 kHz and verified that the default output was unchanged. The M4 remained at 48 kHz. This measured callback delivery with silence. Mojo2, physical 32-bit playback, third-party audio, acoustic quality and long-term drift were not measured.
