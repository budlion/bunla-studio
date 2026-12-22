# Bunla Audio console validation

Tested on Apple silicon with macOS 27.4 and Xcode 27.2. The implementation is `489f1c9fba45171505677555beddf3a490690cf9`, based on `032254538bf32f7d64316d8fbb106c44adef546f`. The evidence commit adds this note and window captures only.

## Behavior and ownership

Bunla Audio opens App mixer on Macs that support playback taps. A new user sees Console. The title bar switches to List and back. The embedded Studio sheet keeps its list. On an earlier Mac system without tap support, Audio opens routing.

Both layouts observe one playback desk. The preference `audio.playback.console.v1` records just the layout. Opening the window, changing layouts and undoing edits never start a tap. Removing that preference restores the default. A profile without pan decodes at center. Route state, solo, master trim, master mute and the optional limiter stay out of saved profiles. Returning to List is the immediate fallback. Reverting the feature restores the previous UI and ignores the additional pan key in saved profiles.

Apps may feed different devices. Each callback applies the channel settings, master trim and mute policy locally. A single summed master bus would require synchronization and would change the existing device topology. Master therefore shows the maximum post-fader peaks per side and per frequency band across routed apps. It cannot show clipping in the combined physical device mix. The limiter protects each individual route. The hardware volume and the recording bus stay independent.

The callback attempts a bounded write of recent stereo samples. It drops that display update on contention. The display reads stereo peaks separately and computes the 32-band spectrum away from the audio callback. A silent or stalled route falls to zero. Idle views pause display sampling.

## Native window

`bash Tests/audio-window.sh` runs the actual SwiftUI scene with isolated preferences. The screenshots use virtual routes, a fixture output named MOTU M4 and synthesized stereo signals processed by the playback DSP. No personal audio or playback history is captured.

- [Console, 1220 × 708](images/Bunla-Audio-Console.png) shows six strips, one muted app, EQ settings and the pinned master.
- [List, 1220 × 708](images/Bunla-Audio-List.png) shows the same profiles and output choices after a native toolbar click.
- [Compact, 720 × 468](images/Bunla-Audio-Console-Compact.png) shows two idle favorites. The light theme and routing pane are also checked.

The original 41 window checks passed. The updated screenshots include the [3.2.5 title-bar controls and follow-up checks](Validation-Audio-Master.md#standalone-workspace-switch). They cover startup, fader and dial drags, undo after each gesture, mute, solo, master undo, both toolbar clicks, the remembered layout on a new desk, stable meter identity and the pending take after reopening. The title bar check now samples clear regions on both sides of the new center control. The initial run stalled in AppKit window restoration. The fixture now ignores saved window state and uses Launch Services to regain foreground activation. The first dial drag started outside the dial. The final case starts at its center.

## Regression and packaging

- `bash Tests/editor.sh` passed 932 checks across the editor, playback, routing, history and native layouts. See `Tests/AppPlaybackCheck3.swift` for desk behavior and `Tests/PlaybackRackCheck.swift` for signal checks.
- A separate simulated two-output run checked startup gain, live pan, isolation during solo, master mute, layout changes, the limiter and draining both routes. All nine checks passed.
- The optimized playback benchmark ran 5,376 synthetic blocks at seven sample rates between 32 and 192 kHz and three block sizes. No block exceeded its deadline. The largest measured mean was 0.307% of the block interval. This measures DSP, excluding device and UI latency.
- `bash Tests/audio-companion.sh` verified identity, resource selection, privacy keys and overwrite protection with native icon tools. The initial restricted icon conversion failed and the native rerun passed.
- `bash scripts/package-audio.sh 3.2.5-dev.1 <new-output-directory>` produced a local arm64 preview. The extracted resource seal and SHA-256 check passed. No Developer ID signing, notarization or release was performed.
- The manual checks, PDF structure checks and offline kit passed. The English and Chinese user guides retain 36 pages with updated instructions on page 19.

## Remaining acceptance

Physical interfaces, live third-party app taps and audible transitions need a listening pass. Route two real players at low level to independent stereo outputs. Check both sides of each meter, solo and release, change layout while playing, then restore each app. Verify the original output returns. No hardware listening result, full integration gate or public release is claimed here.
