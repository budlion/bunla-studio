# Unified audio engine for Mac

**Decision accepted for implementation · #20 · base 69c9cd6**

A musician routes a player to headphones in App Mixer and uses the same player in Routing. Starting a take must leave exactly one audible copy. Stopping the take must leave playback alone. The optional virtual send must follow the same choice of signal. Both the standalone app and the Studio panel use this engine.

## Scope and success criteria

The previous ownership check rejected any player already in App Mixer. Removing that condition alone would allow two taps and two audible paths. This iteration establishes a single owner per app and a single capture plan per session. It ships the playback-first path, including mixed hardware and independent app sources. The cross-process capture lease stays exclusive. No new driver, daemon, framework, entitlement, preference, score field or preset version is required. Mobile and web retain their current engines.

- **UA1** One live connection can supply both headphone playback and a stereo take. The app appears once in Overview. Its output and connected buses remain visible. Record, share or both require an explicit Start or confirmation.
- **UA2** The app and master controls affect every consumer of that player. Routing levels and mutes affect only downstream buses. Keyboard or hardware volume stays outside the recording path.
- **UA3** Stop, cancel or close detaches the take without interrupting playback. Restore, identity loss or output failure of a required player stops the dependent session, ends publication and retains any valid take. No implicit restart, fallback to system capture or change of default device.
- **UA4** A second monitor, ambiguous owner, system mix collision, return path or app takeover during a take fails closed. An unrelated monitor and an unrelated app route may coexist.
- **UA5** Preserve the established recording budget, timing and conversion behavior. Verify stereo ordering and duration at 44.1 and 48 kHz and test silence across mute boundaries, late callbacks and repeat starts.

## Architecture and ownership

```text
Mac UI / Studio panel / menu
           │
    LoopSession3 ── exclusive capture lease
           │
    capture plan per session
           ├─ app with active route ── existing Core Audio tap → app DSP ──→ hardware 1–2
           │                                                    └─→ bounded stereo copy
           ├─ other selected apps ─── exact process tap or scoped capture    │
           └─ interface inputs ────── selected channels                      │
                                      ↓                                      ↓
                             timestamped inputs at 48 kHz ←── serial rate conversion
                                      ↓
                           source → cable → bus → WAV / explicit virtual send
                                               → monitor for independent paths only
```

PlaybackDesk3 owns each live connection and an identity-bound feed for its lifetime. LoopSession3 owns the immutable selection of feeds and one short-lived subscription per selected player. A new connection creates a new object even if the bundle identifier, PID and device UID are identical. Compare retained object identity at activation. Never use a favorite, meter, title or app name as authority. Independent consumers share the existing bus mixer. No PCM crosses a process boundary except through an explicitly started output.

| Request | Decision and reason |
| --- | --- |
| Wired, stable player with record arm or confirmed send | Pin its connection. Remove this ID from both capture discovery paths before any wait. |
| Wired player feeding any monitored bus, even a muted cable | Refuse with instructions to turn Monitor off. Playback is already audible. |
| Active player with only dormant destinations | Ask for an arm or send. Do not subscribe to an unused signal. |
| Whole-system capture with redirected playback, or interface input also used as playback output | Preserve the conservative feedback guard. |
| Same app already captured independently | Refuse takeover until Stop. A change of tap muting during a live recording would change consent and timing. |
| Another app, separate input or unrelated monitored bus | Keep the existing adapter, device checks and graph limits. |
| Unavailable virtual device, self, receiver in outgoing mix, detected return | Keep all existing publication and endpoint validation. A receiver exclusion is a graph check, not access control on the virtual device. |

## Transaction and failure model

1. On the main actor, validate the graph and available apps, resources, owners and publication. Claim the existing lease. Reserve the plan before permission or device discovery can suspend. Keep normal player controls available.
2. Prepare the bounded mixer and converters off the audio thread. Start only independent input adapters and any confirmed publisher. The mixer emits silence before its origin. A cancellation during permission, setup or publication unwinds the same session.
3. Recheck every pinned owner before activation. Attach all consumers or roll back partial attachment. Establish the common host-time origin and publish the running state without suspending between these steps. UI status comes from the running plan only.
4. On Stop, set the recording cutoff and close the virtual read path, detach producers synchronously, cancel startup and polling, then drain workers off the main actor before sealing WAVs. Ignore errors belonging to a different mixer. Release ownership only after playback and capture are both idle.
5. Restore and device failure converge on one invalidation path, including during startup. Stop a dependent take before releasing its owner. Losing the last solo that was keeping a linked player silent must not silently expose that player. Report the interruption in the existing transport. Do not discard pending exports or alter unrelated players.

## Timing, memory and privacy

- Copy the two post-DSP planes before physical format conversion. Keep app effects, per-route limiter, master gain, mute and solo in the same order as playback. Routing source, cable and bus adjustments follow. Hardware clipping, system volume and the bus sum limiter can change the final level. No bit-identical speaker promise.
- Carry the HAL input host stamp for the first frame. Use the existing bounded timestamp fallback if a driver omits it. Use the actual negotiated rate. Convert on the input worker and preserve the mixer’s 3,840-frame alignment buffer for downstream reads. No extra buffer is inserted in the headphone path.
- Limit a subscriber to 64 slots of 1,024 stereo Float32 frames, about 512 KiB of sample storage, plus conversion buffers and metadata. Eight selected applications bound slot storage to 4 MiB. Keep the existing 96 MiB recording ceiling and eight-bus limit. No ring or converter for a playback-only player.
- The HAL writer may try a short critical section once. No wait for control work, file writes, conversion, mixer lock, UI or heap-backed sample storage allocation in this branch. Copy while the subscription is protected. A missed handoff cannot block output. Queue exhaustion or invalid data signals a capture fault on a separate queue. Detach waits for any in-flight writer on the control side. A fixed delay cannot guarantee quiescence.
- App mute, zero gain, solo exclusion and master mute close the branch independently of the playback fade. Advance the generation on both edges. Reject stale queued frames at the mixer, reset conversion history at the boundary and invalidate pending publication on affected lanes. Continue the silent timeline. Previously committed take audio stays intact. Samples already handed to a receiver cannot be recalled.
- Presets and Undo store parameter changes as before. Neither can recreate an audio owner, make a new recording or renew a share. Require fresh consent after failure. Do not log bundle lists, audio or device serial numbers.

## Interaction

Use the existing workspaces. A wired player has one Overview row and a playback path plus its live bus paths. The playback fader controls the linked audio. Routing stays available for independent downstream trims. Before Start and in the share confirmation explain that Mixer changes affect the take or send. Show the linked state in English and Simplified Chinese, including accessibility descriptions. Status must distinguish a prepared cable from an active take. No new dashboard.

## Design review and external references

Codex owns the decision. Claude Code proposed a reusable lease with a pre-fader branch and deferred reclamation. Antigravity proposed post-processing fan-out with separate local mute. Cross-review identified privacy risks when inaudible material remains live and lifetime risks during stalled callbacks. We chose the processed signal, common mute semantics, pinned object identity, explicit detach and generation checks. A second tap adds identity drift and duplicate monitoring. A new system service would introduce IPC, installation and failure recovery without being necessary for this path.

ARK is excluded by cost. [Rogue Amoeba’s licensing overview](https://www.rogueamoeba.com/licensing/) describes SDK documentation, Swift and Objective-C examples, device changes and multi-process clients. Its public description supplies scenarios, not a verified implementation contract for Bunla. No SDK or sample code is needed.

| Behavioral reference | Bunla decision |
| --- | --- |
| [Loopback sources](https://www.rogueamoeba.com/support/manuals/loopback/?page=sources) and [monitor latency](https://www.rogueamoeba.com/support/knowledgebase/?product=Loopback&showArticle=AppLatency) | Test for a single audible path. Keep direct playback when recording. |
| [SoundSource application controls](https://rogueamoeba.com/support/manuals/soundsource/?page=application-adjustments) | Keep app and physical output controls distinct. Check output loss. |
| [SoundSource permissions](https://www.rogueamoeba.com/support/manuals/soundsource/?page=permissions) | Test denial and cancellation. Request existing Mac permissions only for selected adapters. |
| [Apple Core Audio taps](https://developer.apple.com/documentation/coreaudio/capturing-system-audio-with-core-audio-taps) | Keep the existing macOS 14.2 availability check and public APIs. |

## Verification, deployment and rollback

1. Run deterministic tests against the planner, render callback, converter, mixer, WAV and virtual read path. Inject stale owners, mute transitions, simultaneous clients, delayed drains and cancelled startup. Assert the second tap and capture fallback sets are empty for the shared ID. Run the existing native editor checks and isolated window checks. Verify both languages and compact layouts.
2. On an authorized Mac, use only a diagnostic client. Compare playback alone with recording enabled at matched buffer sizes. Check callback time and dropouts, one output copy, mute, unplug, sleep, restart, cancel, sharing and export. Include a 44.1 kHz output-only DAC and a 48 kHz duplex interface. Record actual observations separately from synthetic results. A blocked audio callback, unexpected destination, stale audio after a gate change or duplicate monitor blocks rollout.
3. Integrate both Mac hosts together. There is no data migration. To roll back, restore the same-app exclusion before making any subscriptions, then revert the bridge and linked indicators together. Never switch a running take to another adapter.
4. Future work requires separate designs for capture-first migration, reliable multi-process identity changes, automatic reconnection with explicit reauthorization and persistent virtual outputs. Those changes must preserve the one-owner invariant and pass the same tests.
