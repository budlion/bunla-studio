# Bunla Studio Web audio

A single WebAssembly renderer drives the interactive keyboard, arrangement playback and WAV export. The browser downloads a 8.3 MB instrument bank with the app. The engine does not contact a sound service or require a MIDI device.

## Use

Import `Engine` from `./engine.js`. A browser supporting AudioWorklet, WebAssembly and module workers is required for the complete player. Serve the studio over HTTPS or localhost, or use the packaged offline edition.

```js
import { Engine } from "./engine.js";

const audio = new Engine();
await audio.init();
playButton.onclick = () => audio.play(score, 0, false, showBeat, showEnd);
stopButton.onclick = () => audio.stop();
previewButton.onclick = () => audio.audition("guzheng", 62, 96, score.tracks[0]);
const bounce = () => audio.wav(score);
```

Call playback and preview functions directly from a user gesture. The browser unlocks its audio device at that point. `init()` preloads the files and compiles the module. `ready` then becomes true. The audio worklet creates its own instance and verifies the instrument bank on first use.

| Method | Behavior |
| --- | --- |
| `play(score, startBeat, loop, onBeat, onEnd)` | Starts at a zero-based quarter-note offset. Resolves after the audio node is ready. The clock reports the absolute beat about 30 times per second. A normal ending includes the room tail. |
| `stop()` | Silences playback and previews, cancels pending transport commands and suppresses the end callback. |
| `fader(index, track)` | Previews volume, pan, reverb and drive on a playing channel. Commit the change with `update(score)` on release. |
| `update(score)` | Changes the mix during playback. Note, tempo and instrument changes rebuild the sequence at its current beat. |
| `loop(enabled)` | Repeats the whole piece after the current pass. The shared room continues across the boundary. |
| `metronome(enabled)` | Adds an accented quarter-note click to playback only. |
| `audition(voice, pitch, velocity, track)` | Starts a short preview with the channel's level, pan and effects. Ignores mute and solo. |
| `keyDown(id, voice, pitch, velocity, track)` | Holds a keyboard note for a distinct pointer or key ID. Percussion rings out naturally. |
| `keyUp(id)`, `releaseKeys()` | Release one press or every live key. Releasing before startup completes still plays a short attack. |
| `wav(score)` | Renders an independent stereo PCM16 WAV Blob at 48 kHz. Only one bounce runs at a time per engine. |
| `dispose()` | Cancels an export and closes the audio context when the editor is discarded. |

The engine releases held keys on window blur, page hide and audio context interruption. Each held key also has a one-minute safety limit. The host should clear its own pressed indicators when focus changes.

See [Working with files](../Formats.md) for score fields, supported ranges and drum keys. Use a score accepted by the project validator. The audio API does not mutate the score.

## Rendering and limits

The page converts quarter beats to absolute frame boundaries, sorts the events and sends a compact sequence to the worklet. The worklet performs no fetches. Rendering in `engine.c` uses fixed buffers, linear sample interpolation, per-note filtering and envelopes, per-track overdrive, equal-power pan and sends to an eight-line stereo feedback delay network. A soft limiter bounds the master output. The device determines the playback rate between 8 and 192 kHz.

The bank has 398 source regions covering 40 playable instruments including an eleven-piece kit. Guzheng uses 16 plucks. Erhu uses nine bow attacks with crossfaded sustain loops. Guqin, pipa, yangqin, xiao, sheng and suona use the native library’s modeled sounds. The remaining voices use FluidR3 regions. The strings part uses the ensemble bank, with the solo harp available separately.

The BUN2 bank stores each instrument’s gain, attack, release, decay time and brightness alongside its pitch map. The core instruments keep their 44.1 kHz recordings. The ensemble and additional instruments use low-pass filtered 22.05 kHz samples. Odd-length sustain loops repeat twice before resampling to preserve pitch. The bank builder reads the same [catalog](instruments.js) as the editor, file reader and engine.
Neighboring pitches can share a source. Pitch shifting at the extreme ends of MIDI is less natural than playing near an instrument's usual register. Simultaneous previews and score playback share 80 voices. When full, the engine reuses a releasing voice first, then the oldest. Seeking resumes sustained notes at their sample positions with a fresh room.

A dedicated worker renders WAV in 2,048-frame blocks. Export includes 1.5 seconds for releases and reverb. A 64-bar piece at 40 BPM occupies 74,016,044 bytes as stereo PCM. Each WebAssembly instance uses about 43 MiB plus the final export buffer in the worker. Playback and export run independently.

## Rebuild and test

A checkout already includes the runtime binary and bank. To rebuild from the repository root, install a Clang with the wasm32 target and either `wasm-ld` or a stable Rust toolchain with `rust-lld`. Set `CC` or `WASM_LD` to choose a specific compiler or standalone WebAssembly linker. Regenerating the bank also requires Node.js 22.12+, Python 3 and the native app's `Art` directory.

```sh
studio/engine/build.sh             # Recompile only the renderer
studio/engine/build.sh ../native/Art         # Repack the native regions as well
node checks/engine.mjs             # Node 22.7 or later
node checks/engine-browser.cjs     # Playwright and Chromium
python3 scripts/offline.py build   # Refresh the offline asset manifest
```

The browser test starts an ephemeral loopback server and mutes output. Set `BROWSER_PATH` to use an installed Chromium. The test reads actual samples from an analyser and verifies a full-length export while the transport continues. The Node tests check voice signals, solo and mute, velocity, pan, drive, room decay, click timing, supported sample rates and parity between playback and export block sizes.

The source license is [Apache 2.0](LICENSE). Recordings retain the licenses and credits in [NOTICE.txt](NOTICE.txt) and [FluidR3-License.txt](FluidR3-License.txt).
