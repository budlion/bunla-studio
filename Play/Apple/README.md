# Bunla Play for Apple platforms

The standalone SwiftUI app runs the same local practice panel on iPhone, iPad and Apple silicon Macs. It has no dependency on the Studio app or its document store. The two targets are `BunlaPlayMobile` (iOS 17, device families 1 and 2) and `BunlaPlayMac` (macOS 14, arm64).

The system document picker imports and exports individual pedalboard JSON files. The Mac sandbox grants read/write access to user-selected files. The page sends a dialog token and, on export, JSON data through the trusted main frame. It cannot choose a filesystem path. The offline WebKit test replaces the picker with an in-memory round trip.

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

On macOS, WebKit starts a networking process even for this local page. The Mac sandbox grants outgoing client access for that process. Play keeps the page, samples and exercises in the app. The navigation policy, content rules and page policy still block remote content. The Mac target has no incoming network or microphone entitlement.

The native bridge accepts requests only from the bundled main page. On Mac and iPad the host waits for both page load and foreground activation to request discovery once per page. On iPhone the player chooses Connect. Discovery sends `{type:'list'}` to `window.webkit.messageHandlers.playMidi`. Selecting an input sends `{type:'connect',id}`. An empty ID clears the selection while retaining discovery. Disconnect sends `{type:'disconnect'}`, closes the input port and stops scanning. Returning from the background respects an explicit disconnect.

The Mac host reserves space for system window controls and a native Quit button. The local page can report its display language, but only native code can quit the app. iPad uses the device idiom even when Split View gives it the width of a phone.

The app provides input only. It never opens a MIDI output or asks for microphone access. Stable IDs use the endpoint's signed Core MIDI unique ID, independent of its label and current handle. Missing, ambiguous and offline identities are excluded. Unplugging removes the input, allowing the page to cancel held contacts. A returning device must have the same ID. Leaving the active scene triggers Panic and suspends the port. Returning restores only a previously requested session.

The bridge sends structured arguments to `window.playMidiDevices(rows)`, `window.playMidiReceive(id, bytes)` and `window.playMidiError(message)`. It accepts MIDI 1.0 note on/off, control change and pitch bend, preserving channel and byte order. The shared panel applies channel selection and scoring. Each new port invalidates callbacks from its predecessor. The bridge also rejects stale callbacks and wrong-source events.

## Verification record

All three cases passed with Xcode 27.2 and XcodeGen 2.49.0. The [validation record](../Validation.md) identifies the offline page. Build checks also inspect app icon registration, the privacy manifest and the native architecture. See the [release guide](../../docs/RELEASING.md#bunla-play) for the separate Mac packaging and beta channels.

| Case | Evidence |
| --- | --- |
| A1 · Protocol | Synthetic Core MIDI event lists cover channel 16, zero velocity, release, pedal data and pitch bend. System, pressure, program and SysEx messages are filtered. Malformed requests, alternate URLs and subframes are rejected. |
| A2 · WebKit | A temporary store and a sandboxed test app with its own persistent store exercise active-only discovery, empty lists, hotplug, named ports, cycling, same-name replacement, return by ID, batch order, stale events, blocked navigation, interruption, explicit disconnect, language changes and library access. A simulated termination exercises recovery at minimum size. Both use a mock MIDI service with sound disabled. |
| A3 · Build | The isolated script checks macOS arm64, the generic iOS Simulator SDK, minimum OS versions, device families and the bundled page and licenses. |

These checks cover development builds. Physical controllers, iPhone and iPad execution, visible native window behavior, accessibility, audio quality, hardware latency, OS interruption behavior and progress across app upgrades still need validation. Signing and distribution are outside this check.
