# Bunla Play development checks

23 December 2026 · source base `69c9cd67b6c0a629197b81b2337f58d55812916b` · local only

Offline page SHA-256 `5f70e61c348a9693fa085a82debd5c3e7852eb1d22806aefa1ae152ea5bbb50e`. The Mac and iOS Simulator builds contained this same page. The three accompanying license files were compared against the package as well.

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
python3 Play/package.py
node Play/Tests/browser.cjs
node Play/Tests/offline.cjs
bash Play/Apple/Tests/check.sh
```

- Chrome, 1220 × 760, 390 × 844 and 820 × 1024. Passed four first-touch exercises, 12 performance checks, four effects comparisons and seven keyboard sizes at each viewport. Tested reordered effects, bypass, undo, sustain, held inputs, reconnect identity and cancellations. The test disconnects browser audio output and intercepts source starts. It checks buffer availability without playing the samples.
- Local HTTP and a temporary browser profile. Passed offline restart, failure of an incomplete update, continuity in an open tab, upgrade after closing and preservation of unrelated caches.
- Mac WebKit with sound off. Passed page load, simulated MIDI, navigation and interruption checks. Native tests exercised identity, stale event rejection, UMP input and filtering. Both unsigned Debug builds and packaged resource comparisons passed.

## Still open

Check an actual controller, including a KeyLab Essential 49 mk3, with sustain, velocity, channel changes and unplug while holding a key. Compare physical iPhone and iPad touch latency and multi-touch ergonomics. Check VoiceOver, gain, clipping, switching noise, tails and dry bypass by listening with permission. The build host has no installed iOS Simulator runtime. Simulator compilation does not establish device behavior.

Before using these exercises as validated teaching material, ask an instructor per instrument to check the mapping and alternatives. With suitable consent, observe first-time learners, time their first success, record assistance, and check unaided recall on a later visit. Keep the gestures and listening assessment separate.
