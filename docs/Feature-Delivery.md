# What is in Bunla Studio 3.2

22 December 2026 · Development build · [Verification](Verification.md) · [Recording and routing decisions](Audio-Routing-Review.md) · [Listening room](Canon-Sessions.md)

The questions below describe what a musician can do today. **Preview** means a working path with platform or device checks still open. **Limited** gives the boundary of the implementation. **Open** identifies a capability that is absent. A passed offline test does not certify a physical audio path.

## Learn, perform and arrange

| Goal | Where to try it | Delivery and next check |
| --- | --- | --- |
| Learn by doing | [Learn](Studio-Guide.md#practice-without-changing-a-project) → A little duet, Ear practice or one of sixteen lessons | Current source includes local shared progress and My pieces, listening, a four-bar response and a choice of endings. Preview 1 can load web duets. [Family activities](Family-Music.md) still need observation with willing learners. |
| Find an editor without crowding the main window | All tools, ⌘K, Studio menu, Settings | Search in either language. Advanced tools stay folded. Touch users have an in-app directory. Menu actions follow the active desk. macOS owns its system labels. |
| Work on wide and narrow screens | Timeline, mixer, pedal graph and full Strudel workspace | Adjustable density, context-sensitive compact controls, portrait, landscape and ultrawide layouts. Test physical split view, rotation during playing and large accessibility sizes. |
| Set the look | Settings → Themes | Candy Purple on new installs, three candy variants, light palettes and classic styles. Window, title and workspace follow the selection. The installed bundle icon stays fixed. Alternate icons depend on platform support. |
| Play keys or use MIDI | Play instruments → Piano or MIDI | Two rows, key hints, alternate ranges and ten keyboard voices. Other voices include accordion, harmonica, Chinese and Western instruments. Physical keyboard, pedal and reconnect checks remain. |
| See the strings move | Play instruments → Guitar, Bass, Harp, Guqin or Guzheng | Damped vibration, attack position, grouped sweeps, stops and plucks, 47 harp strings, 21 guzheng strings and 7 guqin strings. Limited to the instrument controls implemented. Verify touch feel and latency on iPad. |
| Arrange and edit | Notes, Audio, Automation, Mixer, Master | Multitrack editing, variable meter, tempo curves, regions, expression and mix automation. Export WAV, stems, MIDI, MusicXML and notation. The score editor is not a full engraving application. |
| Compare tone | Tone and FX → Pedal graph, rig scenes and comparison | Serial and parallel paths, bypass, pedal controls, scene changes, two reverb buses, sample layers and compatible Audio Units. Third-party units require their own tests. |
| Move a part between desks | Stop on Stage, then Insert take in Studio | Review first. One accepted performance is one edit. The two desks retain separate songs. |
| Take the third violin | Web Studio → Learn → Three Violins | Play at bar 7. Compare the two versions, keep a copy or close the exercise. [Offline tests](Validation-Rehearsal.md) cover both languages. A first lesson with a beginner is still pending. |
| Move a Web Studio take to Mac or iPad | Export → Last take · v3, then Project → Insert part from JSON | Preview a single note track at the destination tempo. No backing or recordings travel with the take. [Check the limits](Validation-Web-Part-Import.md) before transferring. |
| Export a long score one part at a time | Web Studio → Export → Strudel · Selected track | Review the proposed changes before download. Each part may have up to 2,048 notes. Save Web JSON for the complete mix and timing. |
| Keep motion usable | Settings, Reduce Motion and the transport | Animated panels, title colors and stable transport layout. Display callback gaps still occur in debug runs. Measure release hardware before making frame-rate claims. |

## Recording and routing

| Goal | Where to try it | Delivery and next check |
| --- | --- | --- |
| Shotgun mic, electric guitar and hardware effects | Record → Audio → Mic, Guitar or Multi-in | Preview. Choose the actual interface channel. A stereo pair keeps left and right. Recording both clean and wet takes needs two distinct signals. Test gain, clipping, unplug, phantom power arrangements and latency with the intended equipment. |
| Use interface returns as sources | Mac → Record → Audio → Audio routing | Preview. Patch the channels reported by the driver. Verify the names and return channels on an actual MOTU M4. |
| Capture a Mac app | Routing → Add source | Preview. ScreenCaptureKit requires authorization. Individual app scope and system scope are exclusive. Only audio is retained. Check permission denial, app exit and route changes live. |
| Wire a mix visually | Routing, source ports, stereo buses and saved patches | Preview. Up to 8 buses, 128 cables and 32 saved patches. Mono inputs, channel pan, mute, output gain, monitor and record destinations. Feedback checks do not cover external connections. |
| Turn down a captured app | Routing → Sources, or Bunla Audio in the menu bar | Preview. Stereo changes affect all its connected buses. Individual cable balances survive. Existing and unrelated inputs stay independent. Verify with two live applications before relying on it. |
| Use a separate mixer | Bunla Audio or the embedded panel | Both hosts share the engine and an exclusive routing lease for the logged-in user. They also share capture ownership. A second owner must wait. The standalone window has keyboard shortcuts, a shared monitor selector, per-app route status and a WAV export checklist. The companion is a separate, locally signed developer build without notarization. |
| Record buses and monitor | Check Record per bus, choose an output and start | Preview. Route channels from several interfaces to one shared stereo monitor output. Hardware cards show input peaks, silence or missing data. The timer accounts for 48 kHz stereo files, the 96 MiB shared budget and available project room. Recording and virtual sharing stop together. With every Record switch off, monitoring and sharing have no recording deadline. Software monitoring adds an 80 ms alignment buffer. Prefer direct monitoring for playing. |
| Edit detected notes | Select a waveform, then Transcribe | Local single-line detection. Review estimated pitch, timing and velocity. Only pitch can be corrected before insertion. The arrows select notes past 30 seconds. Compare from the same point, adjust semitones and reset individual corrections. Commit a new part without changing the WAV. |
| Recognize chords or separate a mixed recording | No command | Open. No polyphonic transcription, voice separation or general AI score extraction. Distortion, echoes, ornaments and overlapping instruments can produce incorrect notes. |
| Redirect a playing app | App mixer → Route | Mac developer preview. Exact app identity and stereo output on macOS 14.2+. EQ, compression, volume, mute and restore. Physical isolation and recovery on real devices pending. |
| Share one mix | Virtual bus → Start and share | Mac developer preview. Requires a separate optional 48 kHz stereo audio device. Live call and installation checks pending. See [Bunla Audio](Bunla-Audio.md). |
| Use a phone or tablet | Record → Audio and Transcribe | Limited to the current system route and supported inputs. No app capture from other apps, standalone mixer or Mac menu bar on iOS or iPadOS. |

## Reversibility and extensions

| Goal | Scope |
| --- | --- |
| Undo or redo | Arrangement, Stage, exercise, text, draft, effect graph, routing and tracked settings use the active history. A continuous drag is one change. Accepted audio, transcriptions and proposals install on the project as a single change. Arrangement, lesson and Stage actions check the revision. Other histories do not all have this guard. |
| Protect a take | Both Mac hosts guard normal Quit during routing and while routed takes are pending. Insert them in Studio or export each file, verify it and choose Done in Bunla Audio or Clear in Studio. Force Quit can lose pending audio. Undo does not replay hardware, permissions, transport, physical routing, external exports or earlier disk writes. An uncommitted pitch can be reset. A file export is not reversible. |
| Write Strudel | Full workspace, syntax highlighting, completion, inspection, preview, original-source export and linked updates for the [finite subset](Strudel.md). Arbitrary JavaScript, remote packages and full upstream compatibility are outside this interpreter. |
| Ask for a variation | Advanced → AI Arrange provides bounded directions, candidate previews and explicit acceptance. Optional system-model availability depends on the device. No guarantee of unrestricted text-to-song generation. |
| Automate | The [capability map](Agent-Capabilities.md) names CLI, JavaScript, Skill and live coverage for each task. The Skill has no independent permission to start capture, bypass prompts or accept a proposed edit. GUI-only interactions remain. |
| Extend the app | Arrangement recipes and Audio Units have dedicated boundaries. The Strudel workspace is embedded. Routing is isolated behind shared types and a separate entry point. No unrestricted in-process code loading from shared projects. |
| Preserve existing work | Bundle identifiers, local store keys, saved preferences and compatible project files remain stable. Older Strudel cycle comments still import. New scripts and tools use Bunla naming. |
| Distribute | Apple silicon arm64 only on Mac. CI checks builds, simulator compilation, documentation and unsigned archives. The simulator lifecycle test is opt-in. Build Bunla Audio separately from the Mac archive. A physical iOS install, signing, notarization, release publication and brand clearance are separate milestones. |

## Before wider distribution

1. Record dry and processed inputs, confirm both channel orders, unplug safely and reopen the saved project. Compare detected pitch with a musician’s reference.
2. Exercise consent, interruption, missing apps and pending-take Quit in both Mac hosts. Measure routing drift and latency under sustained load.
3. Test held notes, two-finger stops, scrolling, alternate icons, rotation and focus with physical iOS devices, a keyboard and a MIDI pedal.
4. Review misdetections, command history and lesson discoverability with musicians. Keep hardware and human observations separate from synthetic results.

## Work still to ship

A task closes when the evidence in the last column is attached to its review. Keep the device and app build with each result. The [test cases](Verification.md) and [report](Validation-Studio-3.2.md) give the current baseline.

| Priority | Work and current state | Evidence required |
| --- | --- | --- |
| P0 | Validate the recording and recovery path on a Mac. Fixture coverage only for most failure paths. | M4 plus MIDI keyboard, physical instrument, consent allowed and refused, two live app streams, dropouts, clip recovery, interrupt, quit and WAV reopen in both hosts. |
| P0 | Validate mobile play and recording. Simulator lifecycle covered. | A real iPhone and iPad, audio interruption, sustain, simultaneous touches, route change, rotation and split view with no stuck notes or lost take. |
| P0 | Prepare distribution. The repository ships unsigned previews. | Verify the name, signing team, notarized Mac download, separate iOS provisioning and a restore from a previous project. Keep the unsigned preview clearly labeled. |
| P1 | Address residual animation stalls and accessibility. | Collect release-build traces on a 60 Hz and a high-refresh display, test Reduce Motion and VoiceOver, verify title stability and reach the final tool in a short window. |
| P1 | Broaden editing history and automation. | Exercise stale shortcuts outside score and Stage, add missing reversible settings and compare each CLI task with its Skill and JavaScript coverage. Keep consent and physical side effects explicit. |
| P1 | Expand the Strudel subset and project interchange. | Add documented forms with source and event round trips, diagnostics, deterministic preview and one-step undo. List unsupported constructs for every release. |
| P1 | Improve learning and recording review. | Observe a first lesson, one proposed arrangement and a real microphone take. Compare the detected notes with a player’s reference. Measure pitch and timing corrections. |
| P2 | Explore polyphonic transcription and source separation. Neither is available. | Benchmark licensed, annotated performances with chords and drums. Report false notes, timing errors and on-device resource use before offering import. |
| P2 | Explore a system output controller and virtual input. Only the captured mix is adjustable now. | Isolate installation and removal, permissions, feedback protection and clock recovery. Validate recovery when a source, driver or host exits. |
| P2 | Evaluate acceleration and third-party expansion. | Profile the same dense project before and after each change. Require repeatable audio and a plug-in failure test. Add acceleration only for measured bottlenecks. |
