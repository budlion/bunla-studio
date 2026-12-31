# Bunla Studio Web audio

A single WebAssembly renderer drives the interactive keyboard, arrangement playback and WAV export. The browser downloads an 8.3 MB instrument bank with the app. The engine does not contact a sound service or require a MIDI device.

## Use

Import `Engine` from `./engine.js`. A browser supporting AudioWorklet, WebAssembly and module workers is required for the complete player. Serve the studio over HTTPS or localhost, or use the packaged offline edition.

```js
import { Engine } from "./engine.js";

const audio = new Engine();
await audio.init();
playButton.onclick = () => audio.play(score, 0, false, showBeat, showEnd);
stopButton.onclick = () => audio.stop();
previewButton.onclick = () => audio.audition("guzheng", 62, 96, score.tracks[0], score, 0);
const bounce = () => audio.wav(score);
```

Call playback and preview functions directly from a user gesture. The browser unlocks its audio device at that point. `init()` preloads the files and compiles the module. `ready` then becomes true. The audio worklet creates its own instance and verifies the instrument bank on first use.

| Method | Behavior |
| --- | --- |
| `play(score, startBeat, loop, onBeat, onEnd, endBeat?)` | Starts at a zero-based quarter-note offset. The optional absolute end beat clips notes and sustain for a bar preview and keeps the release tail. Resolves after the audio node is ready. The clock reports the absolute beat about 30 times per second. A normal ending includes the room tail. |
| `stop()` | Silences playback and previews, cancels pending transport commands and suppresses the end callback. |
| `fader(index, track)` | Previews a channel’s levels, pan, tone, sends or pedals without rescheduling notes. Commit the change with `update(score)` on release. |
| `mix(score)` | Changes the mixer, halls and master without packing note events. This also updates the selected live monitor when the transport is idle. |
| `onMeters` | Assign a callback accepting `{tracks, left, right}`. It receives linear peak amplitudes at about 20 Hz while audio is active, with 24 channel slots and two master values. |
| `update(score)` | Changes the mix during playback. Note, tempo and instrument changes rebuild the sequence at its current beat. |
| `loop(enabled)` | Repeats the whole piece after the current pass. The shared room continues across the boundary. |
| `metronome(enabled)` | Toggles the playback click without changing recording data or WAV exports. |
| `configureClick({voice, division, volume, beats})` | Configures the Tempo monitor. Voice 0–3 selects wood, electronic, bell or rim. Division 0–4 selects quarters, eighths, triplets, sixteenths or long–short (3:1). Volume is 0–1. Each of four beats is muted (0), regular (1) or accented (2). |
| `audition(voice, pitch, velocity, track, score?, index?, beat?)` | Starts a short preview with the channel's level, pan and effects. Ignores mute and solo. |
| `keyDown(id, voice, pitch, velocity, track, score?, index?, beat?)` | Holds a keyboard note for a distinct pointer or key ID. Percussion rings out naturally. |
| `keyUp(id)`, `releaseKeys()` | Release one press or every live key. Releasing before startup completes still plays a short attack. |
| `wav(score)` | Renders an independent stereo PCM16 WAV Blob at 48 kHz. Only one bounce runs at a time per engine. |
| `dispose()` | Cancels an export and closes the audio context when the editor is discarded. |

Pass the score and zero-based track index to audition or hold a note with the project’s master, rooms and channel meter. The live monitor has its own pedal and EQ history. Changing the monitored track clears the previous monitor, while the arrangement keeps playing. When stopped, the optional final beat argument samples the automation, rig and hall at the cursor. It defaults to zero.

The engine releases held keys on window blur, page hide and audio context interruption. Each held key also has a one-minute safety limit. The host should clear its own pressed indicators when focus changes.

See [Working with files](../Formats.md) for score fields, supported ranges and drum keys. Use a score accepted by the project validator. The audio API does not mutate the score.

## Tempo and performance

The timeline uses zero-based quarter-note beats in 4/4. A plain `bpm` sets a constant tempo. To change it by bar, supply `tempoMap` with one opening BPM per bar and set `bpm` to the first value. The optional `tempoEnds` has one final BPM per bar. All values must be between 40 and 220. The next bar can begin at a different tempo.

```js
import { secondsAtBeat, beatAtSeconds } from "./tempo.js";

const piece = {
  ...score, bars: 3, bpm: 120,
  tempoMap: [120, 60, 90],
  tempoEnds: [120, 90, 90]
};
const time = secondsAtBeat(piece, 6);  // Halfway through bar 2, at 75 BPM
const beat = beatAtSeconds(piece, time); // 6
```

The conversion helpers clamp to the piece. A ramp varies BPM linearly with the beat, as in the native player. For a bar starting at `b` BPM with slope `k` BPM per beat, the elapsed seconds at offset `q` are `60 * log1p(q * k / b) / k`, or `60 * q / b` at constant speed. The engine accumulates unrounded bar times and rounds each absolute event once. Seeks, loops, metronome clicks, bar previews, rig and room changes, playback and WAV export use those boundaries. The worklet evaluates continuous automation in beats through each change. Constant scores skip the tempo tables.

Notes accept an optional `lag` of 0 to 0.3 seconds. It delays both ends of the key press. Sustain release follows the pedal timeline. Legato lengthens a gate, while staccato and pizzicato shorten the gate and release. The renderer applies slide, vibrato and bend to individual voices, so another note or a live key on that track can sound independently. The optional `bend` is in semitones, from −24 to 24. Seeking estimates each note’s pitch movement separately from the channel pitch curve. Combining both on one held note can give a different sample phase after a seek. Pizzicato uses the selected patch. Native roll and tremolo note styles do not generate repeated attacks in this player.

## Rendering and limits

The page converts quarter beats to absolute frame boundaries, sorts the events and sends a compact sequence to the worklet. The worklet performs no fetches. Rendering in `engine.c` and `effects.h` uses fixed buffers, linear sample interpolation, per-note filtering and envelopes. The device determines the playback rate between 8 and 192 kHz.

### Signal path

1. A guitar sound selects electric, nylon, muted or steel. Muted guitar uses the electric sample with shorter decay and a darker filter. Steel uses the acoustic bank with a brighter attack.
2. The rig runs up to 12 pedals per track. Gate, compressor, wah, overdrive, distortion, fuzz, amp, EQ, chorus, flanger, tremolo, delay and reverb each accept three normalized values. Missing links form a serial path. An explicit empty link list disconnects the output. Graphs include node IDs `in` and `out` and accept up to 91 directed cables. The compiler rejects cycles and divides gain at each merge by the square root of its incoming cable count, including muted cables. The rig output spans ±12 dB. Global bypass passes the source at unity.
3. Channel EQ uses 160 Hz and 6 kHz shelves plus a 1.2 kHz bell. A sidechain reads the selected track after its pedals and EQ, before its fader, even when the source is muted. Tracks using the legacy rig also have an independent Drive control. Channel volume reaches 1.5 and panning uses equal power.
4. Sends A and B feed independent stereo returns. Configured halls use early reflections, four diffusers, a modulated eight-line feedback matrix, 0–120 ms predelay and 0.4–6 s decay. A score without configured halls retains the original web room.
5. An explicit master applies three-band EQ, stereo-linked compression, gain and a sample-peak ceiling. The web limiter uses immediate attack to avoid adding monitoring latency. Its readings are sample peaks, without the native offline true-peak or loudness analysis. Scores without a master retain the original soft limiter.

### Portable instrument boards

An optional `track.board` stores the v1 preset shared with Bunla Play and native Studio. The board takes the place of the old inserts and Drive. The original rig and its cues still choose the guitar source. Bypass gives a dry signal at the insert point, before channel EQ and sends. Removing the board restores the old inserts and Drive.

The page validates the graph using `board.js` and compiles up to 16 nodes in dependency order. Port 0 supplies the instrument. All other references use positive node IDs. Each node runs once even when several paths use it. Blend passes A at zero and B at one, with a linear mix in between. A bypassed Blend passes A. A project may have up to 64 delay, reverb, chorus and flanger nodes combined. A project with boards uses version 4 for native interchange and a `{version:4, webScore}` envelope for Web JSON and browser storage. Projects without boards keep their original formats.

The 24 tracks and one monitor each reserve 259,584 floats of delay memory. The renderer partitions this space into 12 rings for the legacy rig or 16 for a board. Long echoes average groups of writes and interpolate at the output rate. Knob and routing edits retain delay history while an active pedal keeps its ID and type. Bypass and the non-EQ controls ramp over 5 ms while playing. The monitor, sequencer and WAV worker share the same renderer. Web inserts process mono audio before pan, with stereo returns. Exact timbre and stereo width may differ from the native engine. Third-party units and impulse responses remain native features.

### Timed rigs and rooms

A track can carry up to 512 `rigCues`. The project can carry up to 512 `rooms` for return A. Each list uses strictly increasing quarter-note beats from zero up to, but excluding, the end of the piece. Each cue replaces the whole rig or hall. For example, this switches a guitar to nylon and opens the hall on beat 2 of the first bar.

```js
score.tracks[0].rigCues = [{
  beat: 1,
  rig: {source: "nylon", output: .5, bypass: false, pedals: [], positions: {}}
}];
score.rooms = [{
  beat: 1,
  hall: {enabled: true, mix: .6, damping: .46, decay: .42, predelay: .1, legacy: false}
}];
audio.mix(score);
```

Until the first cue the engine uses the base rig and rooms. A missing base rig passes the input through. Without configured halls the original web room plays until the first room cue. Return B is independent. The engine applies changes on the nearest sample and uses the final cue when several round to the same frame. Held notes keep their original guitar source while the new pedals affect their signal. Seeking reconstructs the source at each note’s attack and starts with fresh effect histories. Looping restores the opening settings and retains compatible pedal and hall histories.

The page compiles the graph for each cue before playback. The worklet and export worker split their existing audio buffers at scene boundaries. The fixed WebAssembly heap stores attack times and guitar source selections. Compiled cue plans use additional JavaScript memory, up to 25.5 MiB of rig coefficients for 24 tracks with 512 full racks each.

During playback, a live key follows the selected track’s timed changes. To test an individual rig, pass a track copy with the desired `rig` and no `rigCues` alongside the original score. This keeps the test phrase on that rig while playback continues.

### Track automation

`track.curves` accepts the seven native lanes. Volume spans 0 to 1.5, pan spans −1 to 1 and pitch spans −24 to 24 semitones. Expression multiplies the volume. Expression, send A, send B and sustain all span 0 to 1.

```js
track.curves = {
  expression: [
    {beat: 0, value: 0.2, shape: "smooth"},
    {beat: 4, value: 1, shape: "linear"}
  ],
  pan: [{beat: 0, value: -0.6, shape: "linear"}, {beat: 8, value: 0.6, shape: "hold"}],
  sustain: [{beat: 0, value: 1, shape: "hold"}, {beat: 3.5, value: 0, shape: "hold"}]
};
audio.update(score);
```

Each lane uses strictly increasing quarter-note offsets. The first and last values extend beyond their points. The starting point determines whether the segment is linear, smooth or held. Use at most 8,192 points per lane and 250,000 per project. The WebAssembly renderer reuses the instrument bank's temporary decode buffer for curve data.

During playback, volume, pan, `sendA`, `sendB`, expression and pitch follow the same clock for the arrangement, selected live monitor and WAV. Pitch changes sample speed. A seek uses the integrated pitch curve to recover a held sample's playback position. Live faders affect the base values when a curve is absent. Use `mix(score)` to preview changes to continuous curves and `update(score)` to commit the edit.

The page resolves sustain when scheduling the notes. A pedal value of at least 0.5 at note end extends the note to the next downward crossing or the end of the score. Drums and timpani ignore the pedal. This leaves the stored durations intact. Use `update(score)` for pedal edits. Live keys still follow their own note-off and physical pedal controls.

### Instruments and export

The bank has 398 source regions covering 40 playable instruments including an eleven-piece kit. Guzheng uses 16 plucks. Erhu uses nine bow attacks with crossfaded sustain loops. Guqin, pipa, yangqin, xiao, sheng and suona use the native library’s modeled sounds. The remaining voices use FluidR3 regions. The strings part uses the ensemble bank, with the solo harp available separately.

The BUN2 bank stores each instrument’s gain, attack, release, decay time and brightness alongside its pitch map. The core instruments keep their 44.1 kHz recordings. The ensemble and additional instruments use low-pass filtered 22.05 kHz samples. Odd-length sustain loops repeat twice before resampling to preserve pitch. The bank builder reads the same [catalog](instruments.js) as the editor, file reader and engine.
Neighboring pitches can share a source. Pitch shifting at the extreme ends of MIDI is less natural than playing near an instrument's usual register. Simultaneous previews and score playback share 80 voices. When full, the engine reuses a releasing voice first, then the oldest. Seeking resumes sustained notes at their sample positions with a fresh room.

A dedicated worker renders WAV in 2,048-frame blocks. Export includes 1.5 seconds for releases, extended to at most 9 seconds for delay and room tails. A 64-bar piece at 40 BPM occupies up to 75,456,044 bytes as stereo PCM. Each WebAssembly instance reserves about 69 MiB plus the final export buffer in the worker. Playback and export run independently.

## Rebuild and test

Studio’s WebAssembly click and the native Tempo clock share the strike model in
`Tempo/Engine/TempoStrike.h` at the repository root. Each host schedules its own
attacks. Keep the model in sync with `Tempo/Web/clock.js`. When changing a voice,
rebuild the renderer, regenerate the offline manifests and run both
`node checks/tempo-engine.mjs` from `website/` and `node Tests/voices.cjs`
from `Tempo/`. These tests compare the rendered samples with Tempo’s web clock.

A checkout already includes the runtime binary and bank. To rebuild from `website/`, install a Clang with the wasm32 target and either `wasm-ld` or a stable Rust toolchain with `rust-lld`. Set `CC` or `WASM_LD` to choose a specific compiler or standalone WebAssembly linker. Regenerating the bank also requires Node.js 22.12+, Python 3 and the native app's `Art` directory.

```sh
studio/engine/build.sh             # Recompile only the renderer
studio/engine/build.sh ../Art      # Repack the native regions as well
node checks/engine.mjs             # Node 22.7 or later
node checks/fx-engine.mjs          # Graph, mixer, monitor and WAV parity
node checks/board-engine.mjs       # Shared presets, bypass ramps, Blend, exchange and WAV parity
node checks/scene-engine.mjs       # Cue boundaries, cursor, loops, seek and bar previews
node checks/tempo-engine.mjs       # Canon timing, ramps, articulation, monitor and WAV parity
node checks/engine-browser.cjs     # Playwright and Chromium
python3 scripts/offline.py build   # Refresh the offline asset manifest
```

The effects test also times a sustained mix with 24 tracks, two rooms, a master and a live monitor. It runs separate passes with all 300 slots set to delay and then reverb. Set `BUNLA_FX_REALTIME=1` to require faster-than-real-time rendering on a dedicated test machine. Timings describe the local WebAssembly renderer. Audio device latency and CPU headroom vary across devices.

The browser test starts an ephemeral loopback server and mutes output. Set `BROWSER_PATH` to use an installed Chromium. The test reads actual samples from an analyser and verifies a full-length export while the transport continues. The Node tests check voice signals, solo and mute, velocity, pan, drive, room decay, click timing, supported sample rates and parity between playback and export block sizes.

The source license is [Apache 2.0](LICENSE). Recordings retain the licenses and credits in [NOTICE.txt](NOTICE.txt) and [FluidR3-License.txt](FluidR3-License.txt).
