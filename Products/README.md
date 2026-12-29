# Four standalone Bunla products

[使用说明](使用说明.md) · [Product decisions and scope in #70](https://github.com/budlion/bunla-studio/issues/70)

Each product builds into its own local HTML application with its own title, icon, state, inputs and output. There is no required launcher, shared runtime, account, package installation or access to another Bunla app. These are development builds, separate from the website, native targets and release feeds.

| Product | What it does | Local output | Preview |
| --- | --- | --- | --- |
| Review | Switch between two aligned mixes on one timeline, annotate and confirm revision offsets | Version-bound JSON without audio | [Mixes](screens/Review.png) |
| Remote | Arm the host, record, control a take and mark from another window or a paired browser | Host recording and a separate marker list | [Host](screens/Remote.png) |
| Reel | Enter short eighth-note exercises and render a synchronized portrait score with keys or a fretboard | Local video with synthesized exercise audio | [Portrait editor](screens/Reel.png) |
| Sessions | Practice on keys, play over drums, compare panning and enter after a count-in | Validated local practice progress | [Touch layout](screens/Sessions.png) |

## Build

Run from the repository root with Python 3. No runtime dependencies are downloaded.

```sh
python3 -B Products/build.py /tmp/bunla-local
python3 -B Products/build.py /tmp/one-product review
```

Open the individual files in a recent desktop Chrome browser. File access, recording permissions, secure contexts, codecs and peer connectivity vary by browser. To remove a local build, discard its generated HTML copies after downloading any work. There is no migration of existing projects.

## Ownership and recovery

- **Review** keeps local buffers on one AudioContext. Both run over the shorter duration. Crossfades keep the clock running. RMS trim is bounded to 18 dB attenuation. Use aligned sources, constant 4/4 and an integer tempo. Notes stay on the original version and time. Manually confirmed new positions are additional references. Reopening requires the same two files in order. Do not rely on a hidden label to conceal waveform identity.
- **Remote** is a dedicated recorder, independent of native Studio. Only the host can enable capture. Local tab pairing uses a fresh channel. Direct pairing exchanges one-time connection descriptions over a trusted path. Compare both displayed codes before host approval. No relays or public signalling service are configured. Host-issued snapshots, sequence checks and take identities constrain commands. Disconnecting does not stop a recording. Always check the host if a stop is unconfirmed. Keep the page open and download takes before closing. Local tab and network restrictions can prevent pairing.
- **Reel** owns a 720 by 1280 canvas. The preview and recorder use the same render path. Enter one to four bars of eight white-key eighth notes per bar. Preview speed also affects export. The user checks reuse rights before generation. Interruptions cancel the export. Edits are session-only.
- **Sessions** has one built-in exercise and four independent activities. Timing uses Web Audio scheduling. The practice file contains the study identifier, settings and practice position. Invalid or cancelled imports leave the session intact. No shared mixer, system routing or microphone is used.
- The shared build step embeds styles, controls and only the selected product's scripts. Score primitives are included for Reel and Sessions. No online fallback runs. Input files, browser permissions and active recordings are outside version control.

## Reproduce the browser checks

Use the repository's existing Playwright installation and local Chrome. The RTC flag also exercises a local direct connection between browser windows. Test audio is synthetic, with browser playback muted.

```sh
out=$(mktemp -d)
python3 -B Products/build.py "$out"
export NODE_PATH="$PWD/website/node_modules"
node Products/review/test.cjs "$out/Review.html"
node Products/remote/test.cjs "$out/Remote.html" --rtc
node Products/reel/test.cjs "$out/Reel.html"
node Products/sessions/test.cjs "$out/Sessions.html"
```

## Development checks

- RV1–4 passed with generated WAV fixtures. A two-to-one level ratio gave about 6 dB attenuation. Switching preserved the shared position. A changed revision retained the source note. Wrong-pair and malformed imports were rejected.
- RM1–4 passed with a synthetic media stream, denied permission, two browser windows and a separate WebRTC exchange. Covered count cancellation, flag and undo, disconnected recording, same-take confirmation, new-take rejection, recording download, marker download and track release.
- RE1–3 passed with editable input, keyboard and fretboard switching, cancellation, a real video download and unavailable encoding. A two-second test export contained VP8 video at 720 by 1280 and 30 fps plus a non-silent stereo 48 kHz Opus track.
- SE1–3 passed for touch and key input, an incorrect note, audible signal at the output graph, melody mute, stereo placement, cancellation, eight count-in beats, progress recovery and unavailable audio. Each activity works without installing another product.
- Local Chrome checked 320, 390, 820 and 1180 CSS pixels without page-width overflow. The Review capture uses synthetic signals. WebKit, actual mobile hardware, cross-device pairing, microphone quality, speaker listening, long-session drift and alternate video encoders remain unverified. The checks apply only to these local products.
