# Six standalone Bunla products · v2

[使用说明](使用说明.md) · [Product decisions and scope in #70](https://github.com/budlion/bunla-studio/issues/70)

The six independent browser apps use `/studio/{sketch,set,sessions,review,remote,reel}.html` under the website origin. Their introductions use the same names under `/products/`. The Sketch UI follows the language selection. The other five tools currently have Chinese controls.

Each product builds into its own local HTML application with its own title, icon, state, inputs and output. There is no required launcher, shared runtime, account, package installation or access to another Bunla app. These local builds also work with optional Web Studio, Play, Mac Studio and iOS Sketch development targets. They are separate from release feeds.

| Product | What it does | Local output | Preview |
| --- | --- | --- | --- |
| Set | Send a player a rehearsal handout and collect matching replies | Handout, replies and summary | [File formats](../docs/Set-Sketch.md) |
| Sketch | Capture or import up to three takes, preview and share the selection | 48 kHz WAV | [Phone recorder](screens/Sketch.png) |
| Review | Switch between two aligned mixes on one timeline, collect named annotations and jump back to Web Studio | Version-bound JSON without audio | [Mixes](screens/Review.png) |
| Remote | Arm the host, record, control a take and mark from another window or a paired browser, including a locally armed Mac Studio host | Host recording and a separate marker list | [Host](screens/Remote.png) |
| Reel | Import a whole Studio score or MIDI file, or enter a short exercise | Local video with synthesized exercise audio | [Portrait editor](screens/Reel.png) |
| Sessions | Try six exercises or mix two to eight aligned local WAV stems | Practice progress, MIDI, Studio JSON and Set handouts | [Touch layout](screens/Sessions.png) |

## Mac apps

On a Mac with Apple silicon and macOS 14 or later, use the DMG for each published app and drag it into Applications. Each runs a bundled copy of its own interface. Sketch and Remote can request microphone access during capture. The standalone Remote host records its own takes. Control of a Studio project requires pairing with the host in Studio.

## Build

On macOS with Xcode, set NODE_PATH as below. Run `bash Products/Mac/build.sh /tmp/BunlaTools` with a fresh destination, then `bash Products/Mac/check.sh /tmp/BunlaTools` in a desktop session for local window, file-transfer and audio tests. Do not distribute these development builds.

Use the repository root, Python 3.10+, Node and the dependencies from the website lockfile (including esbuild). No runtime downloads are required.

```sh
export NODE_PATH="$PWD/website/node_modules"
python3 -B Products/build.py /tmp/bunla-local
cmp /tmp/bunla-local/Remote.html Products/StudioRemote.html
python3 -B Products/local-web.py /tmp/Bunla-Web.zip
python3 -B Products/build.py /tmp/one-product review
```

The checked-in StudioRemote.html is the Mac resource. Regenerate it from the standalone Remote build when changing that UI. The [Sketch simulator instructions](sketch/README.md) cover the separate mobile wrapper.

Open the individual files in a recent desktop Chrome browser. File access, recording permissions, secure contexts, codecs and peer connectivity vary by browser. To remove a local build, discard its generated HTML copies after downloading any work. There is no migration of existing projects.

## Ownership and recovery

- **Review** merges up to 400 notes with matching mix fingerprints and project binding. Studio verifies the score before navigating, without changing it. Review keeps local buffers on one AudioContext. Both run over the shorter duration. Crossfades keep the clock running. RMS trim is bounded to 18 dB attenuation. Use aligned sources, constant 4/4 and an integer tempo. Notes stay on the original version and time. Manually confirmed new positions are additional references. Reopening requires the same two files in order. Do not rely on a hidden label to conceal waveform identity.
- **Remote** can run standalone or control the Mac Studio capture panel. In Studio, a local 60-second, single-use permit is tied to the paired connection. A disconnect revokes control and leaves an active take under local control. Only the host can enable capture. Local tab pairing uses a fresh channel. Direct pairing exchanges one-time connection descriptions over a trusted path. Compare both displayed codes before host approval. No relays or public signalling service are configured. Host-issued snapshots, sequence checks and take identities constrain commands. Disconnecting does not stop a recording. Always check the host if a stop is unconfirmed. Keep the page open and download takes before closing. Local tab and network restrictions can prevent pairing.
- **Reel** owns a 720 by 1280 canvas. The preview and recorder use the same render path. The editor accepts one to four bars. MIDI or Studio JSON imports support up to 64 bars in 4/4, 24 tracks, 16,384 notes and 128 simultaneous voices. The audio is a note and velocity preview without project effects or recordings. Preview speed also affects export. The user checks reuse rights before generation. Interruptions cancel the export. Edits are session-only.
- **Sessions** has six built-in exercises and four activities. Local WAV stems are a separate session. Playback ends at the shortest stem and files are excluded from exercise exports. Timing uses Web Audio scheduling. The practice file contains the study identifier, settings and practice position. Invalid or cancelled imports leave the session intact. No shared mixer, system routing or microphone is used.
- The shared build step embeds styles, controls and only the selected product's scripts. Reel and Review share Studio validators. Sessions uses the exercise score format. No online fallback runs. Input files, browser permissions and active recordings are outside version control.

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
node Products/sessions/v2.cjs "$out/Sessions.html"
node Products/remote/v2.cjs "$out/Remote.html"
node Products/reel/v2.cjs "$out/Reel.html"
node website/checks/sketch-capture.cjs "$out/Sketch.html"
BUNLA_STANDALONE="$out" node website/checks/set-sketch.cjs
node website/checks/suite-feedback.cjs "$out"
cmp "$out/Remote.html" Products/StudioRemote.html
```

For a packaged handoff check, extract the local Web ZIP and start its Bunla-Web/run.py with `--port 0 --no-open`. In another terminal use the printed Studio URL with `node Products/handoff.cjs "$out" "$studioURL"`, with the same NODE_PATH and output folder. Stop the server when done.

## Standalone iPhone and iPad development builds

Sketch, Set, Sessions, Reel, Review and Remote each launch their own bundled page on
iOS and iPadOS 17 or later. The six apps use separate development identifiers and
share a UIKit and WebKit host. They do not require Studio or a running web server.
The web session is ephemeral. Use the share sheet to save work to Files before
closing an app. Only Sketch and Remote declare microphone access. Only Remote
declares local network access for pairing.

Run from the repository root on macOS with Xcode, XcodeGen, Python 3 and the
website check dependencies installed. The browser check uses Chrome by default.
Set `BROWSER_PATH` to select another Chromium executable.

```sh
tmp=$(mktemp -d)
export NODE_PATH="$PWD/website/node_modules"
python3 -B Products/build.py "$tmp/pages"
node Products/Mobile/check-pages.cjs "$tmp/pages"
for tool in Sketch Set Sessions Reel Review Remote; do
  cmp "$tmp/pages/$tool.html" "Products/Studio$tool.html" || exit 1
done
python3 -B Products/Mobile/project.py generate "$tmp/mobile"
```

Open `$tmp/mobile/BunlaTools.xcodeproj`, select a scheme such as `BunlaSketch`,
and choose a development team and device in Xcode. Regenerate in a fresh directory
after changing a bundled page or the host. Once all six Debug schemes have built
for hardware, check their common products directory with
`python3 -B Products/Mobile/project.py verify /path/to/Build/Products/Debug-iphoneos`.
The verifier checks the packaged content, device families, identifiers and permission
descriptions. Test microphone prompts, sharing and pairing on hardware separately.
These development targets are for direct installation only.

## Development checks

- v2 coverage includes duplicate and stale Set replies, mixed-version Review rollback, unchanged Studio re-export, capture cancellation, simulated sharing, single-use host consent, a five-bar video with audio, aligned stem replacement and six exercise handouts. Use synthetic inputs. Browser and simulator coverage cannot verify actual microphone quality, mobile permission prompts, inter-device pairing or hardware playback.

- RV1–4 passed with generated WAV fixtures. A two-to-one level ratio gave about 6 dB attenuation. Switching preserved the shared position. A changed revision retained the source note. Wrong-pair and malformed imports were rejected.
- RM1–4 passed with a synthetic media stream, denied permission, two browser windows and a separate WebRTC exchange. Covered count cancellation, flag and undo, disconnected recording, same-take confirmation, new-take rejection, recording download, marker download and track release.
- RE1–3 passed with editable input, keyboard and fretboard switching, cancellation, a real video download and unavailable encoding. A two-second test export contained VP8 video at 720 by 1280 and 30 fps plus a non-silent stereo 48 kHz Opus track.
- SE1–3 passed for touch and key input, an incorrect note, audible signal at the output graph, melody mute, stereo placement, cancellation, eight count-in beats, progress recovery and unavailable audio. Each activity works without installing another product.
- Local Chrome checked 320, 390, 820 and 1180 CSS pixels without page-width overflow. The Review capture uses synthetic signals. WebKit, actual mobile hardware, cross-device pairing, microphone quality, speaker listening, long-session drift and alternate video encoders remain unverified. The checks apply only to these local products.

## Suite icon builds

The Mac tile uses a 1024 px canvas, 98 px inset and a radius of 188 px on its 828 px body. The website uses the same ratio through `--app-icon-radius`. Mobile icons are square, opaque RGB images. Leave the outer mask to iOS and iPadOS.

The six companion hosts build their icons with `Products/ToolIcon.swift`. Regenerate the Play Mac catalog from the repository root using the same renderer.

```sh
swift Products/ToolIcon.swift mac Play/Apple/Assets.xcassets/AppIcon.appiconset/Mobile.png Play/Apple/Assets.xcassets/AppIcon.appiconset
```

For Studio run `swift /path/to/scripts/art.swift --icons-only` in a scratch directory and compare the affected Mac assets. For Tempo run `node Tempo/Tools/assets.cjs` with Node 22.2 or later, Playwright and local Chrome. Leave the optional atlas argument out to regenerate only icons.

After building the development apps, run the contour check with the two folders containing the signed bundles. The Mac path contains `Bunla <name> Dev.app` and the mobile path contains `Bunla <name>.app`. The check reads the files without opening the apps.

```sh
NODE_PATH="$PWD/website/node_modules" node Products/Mac/check-icons.cjs "$MAC_DEV_DIR" "$IOS_DEV_DIR"
```
