# Play and Studio pedalboard verification

24 December 2026 · [Design and walkthrough](Play-Performance-Design.md) · [Practice room preset](../Examples/Practice-room.bunla.json)

The base is `094306facd36aeffc00be7042b98dd12790ce3b3` from [the Mac routing board](https://github.com/budlion/bunla-studio/pull/60). The instrument integration is `6423f6f`, native render fixtures are `5fb31b3` and the tested Play touch correction is `164733e59b10381d5dcced4aaa7d79bf51371d3a`. Checks used Apple silicon, macOS 27.4, Xcode 27.2, Node 26.13.1 and Chrome with Playwright. These results cover development builds.

## A finger tap should open a menu

A tap on the earlier Play panel focused the MIDI input, then the document click handler immediately blurred it. Running the same touch test on a bundle built from `5fb31b3` recorded that extra blur on the first tap. The correction keeps native form controls focused. Touching the playing surface releases the control before the next performance gesture.

- Run [the touch regression](../Play/Tests/touch-dropdown.cjs) as described in [Play verification](../Play/Validation.md). Three consecutive runs passed at 834 × 1194, 1194 × 834 and 540 × 820 with the bundled panel and at 820 × 1024 with the tablet website. A further run included Simplified Chinese and English. Each covers MIDI input and channel, key count, first key, quick effects, pedal type, selected pedal and connection, then scrolling the library and cancelling by mouse and Escape. A touch on the keys followed by a computer key produced one event from each input.
- The first harness polled for an OS menu from a later browser task. Headless Chrome can already have closed the popup at that point. The regression samples the native open state during a trusted click, asserts focus survives dispatch, and uses the browser's arrow and Return keys to commit the choice. It waits for closure and layout before the next tap.
- Mac WKWebView passed the click-focus regression both inside and outside the sandbox. The tests use simulated MIDI ports. The paired iPad was unreachable and no simulator runtime was installed. A physical tap on an iPadOS system menu row and real-device MIDI remain unverified.

## Carry a preset across instruments

| Path | Result |
| --- | --- |
| Play to Web Studio | Created a two-path board, inserted on B, previewed, cancelled, applied, undid and redid. Imported the actual downloaded file into Stage and Keys, rejected a cycle, and exported the same preset. The standalone Studio HTML also loaded it offline. |
| Play Apple host | The silent WebKit probe exercised the native message bridge with an in-memory file picker. Mac arm64 and iOS Simulator builds passed with packaged resources and licenses. |
| Native Studio and Audio | Unsigned Studio Mac and iOS builds passed. The editor check recorded 1,494 passes, including the example in both native editors in two languages. The Audio window check recorded 171 passes after correcting undo focus in the inspector. |
| Signal and project checks | Play tested all 13 processors and Blend numerically at 44.1 and 48 kHz. Studio web checked 16 nodes, Blend at 0%, 35% and 100%, feedback and size rejection, v3 and v4 projects, and PCM16 agreement between playback and export. |
| Adjacent behavior | Play accessibility, instrument library, browser and offline suites passed. Web tests passed 47 Node and 16 Python cases. Offline Studio opened from disk with the network disabled. |

The hosts share connection rules and parameters. These tests do not establish identical sound between the Web Audio, WebAssembly and native processors. Physical controller latency, listening checks and the system file dialogs still need hands-on review.

## Rendered views

[Play, 1300 × 850](images/Play-Pedalboard.png) · [Web Studio, 1194 × 834](images/Studio-Pedalboard.png) · [Native Studio, 1194 × 834](images/Stage-Pedalboard.png)
