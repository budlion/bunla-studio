# One performance mode for Bunla Play and Studio

Discussion for the next product decision. The [Mac effects graph](FX-Graph.md) can ship independently. No changes to the Studio home screen, current projects or Play are required to try the Mac graph.

## What a player should experience

Open the guitar in Play, choose a sound, put drive before the amp and adjust the tone. Open a Studio track in Performance with the same saved preset. The strings, knobs, bypass states, selected sound and response should be familiar. Routing into the track, recording and accepting a take belong to Studio. Closing Performance should return to the same bar, track and selection.

**Recommendation.** Treat Play as the standalone host of one performance module. Give Studio the same module in its existing performance destination. Give each host an adapter for the services it owns. A shared preset can be opened explicitly on either side. Opening Studio must never take over a running Play session or silently replace an existing track sound.

## The boundary in this build

| Host | What it runs today | What can be reused |
| --- | --- | --- |
| Audio and Studio’s Mac audio workspace | The same SwiftUI app and send inspectors, graph validator, native DSP and patch editor | Pedal geometry, labels, routing rules, bounded parameters and test cases |
| Play on Mac, iPhone and iPad | Local WebKit surface, native MIDI bridge and Web Audio engine | The same offline instrument surfaces and lesson logic as Web Play |
| Web Play | Browser MIDI where available, three serial slots from five effects with one macro per slot | The existing fast-start presets and validated gestures |
| Studio performance | Native Stage instruments, track pedals, transport, editing and recording | Host routing, track ownership, keyboard shortcuts and project undo |

The graph processes a selected app or a source-to-bus send. A track insert must instead follow its instrument through monitoring, playback and export. Applying the entire Mac output to a track would capture unrelated sounds and risk a feedback loop. An instrument must work without system capture or a microphone prompt.

## Recommended sequence

1. **Share the contract.** Version a portable preset with instrument ID, layout, tuning, performance settings, stable effect IDs, ordered input pins, explicit units, bypass and optional placement. Validate before activating. Strip device IDs, routes and permissions. Keep legacy Play macro values in a supported legacy mode until a tested conversion exists. Leave unsupported presets unchanged and offer a dry audition.
2. **One performance surface.** Share the instrument catalog, lesson verifier, MIDI mapping, control order and pedal definitions. Pilot the guitar offline. Reuse the local Play instrument surface with a typed event bridge in Studio, with Web Audio and automatic MIDI opening disabled inside that host. Render through the Studio engine. Measure latency before extending to other instruments. If the bridge misses the target, keep the native surface and consume the same definitions and interaction tests.
3. **One input owner.** The active host owns MIDI and sound. Transfer held notes, sustain and mapping within a session or send note-offs before disconnect. Close the prior listener before activating a new one. Ignore stale events. Do not transfer a device silently between running applications. Preserve hot-plug recovery and the user's preferred keyboard.
4. **One sound per preset.** Compare parameter curves, headroom, dry gain, impulse response, tail length and sample-rate behavior across the implementations. Different existing EQ and compressor algorithms require an explicit version. For sound-critical presets, use the same DSP kernels behind native and Web Audio adapters before promising sonic parity.
5. **Commit explicitly.** Audition in memory. Only an accepted take or preset changes the selected Studio track, in a single undoable transaction. Reject a stale track revision, an unsupported preset or a failed save. Retain the previous project and the standalone preset. Do not render both the monitor chain and the saved chain on export.

## Design review and acceptance

Claude Code favored a common control footprint and a detail drawer. Antigravity proposed compact pedals and a shared embedded instrument surface. Both flagged dual MIDI ownership and unreadable controls at reduced scale. Codex chose visibly different hardware and direct controls with a persistent precision inspector. Preserve one performance contract and adapt its controls to the device. A literal copy of the Mac window on a phone would make the ports too small.

- On Mac, drag or use the keyboard, inspect exact values and use Shift for fine adjustment. On iPad, enlarge touch targets, allow simultaneous notes and control movement and keep the instrument available while adjusting effects. On small phones, focus one pedal at a time. Keep a tap-based wiring alternative.
- In an offline test, change view with a held chord and sustain. Check one MIDI listener, one sound per note, no stuck notes, unchanged device choices and no duplicate outputs. Compare the incremental input-to-render latency against the existing host under load.
- Open the same preset in all hosts at 44.1 and 48 kHz. Compare measured output and re-opened state, including unsupported effects, muted branches and cancellation. Test both project rollback and a clean export. Keep the current performance view available until these tests pass.

Implementation references include [Play hosting](../Play/Apple/Sources/PlayApp.swift), [Play effects](../website/play/effects.js), [Web Audio](../website/play/instrument.js), [Studio instruments](../Sources/Instrument.swift), [the track pedalboard](../Sources/Pedalboard.swift) and [the app and send graph](../Sources/FXGraph3.swift).
