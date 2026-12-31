# Practice and shared output verification

Development only. The release candidate at `b9ca3c4af5030f631520fa1913d27098d3e5cd6f` stays separate. The integration tested here is `c24141d6ac60ae6ffaded2dbd7832a7e26c3a916` on macOS 27.4 arm64 with Xcode 27.2 and Node 26.13.1.

## What ran

- The Studio editor suite reported 1,623 passes, including simulated shared playback, selected-part import, invalid data, velocity, drum mapping, sustain and undo. API checks passed against the Mac and iOS Simulator SDKs.
- The seven isolated shared-output cases in `Tests/playback-bus.sh` covered simultaneous 44.1 and 48 kHz clocks, fan-out, trim before linked limiting, mute, stale data and invalid destinations. The tests use generated buffers and simulated drivers.
- The repertoire, edit model and GM voice tests reported 17 passes. The browser runs exercised custom bar ranges, irregular measures, corrected notes and rests, undo, discard, PDF comparison, returning to a study, placement and one-step removal. Play-to-Studio tests covered velocity, chord releases, sustain across a bar, board transfer, cancellation and a retry.
- A native WebKit test caught a stale dialog after closing and reopening a clean score in one turn. Deferring only real discard decisions fixed it. The ordinary and sandboxed host checks passed on rerun, including restoration of a 23-bar loop. The reader and accessibility tests passed again in Chrome. Play built unsigned for arm64 Mac and iOS Simulator.
- Regenerated both offline bundles. The offline index, repository links and documentation change checks passed. PyMuPDF checked both 37-page Studio guides.

## Still to verify before integrating this branch

Measure audible alignment and recovery with two physical outputs, including a device disconnect, and confirm behavior on a physical iPad with MIDI. The current tests cannot prove glitch-free playback under driver load. The full protected release gate for this branch has not run. To leave the multidevice path, restore all apps and turn off shared outputs. Practice files and original scores stay local.

## Integration with the suite and Tempo

The earlier results describe the development branch. The combined work in [PR #86](https://github.com/budlion/bunla-studio/pull/86) retains the current workspace switcher and homepage.

- The first staging check found the new Play recorder missing from the website copy list. Staging now includes it, and a regression test removes the staged file to check rejection. Both offline workers were regenerated.
- When the compact Play toolbar hid its meter, note animations could never finish. The visible toolbar now hosts the notes. The library test checks appearance and removal at 1180 × 800 and 680 × 480 and also exercises three touch layouts.
- The initial website run caught the old Studio Web click synthesis. The WebAssembly mixer now shares its resonators and strike envelope with Tempo’s native clock. Studio still sets the attack frames. All 20 voice and subdivision combinations passed the sample comparison at 220 BPM. The native and Web Tempo checks passed at 44.1 and 48 kHz, including 142 clock patterns.
- The native editor run reported 1,625 passing checks. The simulated playback bus tests covered seven cases, including separate 44.1 and 48 kHz clocks and limiting after summing. The two physical output and hardware MIDI checks above remain open for device testing. No new native binary is distributed by this merge.
