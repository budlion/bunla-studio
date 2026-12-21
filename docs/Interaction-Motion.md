# Interaction motion review

## Feedback during editing and playback

Studio 3.2 preserves the cursor, scroll position and selected track when switching workspaces. Pressing a control shrinks its face while its hit area stays in place. The arrangement keeps its dimensions under Strudel. The effects blueprint follows the display clock during zoom. A drag, pinch or patch gesture takes control from the current position.

The design draws on [Apple’s motion guidelines](https://developer.apple.com/design/human-interface-guidelines/motion) and [Explore SwiftUI animation](https://developer.apple.com/videos/play/wwdc2023/10156/). The durations below are Bunla Studio design choices.

| Area | Visual response | Actions that stay immediate |
| --- | --- | --- |
| Studio and Stage | The incoming workspace rises slightly and fades in. A press changes the button face. | Key presses, MIDI events, playback and release |
| Appearance and windows | The workspace background eases between surfaces of a skin. The native title bar takes its new color immediately. | Window controls and contrast changes |
| Timeline and mixer | Track headers, mute and solo states and the selected channel border change smoothly. The mixer scrolls to the selection. | Playhead, faders and knobs |
| Notes, automation and audio | Only the affected area changes when switching pages, note details, lanes, clips or input sources. | Drawing, trimming, recording and meter sampling |
| Two-row piano and practice | When the row count changes, the keyboard drawings briefly overlap. Pitch results and hints update in place. | Key lights, glissando, pitch checks and beat playback |
| Pedals and blueprint | Adding, reordering or locating a pedal uses a short transition. Zoom and Fit all redraw ports and cables together. | Pan, pinch, drag and patch gestures |
| AI Arrange | The comparison and level readings update as a proposal becomes ready or the player switches versions. | Audition, stop, cancel, permission checks and acceptance |

Reduce Motion completes custom transitions immediately and retains brightness feedback on press. Native menus and dialogs follow the system setting. Accessibility labels, score revisions, undo and audition eligibility are independent of animation. Switching workspaces or recording inputs takes effect without waiting for a transition.

## Timing and invariants

| Event | Duration | Reason |
| --- | ---: | --- |
| Press and release | 120 / 300 ms | The face contracts by 1.8% while the hit target stays fixed |
| Selection | 260 ms | Track, pedal, practice and comparison feedback |
| Open | 440 ms | Ease into a tool, editor or Strudel inspector |
| Close | 340 ms | Use less travel and return control to the desk immediately |
| Navigation | 500 ms | Desk change and explicit scroll to selection |
| Graph camera | 420 ms | Zoom and pan with zero endpoint velocity sampled on the same display refresh |
| Palette | 480 ms | Background color while the native window updates |

The release spring uses a perceptual duration. Panels follow separate entry and exit curves. A card rises 14 points and grows from 98.2% of its final size. On dismissal it travels 9.1 points and shrinks to 99.1%. Only the incoming drawing and the outgoing drawing overlap on a piano layout, automation lane or clip change. Input remains on a single surface. Recording, playback, live edits and text input do not wait for it. During a switch, the old workspace relinquishes keyboard commands immediately. The Mac tool grid reads scrolling geometry in the scrollbar view. Moving the playhead within a page keeps the note drawing and mixer snapshot. Score revision, selected track, page, size, language and palette remain separate invalidation inputs where needed.

The graph uses elapsed monotonic time. A late redraw skips to the current fraction. Zoom buttons accumulate against the pending target, while pointer input interrupts at the displayed transform. Resizing and first layout fit synchronously. An explicit **Fit all** animates. When Reduce Motion is enabled mid-flight the camera goes straight to its destination.

Avoid implicit animation on an entire project or a changing playback time. A keyed visual effect must leave the underlying controls mounted. Never gate note-on, note-off, recording, preview approval or project edits on a visual completion callback.

## A floating note during playback

The navigation keyboard and **Open Web Studio** take turns on a 3.2-second cycle. The first note rises 680 ms after the page appears. The second starts at 2,280 ms. Only one is visible at a time. The resting portion of each keyboard movement keeps the text and hit areas still. A keyboard focus ring takes precedence over the note.

In the editor, a single gold note floats beside Play every 1.6 seconds from the first confirmed position until playback ends. The native performance desk waits for the queued passage. The browser keeps the same animation during a seek. A loop boundary preserves the motion. A stopped or failed session clears the note. Recording and auditions do not start this animation.

A timer tied to audio callbacks would restart on seeks or follow changes in tempo. The web view uses a CSS animation and the native overlay reads an elapsed clock while visible. Both leave audio scheduling, undo history and exports alone. Reduce Motion suppresses these decorations.

## Verification · 21 December 2026

Baseline `6d5d2da` displayed a single phrase and a 480 ms playback cue. Tested implementation `0d0e126` on Apple silicon with Chrome 159 and the SwiftUI test host. The pull request records results for the final documentation and package revision.

| Case | Reproduce | Observed |
| --- | --- | --- |
| Entry | From `website/`, build the site and run `DESIGN_ONLY=1 node checks/site.cjs`. | The old iteration count failed the new check. The two buttons took turns in cycles 1, 2 and 21. English and Chinese passed at 14 widths each. |
| Web | Run `node checks/studio.cjs` and start with Play and Space. Seek, toggle the loop, change the motion preference and stop. | A single animation continued for multiple cycles offline at 1440 and 390 px. It disappeared on Stop and when Reduce Motion was enabled. |
| Apple | Run `bash Tests/editor.sh`. Set `BUNLA_TRANSPORT_SNAPSHOTS` to an existing folder to capture the rise, crest, return and stopped states. | The six widths from 420 to 2500 points had zero transport displacement. Repeated confirmations and a Stage loop handoff preserved the same start time. Cancellation removed the note. |
| Scope | Check desktop and phone layouts, including the simulator build. | Browser emulation and simulated playback in a Mac test host do not establish frame pacing on physical iPhones or iPads. |

To roll back, restore the previous motion changes as a unit and regenerate the Web Studio worker. Existing project files need no conversion.

## Transport stability

The Studio clock reserves separate space for the bar, clock and time signature. The compact clock shares the same fixed time slot. The render percentage temporarily replaces elapsed time while the playback button keeps its normal size. The Stage count-in and beat position also share one slot. These numbers follow the audio or rendering clock directly, without scrolling digits or fading the header.

Run `bash Tests/editor.sh` on a Mac. `TransportCheck` measures six live SwiftUI frames at 420, 936, 990, 1180, 1700 and 2500 points, including both languages, centered controls and the combined toolbar. Verify 0%, 9%, 10%, 11%, 99% and 100%, resume the clock, move from 4/4 to 12/16 and stop. Require zero movement and no desk-wide render broadcasts. The readout must actually update. Separately press Space twice during a cold render, replay, and watch for a stale callback or a shifted title.

## Panel and gesture cases · 20 December 2026

| Case | Action | Expected result |
| --- | --- | --- |
| Panel | At 1000 × 660, open and close All tools, Learning center and the effects blueprint three times. Repeat with Loop, JavaScript and Project versions. | In-window tools leave the document unchanged. No detached or invisible sheet captures input. |
| Reversal | Close after 70 ms and reopen after 55 ms three times. Open All tools again. | Only the last action wins. The search field and scrollbar belong to the visible directory. |
| Focus | Use ⌘K, search, open the mixer and switch to Strudel. Return and undo with ⌘Z and ⇧⌘Z. | The editor keeps its text and selection. Each valid history command signals one direction. Rejections do not trigger a second edit. |
| Layout | Fold and reopen the dock, switch Studio tabs, expand a Strudel rail and the output, open the hint on a lesson. | The affected surface moves a short distance. The native text view gets its final size without animating the layout of each line. |
| Drag | Hold a mixer fader, dial, dock divider or patch control. Interrupt a zoom and drag a cable to a port. | The handle responds to contact. The pointer, parameter, hit test and cable stay aligned. |
| Access | Repeat in both languages with Reduce Motion enabled and a keyboard or VoiceOver. | No custom travel or bounce. Focus returns to the active panel. Check real hardware separately. |

Mac uses the same card for the directory and four short tasks. An iPad keeps native sheets for the four tasks. Recording, confirmations and file panels retain their system lifecycle. On either platform an outgoing full editor must release its command target immediately. The visible replacement owns the entrance transition.

Run `bash Tests/workspace-switch.sh --panels` for the first two rows and a separate sample of mixer and note tabs. The first callback series includes the initial construction, repeated changes and rapid reversals. The second covers the three utilities. Screen captures run afterward. Compare builds on the same display, with the same refresh setting and no competing foreground test. The gaps measure delivery of callbacks to the main window, including periods when a native sheet may have its own display activity. Use Instruments for compositor hitches and input-to-display latency.

## Reproduce the checks

- In a logged-in Mac session run `bash Tests/workspace-switch.sh`. Keep the same window size, display and load for comparisons. During 20 Mixer → Strudel → Mixer round trips, read UI callback gaps and counts above 50 ms. These include menu dispatch and layout. They cannot certify display FPS or audio latency.
- `./Tests/ideas3.sh` exercises sampling at 30, 60, 90 and 120 Hz, dropped ticks, reduced timings, the zoom anchor and inverse transform over 121 frames, 100 rapid reversals, graph containment at three sizes, two-row pitch mapping, audition and undo.
- `./Tests/studio3.sh --themes` cycles nine palettes in the same titled window on both desks and checks restoration, score and cursor. It also covers held notes and practice isolation.
- `./scripts/verify.sh --with-ios` builds macOS and iOS Simulator, renders a 96-track project and checks the devices, render paths, notation and proposal boundaries.

For device testing, hold a chord during input, drag a cable halfway through a zoom, switch repeatedly between two takes, and repeat with Reduce Motion enabled. Verify the last action wins and no note remains held. Offscreen layout checks do not measure frame pacing, audible latency or screen reader focus.
