# Bunla Audio 3.2.5 · Mac playback and routing

## Reproduction and decisions

The baseline is 97dd565, following the App mixer console and M4 playback changes. On a 780-point window the fifth and sixth strips were out of sight. A Mac keyboard volume change did not move any control. Choosing a player in Routing could fail before capture, and every discovery exception was presented as missing permission.

- Keep Master on the right. Use the actual viewport to calculate the range. Buttons, the range menu and horizontal scrolling share one bank. A binding to the leading lazy item alone sometimes reported the first bank after moving to the last one. Test both directions with a real key window.
- System controls the current default Mac output. Observe changes through Core Audio and read back the result after a write. A device or control change invalidates a pending gesture. A fixed-volume device disables editing. Undo of a mixer operation must never write hardware volume. Master notes use existing post-fader peaks and stop on mute. Reduce Motion suppresses them.
- A cable represents recording or monitoring. To redirect the original playback, open the source in App mixer and start Route explicitly. Opening the strip does not grant access, pin it or take over playback.
- For a matching active client on macOS 14.2+, capture just that app using an unmuted private stereo process tap. The private aggregate has no physical device. The callback copies into the same bounded queue used for hardware input. Conversion to 48 kHz and mixing run off the callback. Stop cancels the child worker and drains inputs before finalizing a take. App identity, stream identity and format changes interrupt capture.
- Retain scoped ScreenCaptureKit discovery for older systems, unmatched or idle clients and deliberately selected system audio. Display the underlying code. A failed tap cannot broaden the source or switch to a global capture. Never mute an app for a recording. No project, routing preset or driver migration is required. Reverting the capture adapter restores the previous discovery path.

## Reproducible tests

1. Run `bash Tests/editor.sh`. The synthetic cases cover scope, denial, cancellation boundaries, channel order and malformed buffers. At 44.1 and 48 kHz, verify both channels throughout the recorded region across multiple buffer slots. Confirm the temporary player survives refresh and does not become a favorite. Check stale volume writes and fixed devices.
2. Run `bash Tests/audio-window.sh` in a logged-in Mac session. Six fixture players start at 1220 points. Check Master signal, mute, undo, solo and switching layouts. At 780 points, go forward, select IINA, return to Music, repeat with QuickTime and Spotify, then check all six routes. Confirm the toolbar edge is pixel-identical with the canvas. Close and reopen with a pending take.
3. On a Mac with an authorized interface, compare the default output before and after a small reversible change. Verify the notification, readback, initial mute state and restoration. Use a dedicated audio producer and include only its own process ID in the private tap. Check both channel lengths, the known peak ratio, lack of interrupt and teardown. Do not record another application during this test.

## Local observations

On Apple silicon with the macOS 27.2 SDK, all 963 initial editor checks passed. A title-bar gradient varied by a single 8-bit step at the join. A three-point solid edge fixed the original strict comparison. A window test lost focus while another diagnostic ran. The test now checks input focus and is run separately.

The first fixture passed 51 checks four times. The strict SDK check then rejected the old named coordinate space. Repeated window launches exposed intermittent stalls when scrolling to a leading strip already in view. The final implementation measures the horizontal scroll view directly, uses distinct target IDs and aligns a new strip on the advancing edge. Four consecutive runs passed 53 checks each, including two round trips per launch, the exact toolbar color comparison, master mute and reopening a pending recording. Both macOS and iOS Simulator SDK 27.2 passed the strict API check. Screenshots use generated signals and a simulated system level. The operating system volume test was run separately.

The physical M4 exposed the default output and four listener registrations. A one-percentage-point reduction notified the observer and read back correctly. Restoration matched the original snapshot exactly, including mute. No physical keyboard key was pressed.

The first probe blocked while attaching the callback and delivered no frames. A diagnostic on a control queue with a responsive main run loop received 59,392 and 59,904 frames per channel in two consecutive runs. Both used its own faint 440 and 660 Hz signals. The tap returned half the generated amplitude on both channels. An initial absolute cutoff rejected the right peak at 0.000049999995. Rechecking both logs for nonzero bounded signal, a 2:1 ratio within 1%, equal lengths and no interruption passed. These runs measured the private input adapter, not Spotify playback or acoustic fidelity. Physical hot unplug, login after restart and a live two-interface session require separate checks.

## Standalone workspace switch

23 December 2026 · [Tested implementation](https://github.com/budlion/bunla-studio/commit/a2a9911665356969e74b81bec45451642b695090) · Base `6109426` · [Three-way design review](https://github.com/budlion/bunla-studio/issues/20#issuecomment-7960784517)

The menu concealed the second workspace. Two adjacent title-bar buttons now share a sliding selection and show the state of each desk. The narrower center control changes the mixer layout. This leaves the native window controls and drag area in place. The embedded Studio sheet retains its title menu. Both standalone buttons write the existing session selection, just like ⌘1 and ⌘2. No audio permission, route or format change is part of switching views.

Run `bash Tests/audio-window.sh` with an active Mac desktop. The first prototype missed the initial title-bar click. The revised fixture captures the starting view and clicks plain native buttons at 1050 and 780 points. Verify the patch, selection, rack settings, all six simulated meters and a pending take across switches. Inspect the English and Chinese console at 720 points and the title-bar edge in light and dark skins.

The revised window fixture passed all 78 checks on launch and on a second launch. The compact Chinese and English labels fit, the master stayed pinned, and the color comparison passed in both skins. The strict API check passed on macOS and iOS Simulator SDK 27.2. These checks use fixture applications and a simulated system volume. The hardware observations above are separate.

### Fast input regression

Further launches exposed a focus interruption and an intermittent missed switch. In the instrumented fixture the target stayed centered and the window was active. The old test sent mouse down directly to the window with mouse up already queued. Replaying 24 selections through AppKit's event queue with separate gesture IDs and a 35 ms press delivered 120 of 120 selections over five runs at intervals from 155 to 310 ms. A drag in the older fixture also missed its target. The final fixture now delivers drag events in order through the same queue, uses the fixture's own layout preference on startup and reacquires focus before input.

Run `bash Tests/audio-window.sh` in an active desktop session. Twelve rapid layout clicks check the saved preference on a fresh desk. Twelve rapid workspace clicks at 780 points check the selected channel, all six meter identities, the limiter and idle capture. Each sequence starts a new click every 210 ms, shorter than the 260 ms selection animation. No production gesture handler or animation duration changed during this test correction.

Four consecutive launches passed all 102 checks each, including both rapid sequences, fader and pan undo, and restoring a pending take after reopening.
