# Send effects in Bunla Studio and Bunla Audio

[Issue #51](https://github.com/budlion/bunla-studio/issues/51) · Mac · design v1 · local verification

The test patch sends one source to two buses. Only the selected send gets an EQ and compressor. The second bus keeps the original signal. A stereo pair shares one rack. Other sources keep their own settings.

The base is `1a584af5b3d0e6bb007ddbe1598220def58f861a` on the device preferences branch. The tested implementation is `2eb91ba4a4291617f59f554822aca28b89b7d9ca`. The evidence commit adds this report and two images.

## Results

| Case | Action and observed result |
| --- | --- |
| FX1 · Compatibility | Load a legacy cable, connect its sibling and save a preset. A missing rack stays dry. Both channels inherit the configured order. Conflicting siblings and invalid parameter values fail validation. Disconnect makes stale edits ineffective. |
| FX2 · Editing | Swap in the idle inspector. One undo restores both channels, redo reapplies the change. While active, controls and bypass work. Changes to slot order are refused, including through history. |
| FX3 · Isolation | Compare numeric buffers and exported WAV samples for both buses. Only the chosen send changes. The recorded processed samples agree with the monitor and virtual readers. Bypass returns to unity. |
| FX4 · Stereo and state | Linked compression preserves the stereo ratio. A disconnected left channel has no influence on a right-only send. Reopen restores settings with capture off. Exercise bypass and undo in the native window. |
| FX5 · Recovery | Muting clears queued samples and detector history. Missing inputs and unknown stages leave the current patch and stored presets usable. Invalid loads preserve redo. |

Run `bash Tests/editor.sh` and `bash Tests/audio-window.sh` on a Mac with an interactive desktop and separate temporary destinations. The integrated runs logged 1,158 and 161 passing checks respectively. Of these, 20 and 3 explicitly cover FX1–FX5. The fixtures use synthetic data and preview devices.

Unsigned Release builds for both Mac apps completed for Apple silicon. The repository, documentation paths, offline kit and English and Chinese guide checks passed. The guide pages and both language layouts were inspected.

## Native views

Studio routing at 720 × 450. Select the cable to open its controls.

![Selected send with an effects control in the Studio routing canvas](images/Bunla-Send-FX.png)

Bunla Audio inspector at 368 × 385.

![EQ and compressor controls in the send inspector](images/Bunla-Send-Inspector.png)

## Before shipping

Keep a copy of the original preset. Compare an untouched recording with a second bus using hardware input, monitoring and a receiving app. Check live bypass changes, pauses, disconnects and a long run for clicks, dropouts and latency. This run did not confirm hardware listening quality, driver timing, sustained real-time performance, signing or distribution. To recover, bypass the rack immediately. Stop capture before removing inserts or reloading the original preset.
