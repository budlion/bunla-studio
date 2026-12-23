# Bunla Play for Apple platforms

The standalone SwiftUI app runs the same local practice panel on iPhone, iPad and Apple silicon Macs. It has no dependency on the Studio app or its document store. The two development targets are `BunlaPlayMobile` (iOS 17, device families 1 and 2) and `BunlaPlayMac` (macOS 14, arm64).

## Build and verify

Use an Apple silicon Mac with Xcode, its iOS Simulator SDK, XcodeGen and Python 3. From the repository root, run the following after each change to the web sources or sample bank.

```sh
python3 Play/package.py
bash Play/Apple/Tests/check.sh
```

The first command prepares `Play/Bundle` from local files. The second runs the native checks, builds both Debug applications with code signing disabled and compares the packaged HTML, LICENSE, NOTICE.txt and FluidR3-License.txt byte for byte. It needs a desktop session for the offscreen WebKit test. It creates a temporary directory and removes it on exit. Set `KEEP_PRODUCTS=1` to inspect the generated project and products in the printed directory.

For an editable Xcode project, generate it beside the specification after packaging.

```sh
cd Play/Apple
xcodegen generate
```

The spec references `../Bundle` as a folder resource. Generate the project in place so the relative resource path stays valid. Changes to Play can be rolled back independently by restoring its sources and repeating the packaging and project generation steps.

## Input and privacy

WebKit loads only `Bundle/index.html` and can read the containing resource folder. It blocks external network resources, subframe navigation and new windows. The inline page also carries an offline content security policy. Practice state uses the app's persistent WebKit data store. A failed page load offers a retry.

The native bridge accepts requests only from the bundled main page. The Connect action sends `{type:'list'}` to `window.webkit.messageHandlers.playMidi`. That starts discovery. Selecting an input sends `{type:'connect',id}`. An empty ID clears the selection while retaining discovery. Disconnect sends `{type:'disconnect'}`, closes the input port and stops scanning. Core MIDI client initialization is deferred until requested.

The app provides input only. It never opens a MIDI output or asks for microphone access. Stable IDs use the endpoint's signed Core MIDI unique ID, independent of its label and current handle. Missing, ambiguous and offline identities are excluded. Unplugging removes the input, allowing the page to cancel held contacts. A returning device must have the same ID. Leaving the active scene triggers Panic and suspends the port. Returning restores only a previously requested session.

The bridge sends structured arguments to `window.playMidiDevices(rows)`, `window.playMidiReceive(id, bytes)` and `window.playMidiError(message)`. It accepts MIDI 1.0 note on/off, control change and pitch bend, preserving channel and byte order. The shared panel applies channel selection and scoring. Each new port invalidates callbacks from its predecessor. The bridge also rejects stale callbacks and wrong-source events.

## Verification record

All three cases passed on the local development changes over `69c9cd6` using Xcode 27.2 and XcodeGen 2.49.0. An initial run caught an unsupported WebKit network rule. Splitting the rule by protocol restored the panel. The package check also caught a project product name mismatch, corrected for both targets. The checked inline HTML had SHA-256 `bc46e0c5df5cae34d1abe06299bade0c0a7dcfaef7dc3f4be29ba84048848360`.

| Case | Evidence |
| --- | --- |
| A1 · Protocol | Synthetic Core MIDI event lists cover channel 16, zero velocity, release, pedal data and pitch bend. System, pressure, program and SysEx messages are filtered. Malformed requests, alternate URLs and subframes are rejected. |
| A2 · WebKit | An offscreen Mac web view runs the packaged page in a temporary store. The test uses a simulated MIDI service and switches Sound off before input. It checks explicit Connect, no initial discovery, quoted names, same-name replacement, return by ID, batch order, stale events, blocked navigation, scene interruption and Disconnect. |
| A3 · Build | The isolated script checks macOS arm64, the generic iOS Simulator SDK, minimum OS versions, device families and the bundled page and licenses. |

These checks cover development builds. Physical controllers, iPhone and iPad execution, visible native window behavior, accessibility, audio quality, hardware latency, OS interruption behavior and progress across app upgrades still need validation. Signing and distribution are outside this check.
