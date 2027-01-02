# Play MIDI response

Apple silicon, macOS 27.4, Xcode 27.2. Baseline `abb726d6a889464187eb519a92abcc429f7e492d`, tested source `7e50470db3b712ade14f7ecbf5d327691e69a814`. Local arm64 build 1.1.1 (7).

## First note and sustained input

The offline bank is loaded at startup. Play now prepares the audio graph on keyboard connection and decodes the selected instrument in small idle tasks, starting near middle C. A live note can request an unprepared sample immediately. Only the keyboard and meter repaint waits for a frame.

- Run `python3 Play/package.py`, then `node Play/Tests/midi-response.cjs` with Playwright and Chrome. Optionally pass the path to an earlier offline HTML file. In five paired runs the synthetic four-note burst went from three synchronous sample decodes and four inline meter writes to zero of each. All four starts were scheduled immediately. Sustain, release, unplug and stale input passed.
- In a separate offscreen WKWebView fixture, use the Mac host with a mock MIDI service, visible document state and a disconnected destination. A hidden document correctly ignored the initial probe. After 1.3 seconds of connected idle time, measure from the native fixture sending an input to the JavaScript buffer source start request. Each run used a fresh process and 15 isolated key presses. The previous installed 1.1.0 panel took 395, 399 and 401 ms for the first request. The pre-change branch took 466, 419 and 400 ms. The signed candidate panel took 2, 1 and 1 ms. Subsequent requests across the three panels took 0 to 3 ms at millisecond resolution. No notes remained held.
- These results exclude keyboard hardware, any delay before the native callback, audio rendering, interface buffering and monitoring. They do not predict physical key-to-speaker latency or a strike made while the graph is still starting. For a persistent delay compare wired direct output and the same output with monitoring enabled, keeping the instrument and effects constant.

## Delivery checks

The Apple host suite passed the simulated input, interruption, sandbox, take and bundle checks including Mac and iOS Simulator builds. Browser, library, touch pickers, effects and offline recovery passed. The first accessibility runner hung after its four cases passed. The independent rerun completed normally across all four sizes. Verified the arm64 bundle, matching entitlements, notarization, stapled ticket and Gatekeeper. Compared the reopened local app to the signed kit and retained a verified rollback copy. No public release.
