# Web Studio Stage checks

21 December 2026 · runtime revision `91fe388` on Apple silicon macOS, Chromium 159, English and Simplified Chinese.

The old editor played the selected voice through a keyboard or pads. A test player could not fret a chord and strum across the body. The new Stage retains the Keys page and records all surfaces through the same take.

| Area | Reproduction | Local result |
| --- | --- | --- |
| String instruments | Run `node checks/stage-strings.cjs` in website. Check both sweep directions, a fretted chord, guqin harmonics, 15 tunings, touch cancellation and reduced motion. | Passed |
| Winds and reeds | Run `node checks/stage-winds.cjs`. Check 14 sounds at four sizes, valve combinations, slide positions, bellows, blow and draw. | Passed |
| Percussion | Run `node checks/stage-drums.cjs`. Check six layouts at five sizes, strikes, rolls, tuning and simultaneous touches. | Passed |
| Recording | Run `node checks/studio.cjs`. The Stage cases export a take with pitches 40, 45, 50, 55, 59 and 64 from one sweep, undo once and restore the same score. Also exercise pedal, disconnect, two manuals, zoom, track switching and the note indicator. | Passed |
| Device and offline | Follow `website/README.md` to build and run the offline, launcher and site suites. Open the downloaded HTML with the network disabled. Switch among organ, guzheng, accordion and drums. | Passed, including WAV and both launcher routes |

The initial sustained-note case showed a lit key after starting transport. Starting playback now releases it. Short landscape viewports enter expanded Stage. The rerun included 667 × 300. The offline migration rehearsal on the public domain kept the earlier five-track draft at 89 BPM after all old tabs closed and the new worker activated.

Browser automation used synthetic MIDI, pointer and touch events. It did not exercise physical controllers or measure latency on a tablet. These are playable controllers over the existing sound bank. Woodwinds use simplified concert-pitch guides, bowed notes step by semitones, breath affects the next attack and harp pedals do not change pitch. Continuous motion curves are outside the note format.
