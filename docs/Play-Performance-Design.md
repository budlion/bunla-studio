# From Play to a Studio track

Build the sound on an instrument, then carry the pedalboard into a session. Try [Practice room](../Examples/Practice-room.bunla.json). Overdrive feeds an amp. The direct signal goes to A. A second path goes through EQ and reverb to B. Blend keeps 65% of A and 35% of B. Turning down B leaves the amp in both paths.

![Play with a parallel board above the keyboard](images/Play-Pedalboard.png)

1. In Play choose **Board → ••• → Import**. Load the example. Use **Fit** to see the two paths. Move Blend, then switch the reverb off and back on. **Audition** changes what you hear while playing. **Apply** saves the board for this instrument. **Save a copy** exports just the board.
2. Open **Stage** or **Keys** in Web Studio. Choose the target track and open **Board**. Import the copy. Collapse the canvas to reach more strings or keys. Compare, apply and undo once.
3. On native Studio use **FX Board** in **Play instruments** or **Instrument board** on a selected track. In Audio or the embedded Mac mixer use **Graph** on an app or send. Open **… → Load board**. Review the destination and apply. For a dry recording, apply to the monitor send only.

![The same preset in Web Studio on a guzheng track](images/Studio-Pedalboard.png)

## Decision and scope

The owner requested a common editor across Audio, Play and Studio. Reuse the effect definitions, connection rules and saved values. Keep system audio capture, keyboard ownership, lessons and project lifecycles with their hosts. Import makes an independent copy. No other running app changes when a player loads a board. The Studio home screen and the old practice chain remain available.

The design review considered an ordered chain with placeholders for unknown effects and an append-and-preview workflow. Neither describes how to retain a branched return safely on a different track. Codex selected explicit replacement in a draft, rejection of unsupported nodes and one host undo for applying an instrument edit. Claude Code contributed the graph layout approach. Antigravity contributed the tactile knob treatment. Both informed the review. A board preset has no instrument selection, tuning, notes, MIDI device, hardware output or permission state.

| Destination | Runs the board on | History and recovery |
| --- | --- | --- |
| Play on Web and the offline Apple hosts | One instrument through Web Audio before the existing output protection | Local board per instrument. **FX** keeps the session's three-slot chain. Use **Use original rack** to return. |
| Studio performance on Mac and iOS | Live touch, keyboard and MIDI voices for the selected instrument through native DSP | The performance song keeps its own settings. The microphone has no instrument board. |
| Studio production on Mac and iOS | Selected part, playback and export through native DSP | The desk previews an excerpt of existing notes. Apply checks the original part and revision before saving. A silent track can be configured before notes are added. |
| Studio on Web | The selected instrument through the same WebAssembly path for monitoring, playback and WAV | The project owns history. Instrument changes keep the surface and MIDI connection when possible. |
| Audio and the Studio audio workspace on Mac | One app upstream of its fader or one send | Existing graph drafts, capture locks and routing history apply. |

An active board takes the place of the earlier insert chain. Bypass passes dry audio. Choosing the original sound restores the preserved chain and its scene changes. The native and browser engines implement the same controls, with different signal processing. Expect differences in stereo image, distortion and tails. In particular Web Studio processes the instrument before panning. Shared values do not guarantee sample-identical output.

## Transfer and failure behavior

The version 1 JSON board is limited to 65,536 bytes. It stores a nonempty name up to 256 UTF-8 bytes, bypass, output ID, and at most 16 nodes including Blend. IDs are unique positive integers. Source 0 is the instrument. The empty socket marker −1 is legal for unused B inputs and disconnected drafts. An applied Blend needs two different sources. Each branch must reach the output without feedback. Unscaled coordinates, effect kind, ordered parameters, bypass and source IDs travel with each pedal. Repeated kinds retain distinct IDs. Dragging a pedal changes layout. The input menu changes wiring.

The Mac file picker in Play grants access only to a user-selected file. The offline WebView sends data and a dialog token through its main frame. There is no path or command supplied by the page. On Web, import reads the selected JSON file locally. Malformed data, invalid parameters, missing connections, feedback, unsupported versions and excess nodes cannot replace the active board. A canceled audition returns to the installed sound. Undo within the open editor affects its draft.

Studio uses project version 4 only while a board is attached. Plain projects still use version 3. Web JSON wraps a board score to prevent old readers dropping the board. The project limits delay, chorus, flanger and reverb to 64 nodes in total. Keep the original before moving to a previous app. Save the board separately, restore each original rack, and save a fresh project copy to return to v3. Keep native recordings and plug-ins in their original project.

## Verification

- Run `python3 Play/package.py` and `node Play/Tests/board.cjs` with Playwright available. The test builds the example by clicking the editor, checks a 35% return, audition isolation, persistence, undo, redo, invalid-cycle rejection, import and re-export. Set `BUNLA_PORTABLE` to a packaged Studio HTML path to test a file launch too. Both images above are instrument panels rendered in Chromium.
- `node website/checks/board-engine.mjs` checks signal flow and project exchange. `bash Play/Apple/Tests/check.sh` runs a silent Mac WebKit probe with a simulated MIDI device and test file picker, then compiles both Apple targets. The native editor checks exercise persistence failure, stale focus, tails and part history. The Audio window checks cover switch and knob undo.
- These checks do not measure physical MIDI latency, speaker output or the feel of a physical iPad. Compare output levels before live use. Hardware tests and listening comparisons remain separate from numerical checks.
