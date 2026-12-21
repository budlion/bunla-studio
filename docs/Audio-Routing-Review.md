# Recording, transcription and routing

Architecture and feasibility review · 21 December 2026 · Baseline a7d999b · Studio 3.2

## Follow-up after 3.2.1

The [new discussion](https://github.com/budlion/bunla-studio/issues/20#issuecomment-7914522641) moves two deferred paths into a developer preview. [Bunla Audio](Bunla-Audio.md) covers controls and rollback. The original review below describes the shipped baseline. Neither system extension installation nor a change to project data is part of this iteration.

## Decision

Keep instrument recording and reversible audio-to-note conversion in the production desk. Incubate routing as an optional Mac workspace with its own graph, session lifecycle and preview label. A standalone window can launch without loading a song. The embedded entry uses the same implementation. Only one process can own the routing session in a login. The first version controls sound inside the Bunla Studio mix. Changing the original volume in another app, installing a system-wide virtual microphone and supplying a virtual driver are separate, unshipped capabilities.

This is a decision record. The verification report tracks delivered behavior and remaining gaps separately.

## Review and disagreements

| Perspective | Need and feasibility | Failure that changes the design |
| --- | --- | --- |
| Player and teacher | A learner can play four bars through a shotgun microphone, hear the source, compare detected pitches and correct a note. High value. Keep this path short. | A chord or room echo can look like a confident single pitch. Label the scope, preserve source audio and require an explicit insertion. |
| Recording engineer | Bring a guitar through external pedals into a named interface input, or capture both sides of a stereo pedal. High value and feasible with the existing WAV writer. | A pedal-processed signal cannot recreate the clean performance. A separate physical split and second input are needed for a clean take. Always show the active input and peak. |
| DSP reviewer | Separate mic and backing sources help teachers make lessons. Independent clock domains are harder to align than channels on one interface. | A time-aligned software return is too late for instrumental monitoring. Use the interface's direct monitor for playing. Bound the capture memory and test delayed sources. |
| Platform and interaction | App isolation prevents unrelated notifications entering a take. The Mac can expose approved application streams and hardware channels. | Excluding Bunla Studio, stopping on app exit and requesting only the chosen source are essential. Never widen an app request to all system audio on failure. |
| Architecture | The add-on has users outside the arranger. Separate entry points are useful. Duplicating engines would allow two owners to fight over a device. | Share graph types, audio adapters, history and session ownership. A second launch must fail closed or focus the existing owner. |

The DSP reviewer preferred one bus initially. The recording engineer needs independent wet, clean and reference tracks. Start with one stereo bus, permit a bounded set of additional buses, and keep monitoring off. At 48 kHz, a 16-bit stereo WAV consumes 192,000 bytes per second before its header. A 96 MiB budget allows about 524 seconds on one bus or 65 seconds on eight. Show the time available and reject insufficient room. More buses require a streaming writer and disk pressure recovery.

## Evidence before integration

The original recording panel already selected device UIDs and mono or stereo channels. Stage had a separate monophonic import path. It did not convert an offset waveform selection into an editable production part across tempo ramps. The prototype's fourteen offline checks covered rests, repeated notes, vibrato, attack timing, noise, malformed data and recorded samples. An exploratory isolated-note run recovered the expected longest event for 236 guitar and bass sample regions and 25 erhu and guzheng WAVs. Twelve of the former and one of the latter split into extra events. These are sample-bank checks. Live room, DI and chord accuracy remain unmeasured.

The native window prototype recovered all 47 harp strings in each direction. It exposed two defects, excess displacement after repeated plucks and lost fret ownership after switching instruments. Both were corrected and the same cases rerun. Two synthetic contacts exercise the input callback. Physical finger feel remains a device test.

## Architecture health

The current command architecture is worth keeping. ProjectSession3 validates a new score before publishing it and stores focus, playhead and loop with history. EditCommands3 resolves the foreground owner. CommandHistory3 groups a drag and preserves redo on no-op edits. Strudel owns its draft, and the operating system owns text editing. These are useful boundaries.

There is evidence of growing coupling. In the capture prototype, Rack.swift was 1,458 lines, Instrument.swift 1,244, Devices3.swift 1,049 and CapturePanel3.swift 914. Devices3 already combines enumeration, MIDI dispatch, audio input, buffering and monitoring. Studio also has an independent AVAudioRecorder. Adding another set of mutable device flags in either view would allow inconsistent state. Line counts identify review targets. They do not establish a bug by themselves.

1. **Core** owns validated score edits, preview decisions and clock conversion. Keep a recording or transcription draft outside score history until accepted. Insert all selected tracks in one transaction. Preserve the original bytes and reject a stale revision.
2. **Audio adapters** own microphone authorization, per-app capture and device changes. Share a cross-process ownership guard. Stop all partially started adapters on error. Explicitly release the guard after shutdown. No capture during launch or preset restoration.
3. **Routing** owns serializable patches, bounded source and bus counts, gains, pans, mute, destination and presets. Reject duplicate edges, missing devices, unsupported scopes, self capture, accidental whole-system capture and feedback. Keep the audio callback free of SwiftUI and file operations.
4. **Hosts** own window lifecycle and commit destinations. Embedded takes go through Desk3. Standalone takes need an explicit local export. Stop or confirm before abandoning an unfinished take. Both hosts use the current skin and reduced motion policy.
5. **Navigation** keeps All tools as the full directory. Promote playing, recording and editing. Hide empty groups, unavailable take insertion and inappropriate context actions. Keep advanced choices in one place. Check English and Simplified Chinese in both directions without relaunch. System-owned menu strings may follow the operating system language.

## Reversal policy and completeness

| Action | Forward path | Inverse and acceptance test |
| --- | --- | --- |
| Record and audition | Start with named channels, stop, compare, accept or discard | Audition changes no score. One undo removes the whole accepted take. Redo restores the same bytes without recording again. |
| Transcribe | Select a region, detect on device, hear original and notes, choose a voice, insert | Reject wrong range, silence or stale source. Preserve clip offset and timing. Reopen, export MIDI and MusicXML, undo and redo. |
| Edit graph | Connect, disconnect, mute, pan, adjust level and bus, load a preset | One step per action or continuous drag. Redo restores data only. Reverted and invalid edits preserve the redo branch. |
| Run audio | Explicit start, scope, running indicator, stop and interruption | Permission prompts, monitoring activation, file writes and physical device changes must never replay as an undo side effect. Show recovery and retain any safe captured prefix. |
| Navigate | Open, change language, use a menu shortcut, close | Navigation is transient. The focused view owns commands. Test text fields, disabled tools and pending drafts separately. |

## Platform and rollout matrix

| Scope | Mac | iPad and iPhone | Decision |
| --- | --- | --- | --- |
| Instrument microphone, interface channel, saved WAV | Core Audio | Current audio session and available inputs | Core. Verify permission denial, mono, stereo, plug changes and a 44.1/48/96 kHz interface. |
| Melody to score | Local worker | Same algorithm | Core. Verify selection boundaries, a moving tempo, silence, re-attacks and project limits. |
| Driver-provided return | Driver exposes a named input | Only if exposed by the active interface | Never guess the loopback index from a model name. |
| Application and system source | Explicit Mac authorization | No Mac application picker | Mac preview only. Verify source exit, denied consent, silent streams, unrelated apps and stop. |
| Graph and quick mixer | Shared add-on, standalone and embedded | Keep native recording controls | Preview. Measure drift, peak handling, feedback, contention and safe shutdown. |
| Redirect another app, universal virtual microphone, multiple independent devices | Separate tap, driver or clock recovery work | Outside this scope | Defer pending independent installation, recovery, permission and latency testing. |

## Release gates

Run deterministic checks in isolated homes first, then Mac and simulator compilation, native layouts, save failure and stale revision tests, the full merge gate and package verification. A real interface, two audible app sources, a monitoring destination and mobile hardware are separate acceptance runs. Log the actual device, rates, duration, dropped frames, measured offset, recovery and remaining blockers. A passing simulator cannot establish those results. Keep experimental routing out of a stable release until those runs pass.

## References

The [M Series guide](https://cdn-data.motu.com/manuals/usb-c-audio/M_Series_User_Guide.pdf) informs the interface workflow. [Loopback](https://rogueamoeba.com/loopback/) distinguishes a system-visible device from a mix bus. [SoundSource](https://rogueamoeba.com/soundsource/) informs quick controls and the distinction between app playback and a captured copy. The Mac implementation boundary follows [ScreenCaptureKit filters](https://developer.apple.com/documentation/screencapturekit/sccontentfilter), [self exclusion](https://developer.apple.com/documentation/screencapturekit/scstreamconfiguration/excludescurrentprocessaudio) and [Core Audio taps](https://developer.apple.com/documentation/coreaudio/capturing-system-audio-with-core-audio-taps). Mobile planning uses [available inputs](https://developer.apple.com/documentation/avfaudio/avaudiosession/availableinputs) and [ReplayKit](https://developer.apple.com/documentation/replaykit/rpscreenrecorder).
