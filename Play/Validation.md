# Bunla Play 1.0.0 verification

23 December 2026 · [Development record and acceptance criteria](https://github.com/budlion/bunla-studio/issues/57)

Local Mac build 3 uses offline page SHA-256 `63309b4a45a56a5cb37e65c9c92b110dba2221e9015dcbdddf3a1ecfe0d3349e`. Both Apple builds compare their page and three license files against the package.

## Instrument library

Keep the four performance surfaces visible. A permanent sidebar would narrow the keyboard and a bottom dock would take space from Split View. The Mac picker takes keyboard focus. The iPad panel leaves search unfocused until touched. MIDI hotplug must preserve the search query, focus and selected instrument. The sample bank index, playing surface and saved progress use distinct identifiers.

The silent library tests cover Mac at 1180 × 800 and 680 × 480 and simulated touch at 1194 × 834, 820 × 1180 and 375 × 812. They exercise family filters, both languages, favorites after reload, rotation, keyboard navigation, reduced motion, input fallback, cycling and stopping held input. The browser fixture also checks all 40 indices and decodes a sample region for each voice. Practice uses the four sets of surface drills below.

## Library integration check · 24 December 2026

Starting from 1acddfc, an input played behind the picker could advance a lesson, and the Space key reopened the picker after a keyboard selection. Both regressions were reproduced in the bundled page. The updated library tests exercise a held note across the open transition, new notes under the dialog and Space after Return. In a simulated 500 × 610 iPad window with only 202 pixels above the software keyboard, the search panel leaves at least 48 pixels of a matching row visible.

The library, accessibility, offline and browser suites passed. Both WebKit fixtures, including the sandboxed host, and the Mac and iOS Simulator builds passed. A development build installed on a physical iPad. Device installation alone does not verify latency, touch or external MIDI.

The website check on fbf4557 looked for the former text-only Stop button. On 235177c, the check verifies the visible icon button by its localized accessible name, shortcut and help. The site workflow passed. The iPad Pro accepted development build 4. Its locked screen prevented the first launch attempt.

The following images show the bundled panel under simulated host flags with MIDI and sound disabled. [Mac keyboard search, 1180 × 800](Evidence/library-mac.png) · [iPad touch picker, 820 × 1180](Evidence/library-ipad.png)

## First attempts

| Instrument | Guided target | Recall | Control | Ordered comparison |
| --- | --- | --- | --- | --- |
| Keyboard | Lit white key | Neighboring white key | Hold 450 ms and lift | EQ then reverb |
| Guitar | Open sixth string | Third fret on the same string | Hold the first string at fret 12, then lift | Drive then delay |
| Drums | Kick | Snare | Two released crash strikes within 1.5 seconds | EQ then compressor |
| Guzheng | String 16 | Marked string 13 | Hold string 6 and lift | EQ then delay |

A wrong target, a cancelled gesture or a disconnected device cannot substitute for a completed attempt. A MIDI event verifies a pitch or kit mapping. It cannot identify a fingering or grade a player's posture. An FX pass verifies the order, switches and input gestures. It cannot tell whether the learner heard the difference.

## Reproduce

From the repository root with Python 3, Node, Playwright, Chrome and the [Apple build prerequisites](Apple/README.md), run the following. Set NODE_PATH if Playwright is installed outside the repository.

```sh
export NODE_PATH="$PWD/website/node_modules"
python3 Play/package.py --check-worker
python3 Play/package.py
node Play/Tests/accessibility.cjs
node Play/Tests/library.cjs
node Play/Tests/browser.cjs
node Play/Tests/offline.cjs
bash Play/Apple/Tests/check.sh
bash Tests/notarize-mac.sh
```

- Chrome, 1220 × 760, 390 × 844 and 820 × 1024. Passed four first-touch exercises, 12 performance checks, four effects comparisons and seven keyboard sizes at each viewport. Tested reordered effects, bypass, undo, sustain, held inputs, reconnect identity and cancellations. The test disconnects browser audio output and intercepts source starts. It checks buffer availability without playing the samples.
- At widths 390, 540, 820 and 1220, checked silent controls, progress reset confirmation, 88-key panning, interrupted MIDI and retry. Verified slider preview changes the existing audio parameters without rebuilding the graph, cancellation restores them and one drag makes one undo step.
- Local HTTP and a temporary browser profile. Passed offline restart, failed first install, rejection of both a missing file and a corrupt HTTP 200 response, repair, continuity in an open tab, upgrade after closing and preservation of unrelated caches.
- Mac WebKit with sound off. Passed page load, simulated MIDI, navigation and interruption checks. Native tests exercised identity, stale event rejection, UMP input and filtering. Both unsigned Debug builds and packaged resource comparisons passed.

- Mac Release. Built a locally sealed arm64 ZIP, checked the native execution flag and extracted the test Installer without installing. Verified the receipt, permissions, exact payload, icon, resource seal and licenses. Offline fixtures exercised wrong identifiers, unexpected capture access, invalid entitlements, rejected notarization and resuming the original request. These fixtures do not attest to a public signature.

[Desktop, 1220 × 760](Evidence/keyboard.png) · [Phone, 390 × 844 viewport, full page](Evidence/effects.png)

## Still open

Check an actual controller, including a KeyLab Essential 49 mk3, with sustain, velocity, channel changes and unplug while holding a key. Compare physical iPhone and iPad touch latency and multi-touch ergonomics. Check VoiceOver, gain, clipping, switching noise, tails and dry bypass by listening with permission. The build host has no installed iOS Simulator runtime. Simulator compilation does not establish device behavior.

Before using these exercises as validated teaching material, ask an instructor per instrument to check the mapping and alternatives. With suitable consent, observe first-time learners, time their first success, record assistance, and check unaided recall on a later visit. Keep the gestures and listening assessment separate.

## Touch and mouse pickers

Run `python3 Play/package.py`, then `NODE_PATH="$PWD/website/node_modules" node Play/Tests/touch-dropdown.cjs` with `BROWSER_PATH` pointing to Chrome. The regression uses English and Simplified Chinese tablet layouts. It taps both labels and arrows, checks that a native popup opens during the trusted click and that focus survives the click, then uses an arrow key and Return to commit the choice. It also checks mouse cancellation, touch scrolling and a return to playing. MIDI ports are simulated and audio is disabled. The Mac WebKit probe checks click handling with and without the sandbox.

On an iPad, use one finger to open and choose the MIDI input and channel, key count, first key, quick effect, pedal type, selected pedal and connection. Repeat in Split View, tap outside to cancel and check that touching a key resumes playing. A disconnected MIDI input needs a connected device before it can offer choices. Browser emulation cannot confirm iPadOS popover presentation or a finger tap on a system menu row.

## Portable board regression

Run `python3 Play/package.py` followed by `NODE_PATH="$PWD/website/node_modules" node Play/Tests/board.cjs`. Set `BROWSER_PATH` for an installed Chromium browser. The test uses an isolated context and an offline numerical impulse at 44.1 and 48 kHz. It exercises all 13 effects and Blend. A second pass creates the example on the Play panel, checks dry history, saves and reopens it, and imports the exact download into both Studio web surfaces. It checks narrow screens, feedback rejection, project history and a second export. Provide `BUNLA_PORTABLE` to check the packaged Studio page from disk.

The silent WebKit probe also checks two file bridge requests with an in-memory picker. Real iPad multitouch, operating system document dialogs and physical keyboard latency need separate checks.
