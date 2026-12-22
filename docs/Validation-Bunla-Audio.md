# Bunla Audio verification

21 December 2026 · macOS 27.3 arm64 · Xcode 27.2 (27B52)

The [routing discussion](https://github.com/budlion/bunla-studio/issues/20#issuecomment-7914522641) starts at `e6e31fd8b99895785b722c428641f341d66f85cc` (3.2.1). The first audio implementation was [`c93f34b`](https://github.com/budlion/bunla-studio/commit/c93f34b18904b6cecfd083fc50e8c80ad26b71c4). The follow-up commit adds this evidence and stages the guide assets. Its local package label was `3.2.2-dev.1`. No system component, login item or default device was changed.

**Decision** — Keep this in developer preview. Two independent tasks need human listening tests. One is changing what the performer hears in an application. The other is checking what a remote listener receives. An amplitude check in an isolated process cannot establish either outcome on a particular Mac.

## Translucent title bar · Unreleased

22 December 2026 · [Tested code](https://github.com/budlion/bunla-studio/commit/db40d90b210eb29c838c8d69ba94a8fc4cbff66f) · Base `e6e4d54` · Apple silicon · Xcode 27.2

The standalone Routing and App mixer windows use an [AppKit backdrop](https://developer.apple.com/documentation/appkit/nsvisualeffectview/blendingmode-swift.enum/behindwindow) behind the native controls. The material follows the active window and tapers into the selected skin. Reduce Transparency and Increase Contrast turn off the backdrop. The embedded sheet has no title bar change.

- UI-22. All 21 assertions in `bash Tests/audio-window.sh` passed. This includes the native title bar bounds, mouse pass-through, lower edge color, light and dark skins, focus and recovery after closing with an unsaved take.
- UI-23. The current window capture below isolates an 800 × 468 pt window. To measure the underlying material separately, put a blue panel behind the fixture, then change it to orange. At 4 pt below the top center, the desktop sample changed from RGB (46, 56, 79) to (64, 54, 68). At 43 pt both samples remained (35, 32, 68). This supersedes the uniform toolbar pixel check in UI-15. User accessibility settings were left untouched.

## Circular Start and Stop control · Unreleased

22 December 2026 · [Baseline](https://github.com/budlion/bunla-studio/commit/4433a3a006419b7405cbb12c0632d0cfb08f0e8d) · [Tested code](https://github.com/budlion/bunla-studio/commit/2072d67c01f63bafdcd07368bad6ad7bf4d21144) · Apple silicon · macOS 27.2 SDK · Local self-review

The standalone window uses one 44 × 44 pt target for both actions. The tint follows the current skin. The symbol distinguishes Start from Stop even without color. The embedded Studio sheet, recording rules and pending take actions are unchanged.

![Start at the lower right of the native Audio routing window](images/Bunla-Audio-Glass-Start.png)

The 800 × 468 pt capture shows a focused macOS window with simulated inputs, a backing track and a monitor device. No hardware was recorded. The active button uses [SwiftUI Liquid Glass](https://developer.apple.com/documentation/swiftui/applying-liquid-glass-to-custom-views) on macOS 26 and later. Older systems use a tinted material. Reduce Transparency and Increase Contrast select a solid fill.

| Case | Evidence |
| --- | --- |
| UI-18 · Size and state | `bash Tests/editor.sh` passed 846 checks. Both actions measured 44 × 44 pt. Checked the triangle and square at 720 pt in Chinese and 880 pt in English, including a light Stop frame. The running state used simulated meters. |
| UI-19 · Rendering | The first offscreen capture contained only the topmost symbol and rim. Background scenes now use a static tint. The four frames above also check for an opaque canvas. Inspect the window capture for the live material. |
| UI-20 · Compatibility | `bash Tests/current-api.sh` passed with soft deprecations and warnings treated as errors. Runtime checks on older macOS releases, VoiceOver and physical audio interfaces remain open. |
| UI-21 · Window focus | `bash Tests/audio-window.sh` intermittently failed to regain focus on both the baseline tree and the candidate. A diagnostic run showed the entire test app was inactive. One retry also failed the launch color check. In a fresh private home, opening the running test app after the mixer playback snapshot brought it forward before the two-window test. The same candidate binary then passed all 16 assertions, including the light skin, close and pending take recovery. Unattended focus remains unreliable. |

## Native window and inputs · 3.2.2-dev.6

22 December 2026. Local regression run on the changes following `b37b356`. No live sources, driver installation or changes to system audio.

![App mixer at 720 points with one simulated route and one idle favorite](images/Bunla-Audio-Mixer-Compact.png)

| Case | Expected result and local evidence |
| --- | --- |
| AW-01 · Window | `Tests/audio-window.sh` launched the standalone scene. The center pixels match across the toolbar edge in both appearances, including the 720-point mixer. The red close control worked with a pending WAV. The reopened session held the same ID and bytes. |
| AW-02 · Feedback | The simulated player shows Restore and one floating note. Its idle neighbor shows neither. The idle capture has no notes. Enable Reduce Motion to suppress motion. Check the compact window and its 1050-point counterpart. |
| AW-03 · Identity | `Tests/audio-companion.sh` extracted the dedicated icon set. Finder and Dock scale checks used 16, 32 and 256 pixels. The source app retains its own resources. |
| IN-01 · Card | The routing fixture assigns a stereo pair and multiple sends. Editing one device preserves the other and the existing gains. Undo and redo restore the entire change. |
| IN-02 · Clock | The hardware fixtures cover two device IDs at distinct rates and offsets. A stalled monitor must neither replay old frames nor outrun the clock when delivery resumes. The receiver cursor stays independent. |
| ST-01 · Switch | `Tests/workspace-switch.sh` exercised native clicks on both panels, narrow drawer dismissal and Arrange → Strudel round trips after editing. The 850- and 1300-point runs retained the draft without changing the arrangement. |

A live two-interface session is still required for sustained clock drift and hot unplug. Start with headphones on a separate output. Route two independent signals and record a common transient at the start and end. Compare exported offsets, disconnect one interface and check that no input is silently substituted. Check physical playback, receiver isolation and monitor latency separately.

## Standalone desks · 3.2.2-dev.5

22 December 2026 · [Tested code](https://github.com/budlion/bunla-studio/commit/81fcc5c67695fc6909a6e74607235a8e5d6348aa) · [Baseline](https://github.com/budlion/bunla-studio/commit/9656cfda65861dc8ad61736586aa1d6bab9c187a) · [Design review](https://github.com/budlion/bunla-studio/issues/20#issuecomment-7917759983) · [Platform review](https://github.com/budlion/bunla-studio/issues/12#issuecomment-7917761142)

A musician can keep two buses on the same pair of headphones and mute a lesson without changing the capture mix. The standalone window draws the two desks over a single native window color. Glass is limited to controls. The meter, signal lines and labels stay on stable surfaces. The Studio sheet keeps its previous layout.

![Standalone routing with a single monitor destination](images/Bunla-Audio-Toolbar.png)

![Application volumes, output destinations and routing states](images/App-Mixer-Preview.png)

![Two inserts on the first player](images/App-Mixer-Effects.png)

### Decisions and failure behavior

- Keep the shared monitor destination in the transport. A selector on each bus suggested independent devices. Each bus still has its own monitor switch. The last switch releases the destination. Undo restores both together. A connected interface cannot be chosen as its own monitor.
- Keep the graph, source groups, structural checks and command history in portable Swift. Mac endpoint checks run on edit, replay and activation. An imported self-capture patch fails without consuming redo. Mac app playback, taps, virtual output, system capture and the companion window stay on macOS.
- Enumerate inputs and outputs separately. A system-managed mobile route exposes no independently selectable output UID. A stale Mac UID produces a recoverable error and the empty UID leaves system routing alone. The iOS simulator check covers compilation only. No mobile routing UI was added.
- The existing lease and take ownership stay in the session. Review found that a WAV could be overwritten in place without changing its size or date. **Done** now compares each WAV with the pending bytes in bounded reads off the UI thread and checks the pending IDs and destinations again. A changed or missing export retains the original takes. Checking an external file cannot keep another process from changing it later. Verify files before choosing Done.
- No project, patch, profile or live command format changed. To roll back, stop playback and capture, handle the pending takes, quit the companion and reopen the previous build. Keep the existing data folder.

### Repeatable checks

| Case | Procedure and observed result |
| --- | --- |
| UI-13 · Navigation | In an isolated native window, open **…** and choose Add bus, Undo and Redo. Counts followed 1 → 2 → 1 → 2. The title menu switched to App mixer. Both toolbar actions remained available at 720 and 880 pt. The standalone shortcuts are ⌘1 and ⌘2. |
| UI-14 · Mixer | Click the first and last FX buttons in a four-player fixture with EQ and compression. The last rack scrolled into view after expansion. At 720 pt the headphone label fit. Inspected Chinese and English. |
| UI-15 · Color | Capture the focused window at 880 × 468 pt. For each of nine skins on both desks, compare dominant background RGB in the middle third of the toolbar and the exposed area immediately below its 40 pt boundary. All 18 pairs matched. Candy Purple was `#232044` and Blue & White was `#f6faff`. When scrolled content covers the center, compare the exposed side margin. |
| UI-16 · Feedback | Two samples about 0.93 s apart with constant simulated levels differed only around the gold note, within 16 × 19 px on the bus and 17 × 20 px on the player (per-channel threshold 3). The player mark follows confirmed playback, mute and gain. The bus uses the meter with a short gap hold. The timer, faders and text stayed put. |
| UI-17 · Embedded | Built the baseline and candidate with the same display scale. All 17 corresponding routing, mixer, effects, add-source, welcome and quick-menu PNGs had identical decoded pixels. |
| IO-01 · Monitor | Try a mono output and the active hardware input, enable two buses on a stereo device, disable them in turn, undo and remove the last monitored bus. The first two choices were excluded, a duplex device was available for app-only input, and releasing and restoring the device required one command. |
| IO-02 · Recovery | Test a failed write, partial export, reused path, atomic replacement, same-length in-place change with restored timestamp, missing file and successful retry. Normal Quit stayed guarded until all exports were verified and finished. Both WAVs remained on disk. |

`bash Tests/editor.sh` produced 792 PASS lines including render and simulated I/O checks. `bash Tests/check-modules.sh` passed the device fixtures. `bash Tests/current-api.sh --with-ios` passed with warnings treated as errors for the Mac and iOS simulator SDKs. Both 36-page guides passed document checks. The offline guide staged with local links checked. The local arm64 ZIP passed archive and signature checks after extraction. A launch in an isolated home excluded a second owner, left the capture lease untouched and released the workspace on exit. The preview has no Developer ID or notarization.

These results cover the current Mac host and synthetic sources. Independent review covered the take, Quit and monitor paths. Device listening tests, earlier macOS versions, accessibility settings on a real desktop and release signing remain open. The full integration gate has not been run for this draft.

## Workspace title and grouped actions · 3.2.2-dev.4

[Tested code](https://github.com/budlion/bunla-studio/commit/7bc49c8d90da21531bae89d53ceceae075562d4a) · [Previous toolbar](https://github.com/budlion/bunla-studio/tree/abb391efc3b97689c606b56454ee0c5d2be03aa2/docs/images)

The previous row gave every action similar visual weight. The new title names the current view, and its second line counts visible sources, buses or players. A chevron marks the workspace menu. Switching views now takes a menu selection. The primary command stays one click away. Studio has a round back button and one capsule for the primary action and **…**. Bunla Audio keeps the native Mac window controls. The embedded sheet uses system glass on macOS 26 and later and a material fallback on earlier systems.

| Case | Observed result |
| --- | --- |
| UI-09 · Navigation | Clicked the title in both hosts and found Audio routing and App mixer. In the sheet, selected App mixer, returned to Audio routing and verified that both buses remained in the patch. |
| UI-10 · Editing | Clicked **…** in each host. In the sheet, Add bus, Undo and Redo changed the visible count from one bus to two, back to one and then two again. A stereo application patched to both buses counted once. |
| UI-11 · Native frame | The standalone test window had keyboard focus at 880 and 720 pt. Its 40 pt toolbar showed the title, a flexible space and both actions in English and Chinese. The sheet kept its 44 pt row at 880 × 480 and 720 × 428 pt. The light Chinese sheet was also inspected at 720 × 480 pt. |
| UI-12 · Quick controls | Inspected the menu-bar content at 388 × 104 pt when idle and 388 × 322 pt with a simulated patch. Both retained direct links to the two workspaces. |

`bash Tests/editor.sh` produced 769 PASS lines. The five new assertions cover English and Chinese labels, stereo grouping and sending a source to multiple buses. The arm64 compiler passed with warnings treated as errors. Both 36-page manuals passed link and page checks. The images below capture test windows with simulated sources. The menu interactions were tested locally with an isolated window harness. This self-review does not cover physical devices, assistive technology or runtime checks on older macOS releases.

[Archived images from this build](https://github.com/budlion/bunla-studio/tree/9656cfda65861dc8ad61736586aa1d6bab9c187a/docs/images)

![Studio routing at 880 × 480](images/Audio-Routing-Preview.png)

## A single top row · 3.2.2-dev.3

The [code under test](https://github.com/budlion/bunla-studio/commit/658f978eafbab60bcc01e0f087e8d04eedd72f66) follows the [previous layout](https://github.com/budlion/bunla-studio/tree/d3f080960d99c86ceee914a2616d68fcb4d263b8/docs/images). A musician adding a second source used to pass a 56 pt mode row and a 42 pt source and bus row. The embedded sheet now fits both jobs in 44 pt, freeing 54 pt above the canvas. The standalone window uses the system [compact window toolbar](https://developer.apple.com/documentation/swiftui/windowtoolbarstyle/unifiedcompact(showstitle:)) with the window controls, following [Apple's toolbar guidance](https://developer.apple.com/design/human-interface-guidelines/toolbars). The app mixer has 10 pt of space above the column labels, down from 22 pt.

| Case | Procedure and result |
| --- | --- |
| UI-05 · Window frame | Open the standalone fixture with an empty patch, then add two simulated inputs and a stereo app. The 880 × 468 pt test window reported a 428 pt content height. All seven controls and the flexible spacer remained visible after resizing to 720 pt in English and switching to Chinese. The toolbar, including window controls, used 40 pt on the test Mac. The test window stayed inactive during capture. macOS dims its controls in that state. Editing remained enabled in the fixture. Foreground contrast needs a visual check. |
| UI-06 · Short sheet | At 720 × 428 pt all three inputs and faders fit above the transport. The compact gaps preserve the height of every card and the size of each target. More rows scroll inside the canvas. Check the cable controls, the two-bus version and the empty state separately. |
| UI-07 · Tall sheet | Compare the socket coordinates before and after increasing height from 480 to 960 pt at fixed width. They stay identical. A single input follows the first bus near the top. The cable hint follows their centerline. |
| UI-08 · Mixer | Open the four-player fixture, then disclose one effects chain. The first row stays aligned with the column labels and the output menu. The toolbar contains no source or bus actions in this view. |

`bash Tests/editor.sh` produced 764 PASS lines, including the new geometry tests and the synthetic virtual bus cases. Swift type checking passed with warnings treated as errors for arm64 and a macOS 14 deployment target. Reviewed native fixtures at 720 × 428 and 764 × 480 pt in Chinese, 880 × 480 and 1050 × 630 pt in English and a light skin at 764 × 480. Both 36-page manuals passed validation. The images use simulated devices. This is a layout self-review. Hardware listening, older OS runtime checks and independent acceptance remain open.

[View the previous captures.](https://github.com/budlion/bunla-studio/tree/abb391efc3b97689c606b56454ee0c5d2be03aa2/docs/images)

## Compact Mac interface · 3.2.2-dev.2

The interface pass starts at [`8dd55e1`](https://github.com/budlion/bunla-studio/commit/8dd55e11063df446edac9912c4018654bb071503) and was tested at [`37cb91f`](https://github.com/budlion/bunla-studio/commit/37cb91f33517307867f5e63f8c1b9f5dda7a7a62). Both Mac hosts now have two views. An extra mixer page required the musician to switch context to adjust a level that already had a location on the canvas. Keeping the trim beside each signal and a single expandable row per player makes the distinction between a captured source and its original playback explicit. The audio engine, leases, project format and driver are unchanged.

The references were the [Loopback source wiring](https://rogueamoeba.com/loopback/) and [SoundSource application rows](https://rogueamoeba.com/soundsource/). The previous captures were Bunla SwiftUI renders with simulated inputs. The layout harness used 720 × 428 and 764 × 536 points in Chinese, 880 × 536 and 1050 × 630 in English, and a second light palette at 764 × 536.

| Case | Observation |
| --- | --- |
| UI-01 · First use | One add action, without an unused bus strip or recording timer. The same picker offers interface channels, running apps and system audio. The menu-bar window grows from the idle controls to fit the available sources. |
| UI-02 · Wiring | Two independent hardware inputs and one stereo app draw three source cards. All four sockets remain addressable. The fixture checks left and right hit targets individually. Switching interfaces and reconnecting a channel takes one undo step. |
| UI-03 · Playback | Four players have separate faders and outputs. Opening a second effects rack replaces the first. Removing that app drops its disclosure. The row retains separate playback history. |
| UI-04 · Review | Inspected the empty view, source chooser, two buses, cable controls, playback, effects and menu bar. The first menu render truncated its heading and reserved space for absent rows. The revised menu has content-based height. Output menus now show their disclosure indicators. |

`bash Tests/editor.sh` passed with 761 PASS lines, including the staged virtual bus test. The first layout test reused a closed host. A new session per render restored isolation. A later build caught a missing skin binding on the menu fader. The final run passed after the correction. Both 36-page guides and the offline kit were regenerated and checked. These are visual fixtures and a self-review. Real listening, accessibility with assistive technology and independent usability review remain open.

[View the earlier 880 × 536 pt screenshots.](https://github.com/budlion/bunla-studio/tree/d3f080960d99c86ceee914a2616d68fcb4d263b8/docs/images)

## Earlier audio checks · 3.2.2-dev.1

Start in a clean checkout on Apple silicon with Xcode and an interactive desktop. The tests below use fixtures and temporary directories.

```sh
bash Tests/editor.sh
bash Tests/check-modules.sh
bash Tests/audio-companion.sh
bash Tests/offline-kit.sh
python3 -I scripts/check-repository.py
python3 -I scripts/check-docs.py --base e6e31fd8b99895785b722c428641f341d66f85cc
```

| Path | Result | Boundary |
| --- | --- | --- |
| Editor and routing | 743 PASS lines across the editor runner, including the driver host and export fixtures. Covers destination isolation, stereo order, return exclusions, virtual-only streaming past the recording limit, mute, undo and failed route cleanup. | Synthetic buffers and native view fixtures. |
| App playback · #21 | Checks select only matched process objects, reject an unexpected physical input, stop on stream layout changes and release partially constructed routes. | No personal app audio was captured. A matching audio process is required on macOS 14.2 or later. |
| Virtual input · #22 | `bash Tests/VirtualBusCheck.sh` stages a private plug-in. Three processes exercised 192,000 stereo frames at 48 kHz in blocks of 64–2,048 frames. Two readers received exact left and right samples. Foreign writes, mixed returns, stale frames and publisher loss were checked. | A test host calls the plug-in directly. No installation into the system audio service. The bundle ID check prevents accidental writes and does not authenticate a publisher. |
| Inserts · #23 | 45 rack checks, including EQ and compression order, per-insert bypass, bypass all, mute ramps, history, stale edits and persistence. Fixtures at 32, 44.1, 48, 88.2, 96, 176.4 and 192 kHz. The legacy 44.1 kHz EQ fixture stayed byte-identical. | Built-in playback inserts only. No external Audio Unit hosting on this path. |
| Ownership and packaging · #24 | The module runner checked lock exclusion, release, MIDI, export and simulated device changes. The arm64 companion passed bundle, extraction and checksum checks. Launching the extracted app in a private home held the workspace lease, left the capture lease untouched and released ownership on termination. | Local ad hoc signing. No login registration, Developer ID, notarization or public release. |
| Compatibility | Swift warnings-as-errors type checks passed for Mac and iOS Simulator. Both 36-page Studio guides passed PDF and link checks. Offline staging passed. | No new iOS audio driver or app playback support. No physical iPad session. |

During review, controls for a non-selected app in the menu could show outdated history availability. Each row now observes its own rack. The starting and stopping phases also freeze profile edits. The editor suite was repeated after both changes, adding two pending-route assertions to the earlier 741 checks. The companion was rebuilt, extracted and launched again after the correction.

## Timing sample

A local optimized harness rendered a two-channel tone through the playback renderer, three-band EQ and compressor to channels 1–2 of a four-channel buffer. Channels 3–4 remained silent. Each combination of 44.1, 48 or 96 kHz and 128, 256 or 512 frames had 50 warm-up calls followed by 2,000 measured calls. Across 18,000 calls, per-case p99 ranged from 2.17 to 18.00 µs. The longest call took 79.96 µs. No call exceeded its block duration. This measures CPU processing time only. The harness excluded device clocks, operating system scheduling of real audio I/O and network calls.

## Before release

1. **Mac playback QA** — Play two supported apps to headphones. Change only the lesson. Check mute, bypass, denial, pause, device loss, sleep, source exit and restore. Record the device, OS, block size, levels, delays and dropouts. Verify the original player can resume on speakers safely.
2. **Driver QA on a disposable Mac** — Follow the [driver procedure](https://github.com/budlion/bunla-studio/blob/c93f34b18904b6cecfd083fc50e8c80ad26b71c4/AudioDriver/README.md). Use a separate receiver, headphones and labeled interface returns. Confirm the caller cannot hear its own test tone. Check silence after stop or crash, uninstall and unchanged defaults. Unknown hardware or helper returns require a manual check. Any permitted listener can open the shared input.
3. **Host and release QA** — Repeat stop, pending take, undo and ownership transfer in both hosts. Check login approval and removal, then verify a signed and notarized download. Run the full [merge checks](Verification.md) before promotion. Keep #20–#24 open until those results are attached.

See the [operating and rollback guide](Bunla-Audio.md).
