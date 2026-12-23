# Bunla Audio Overview and site verification

23 December 2026 · macOS 27.4 on Apple silicon · Xcode 27.2 · Chrome 159

The change is based on `c6df818`. The implementation tested here is `3349215f4a784b1efe51c5a720dde9f359d02b7c`. The target main revision at review was `032254538bf32f7d64316d8fbb106c44adef546f`. The next commit adds this report only.

## What to listen for

Play to a backing track. The saved take should contain only the guitar. Moving the Music fader should change what you hear without touching the recording level. Trace the headphone port in the other direction and check that Music and Metronome light up. The [design discussion](https://github.com/budlion/bunla-studio/issues/20#issuecomment-7964357498) describes the trade-offs.

Overview is a projection of the existing session. Giving it a second mixer would duplicate capture ownership, app discovery and undo history. Putting both editors side by side would make the controls hard to reach in a narrow window. The third view keeps stereo sources together and binds each fader to its current owner. Switching views closes the current gesture. A trace does not move undo focus. A route that changes owner invalidates the prior gesture. A stale command cannot affect a new input or restart playback.

Mixer remains the default on supported Macs. Routing and Mixer keep their own controls. The Studio shell and saved patch format are unchanged. The standalone app requires macOS 14.2 or later for Overview. If the feature must be withdrawn, remove the standalone tab and shortcut together. Existing projects and presets require no conversion.

## Repeatable checks

| Check | Result |
| --- | --- |
| `Tests/editor.sh` | 995 passing assertions. Includes 50 mode switches, a held patch, a muted monitor plus an active WAV send, disconnected interfaces, stale edits, pending takes, meter history, cable hit testing, undo and redo. |
| `Tests/audio-window.sh` in a logged-in session | 140 passing assertions on the final isolated run. Pointer events, recording, trace without edits, one-step undo, ⌘3, close and recover. Wide and compact captures below. |
| Debug builds from the committed Xcode project | Both Mac bundles verified as arm64 with native execution required. Studio also built for the arm64 iOS Simulator. All three Info.plist files returned 3.3.0. No distribution signing. |
| `Tests/manuals.py` and repository checks | Both 36-page guides checked. Pages 19 and 20 inspected in both editions. Project membership, PDF structure and internal links passed. |
| Website checks from `website/` | 46 Node tests, 14 Python tests. A synthetic set of verified 3.3.0 releases beat a newer preview. Stale links, a missing route and a missing screenshot failed as expected. |
| Local Chrome with the Audio 3.3.0 template rendered into the offline fixture | Both `DESIGN_ONLY=1 node checks/site.cjs` and `node checks/site.cjs` passed. Includes 28 layout and help checks and 40 Audio layouts across English and Chinese, touch play, dial drag, keyboard, recovery, preview pause, return links, native image decoding and target URLs. No public binaries were downloaded. |

Run the two native tests sequentially. The first window launch inside a synced folder returned Launch Services error −10810. A direct launch also lost key-window focus. Moving the isolated fixture to a short local temporary path restored Launch Services. A parallel editor run later took focus after a successful switch at 780 pt. The same final window binary passed alone with the original focus assertion intact. The fixture now records event and focus diagnostics on failure.

### Actual native windows with simulated inputs

[1220 × 760](../website/public/assets/audio-overview.png) · [720 × 468](images/Audio-Overview-Compact.png)

![Overview with the recording bus and app playback side by side](../website/public/assets/audio-overview.png)

The pink display is recent bus peak history. The stereo bars use the highest measured post-fader application peaks. No physical interface, microphone, third-party playback, system volume or virtual device was controlled in these checks.

## Website regression and integration

The public build manifest at review reported run 69 at `0322545`. It contained Studio 3.2.4 and Audio 3.2.4-beta.1 and omitted `/audio.html`. Both language entries pointed to the old preview. A direct request to the Audio page returned HTTP 404. The Worker rejects a path missing from its live manifest before searching bundled assets. Replacing a client cache cannot add the missing entry.

The site build now validates both navigation links, the matching Audio release and the stable archive before staging. The publisher checks required files. Deployment verification compares the live manifest, both languages of both pages and the supporting asset digests. The Overview tour appears from stable Audio 3.3.0. Retain both previous update channels during promotion.

Of 98 remote branch tips inspected before the feature push, 94 were ancestors of the candidate. All `feat/` and `feature/` branches are included. The four others are two obsolete branding archives, the generated `gh-pages` site and a historical routing terminology branch. Current names, search aliases and attribution were checked separately. Importing their old generated trees would replace newer content.

## SDK regression check

The macOS 27.2 compiler flagged six view-based overlay and background calls in the Overview ports, destination readout and card borders. The replacement view builders preserve the drawing order and hit targets. Run `bash Tests/current-api.sh --with-ios` with soft deprecation diagnostics enabled. Both the macOS and iOS Simulator 27.2 checks passed after the change.

## Long cable selection

On the macOS 26.7.3 runner, the 32-player cable check failed even though it passed on macOS 27.4. The hit test now follows the same cubic as the animated highlight and measures distance to the closest segment, including the rounded ends. In `Tests/LoopRoutingCheck3.swift`, verify both directions at 41 positions with a 0.1-point tolerance. Also check a point outside the curve and both sides of the eight-point end cap. The visible line and the interaction radius are unchanged.

## Remaining release checks

The release owner must run the clean local gate with the intended package version, check CI and simulator workflows, reconcile any main changes and verify the integrated revision before signing. Hardware routing, public downloads, live site propagation, actual notarization and TestFlight review remain separate from these development checks. An absent Audio app record needs a decision before creation.
