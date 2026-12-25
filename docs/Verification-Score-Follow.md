# Instrument follow in Play and Studio

Tested code `0a39329224964b503facab72ae1fcf42f71d3e04` on base `feaf5b85f2acf52b91df6887c624fae5ad692eaa`. See the [reader decision and input rules](Live-Score.md#instrument-follow-v2). The musician can now locate a note on an instrument, practice a short passage and return to the score without editing the project.

## How to repeat

Open Live Score in Studio with a project containing notes. In Play open Score and import a local MIDI or MusicXML exercise. Choose Practice. Select a part if needed. Switch the surface between guitar and piano, press **N** or use the layers button, then try the markers on screen. The solid marker is the current target. The outline previews the next attack. The switch changes the diagram and leaves the sound with the host.

| Case | Checked behavior | Local evidence |
| --- | --- | --- |
| F1 | A scale fits three rows of four measures and twelve frets at 1360 × 860. A wide piano part uses two clefs. Dense or narrow pages show fewer measures. | Inspected rendered pages and tested row boundaries through 32,768 bars. Checked controls at widths down to 320 CSS pixels. |
| F2 | A valid MusicXML string and fret win. Another string with the same pitch also advances practice. A pitch outside the neck can be played on the piano. | The reader test exercised both F4 positions, an open string, an out-of-range note, black keys and a chord. |
| F3 | Switching instruments keeps the target. A folded surface accepts input. The four label choices, preview toggle, demonstration and fading loop affect only the current session. | Browser taps, keyboard input and simulated pitch events passed. Rapid release before sound readiness left no held note. |
| F4 | Both hosts load the new resources offline. A failed import retains the previous document. | Web and single-file tests passed for both apps, including PDF comparison, worker recovery and transport. Offscreen macOS WKWebView drew both canvases and advanced the target in each host. |
| F5 | Native shells contain the same tested resources. | Unsigned Debug builds succeeded for Play and Studio on arm64 Mac and arm64 iOS Simulator. Compared both Play HTML files and both sets of Studio reader assets byte for byte. |

### Actual browser captures

[Purple guitar, 1360 × 860](images/Score-Practice-Guitar.png) · [Light piano, 1360 × 860](images/Score-Practice-Piano.png) · [Narrow guitar, 320 × 568](images/Score-Practice-Narrow.png)

The screenshots use a local scale exercise. Run `node --test website/checks/score.mjs` for the pure checks. Follow the [contributor instructions](../CONTRIBUTING.md) for the shared browser tests. Both refreshed handbooks passed the page and link checks.

## Review and limits

Claude Code contributed the pitch mapping and Antigravity contributed pagination. Codex integrated the reader, visuals and controls. A second code review identified the asynchronous release race. The layout favors readable symbols over forcing four measures into a narrow row. Closing the reader releases preview notes. No new project format, remote access or recording is required.

These checks used simulated input and local builds. Physical iPad touch, hardware MIDI latency, fingering comfort and audible playback quality still need a playing session. No release or integration gate is claimed.
