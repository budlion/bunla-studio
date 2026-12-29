# Bunla companions · product design v1

[Suite discussion #70](https://github.com/budlion/bunla-studio/issues/70) · [Offline prototype](index.html) · [中文试用指南](Guide.zh-CN.md)

**Recommendation for product review** — try Review inside Studio first. Run the disconnected Remote exercise early. Keep Reel in the existing export experience and Sessions as one optional study. No new launcher, account, store or app project is needed for this decision. Set and Sketch retain their own scopes in [#71](https://github.com/budlion/bunla-studio/issues/71) and [#72](https://github.com/budlion/bunla-studio/issues/72).

Download the HTML file and open it locally. The four tabs are a review aid. They do not propose a new navigation bar in Studio or Play. Each illustrates the same fictional chorus, bars 21–24 at 92 BPM in 4/4. Sessions starts at a slower practice tempo. The lighthouse, moving notation, waveforms, times and recording states are illustrations. All changes live in the page. Switching tabs resets the Remote and Sessions demonstrations. Reload to clear everything.

## What to try first

| Question | First surface and owner | Control for a trial | Main cost or risk |
| --- | --- | --- | --- |
| Can the author find the same beat again? | Review inside Studio on Mac, touch layout on iPad | Two renders and a timestamp | A wrong revision can make a precise comment misleading |
| Can a soloist mark a take without leaving the instrument? | Remote on a phone, Studio on the recording computer | Walking back to Studio | The phone can imply that recording ended when it did not |
| Can a student follow a difficult gesture? | Reel in the Play or Studio selection menu | A cropped screen recording | Legibility, sync, permission to share and rendering time |
| Does the same study motivate a second activity? | Sessions in Play, optional handoff to Studio, Audio or Set | The same lesson alone | Preparing and maintaining consistent material across products |

Claude Code and Antigravity both proposed prioritizing Remote. The benefit is concrete for solo recording. Codex selected Review for the first product trial because a pair of existing local renders can test the full navigation question without pairing devices or controlling a live recorder. If observed sessions mostly involve solo tracking with few mix revisions, reverse that order. No participant data is available yet.

## Review · preserve the reference

[Wide](review1180.png) · [Phone](review390.png) · [Moved chorus](review-revision.png)

A singer prefers one delivery of the last word of a line. Studio should let them leave the observation on that beat even if they subsequently audition another mix. Both aligned renders share one ruler and playhead. The active version has a letter, contrasting border and label. Loudness matching is a listening preference. Hiding names lets the listener avoid version labels, though wave shapes can still give identity away.

| Case | Action | Observable result |
| --- | --- | --- |
| RV1 | Play, switch A/B on the same beat, hide names, toggle 等响 | Position continues. Original track gains remain unchanged. The prototype illustrates gain only. |
| RV2 | Write a comment, close it, switch version and reopen | Text and the original version and time survive. Saving creates one selectable marker. Discard clears the draft. |
| RV3 | Select the example comment at bar 23 beat 2. Compare an edit with four new bars before the chorus | Show bar 27 beat 2 as a suggestion. Keeping or closing leaves the source intact. Confirming adds a second location alongside it. |
| RV4 | If a phrase was deleted, repeated ambiguously or misaligned | Retain the source comment. A real host would require manual placement or leave it unresolved. The sample demonstrates manual rejection of one known offset. |

Keep the original render identity, revision, exact playback time and musical position together. A new mapping never overwrites the original. A fixed four-bar offset only illustrates this example. A real listening trial needs aligned, level-checked material. Compare elapsed time and wrong locations with ordinary timestamps. A proposed first gate is five of six authors finding the intended beat without assistance, faster median time and zero unconfirmed moves.

## Remote · keep the recording computer authoritative

[Wide](remote1180.png) · [Phone](remote390.png) · [Disconnected](remote-offline.png)

The phone prioritizes take number, elapsed time and two separate controls. On a phone the computer view below is a simulator for testing. It would stay on the computer in use. Studio owns the recording and take identity. The phone needs no microphone input for marking a take.

| Case | Action | Observable result |
| --- | --- | --- |
| RM1 | Mark once, then undo on the phone | The current take gains and loses one flag. A close double tap is filtered. Stopping and starting a new take gives a cancellable three-second count-in. |
| RM2 | Disconnect during a take, then request stop | Last phone reading freezes, state becomes unknown, and a persistent warning says the computer may still be recording. Marking is unavailable. The computer continues. |
| RM3 | Reconnect on the same take | The phone asks for a new confirmation. Continuing or dismissing keeps the take running. Only confirmation stops it. |
| RM4 | Before reconnecting, choose 电脑换一遍 on the computer | The old request expires. Nothing stops the new take. A stale acknowledgement must never look like a confirmed stop. |

Claude Code pointed out the privacy risk if someone walks away after pressing stop offline. This is why the view explicitly shows the unsent request and asks again on the same take. Antigravity identified accidental touches when turning sheet music. Use a bounded button and immediately reachable undo. Compare against an upward swipe during page turns, counting false and missed marks. A gesture-only action excludes some players. Before any live control trial, require every participant to identify whether the state is confirmed or unknown within five seconds, and zero unrequested stops or starts. Pairing, identity checks and transport reliability are outside this mockup.

## Reel · show one gesture clearly

[Wide](reel1180.png) · [Phone](reel390.png) · [Sharing check](reel-check.png)

A teacher selects a passage, chooses either piano keys or a fretboard and previews the front-facing staff at the intended speed. Only the musical information belongs in the portrait frame. Editor controls stay beside or below it. Any future renderer should draw from the original selection to keep note timing and legibility independent of the editor window.

| Case | Action | Observable result |
| --- | --- | --- |
| RE1 | Select 副歌, switch instruments and choose 0.75× | The preview shows bars 21–24 at 69 BPM. A shared position drives the note name, staff cursor and instrument. |
| RE2 | Check the clip without confirming sharing rights | Generation stays disabled. Returning preserves the selection. Changing passage clears confirmation. |
| RE3 | Confirm in the simulation, then inspect the clean frame | Only a local still preview appears. A real renderer should keep settings on cancellation and retry from the selected source. |

Use only material the author may share. No automatic posting. Do not build a separate video editor until learners can locate the gesture and authors can use the output without cropping again. A checkbox illustrates the decision and cannot establish permission.

## Sessions · one study with optional paths

[Wide](sessions1180.png) · [Phone](sessions390.png) · [Missing application](sessions-missing.png)

The player can start anywhere and finish in one product. A study would carry a stable work and revision, selected measure and local practice tempo. The destination chooses its own layout. The original project tempo and Audio device routing stay untouched.

| Case | Action | Observable result |
| --- | --- | --- |
| SE1 | Choose bar 23 and raise the practice tempo once | The exercise reads 80 BPM. Step through the notes in Play or follow the highlighted keys. |
| SE2 | Move to Studio, Audio and Set | Hide the melody, inspect a stereo placement suggestion, then count from bar 21 into bar 23. All three keep 80 BPM. |
| SE3 | Simulate a missing host in any step | A staff, pitch and local exercise replace the unavailable view. Restore the host or continue without losing the selection. |

An actual handoff would require an explicit open action and matching revision. A missing version should keep the player in the local exercise. Compare a lesson alone against one with optional tasks. Measure voluntary second activity and repeat use. Clicking a prompted Next button in this mockup does not count as demand for a library.

## Interface and evidence

The study follows [Bunla UI](https://github.com/budlion/bunla-studio/tree/4188ac93cfb3a364d9133d9fc9a255fc4c34dceb/.agents/skills/bunla-ui). It uses a continuous purple surface, restrained glass controls, mint primary actions and gold position or warning cues. Meaning is also expressed in text and shape. A and B switch versions. Space previews with page focus. Range controls accept arrow keys. Escape closes dialogs. Phone layouts give priority to the gesture, recording state or current practice step. Reduced motion avoids continuous score movement. The Chinese prototype is a visual and interaction study.

Local Chrome checks covered 1180, 820, 390 and 320 CSS pixels with no horizontal page overflow. Mouse at 1180 and simulated touch at 390 and 320 exercised the four paths, including reduced motion at 320. Checks included original and revised markers, same-take and different-take reconnection, blocked generation and all four absent hosts. No network traffic was needed. Real iPhone, iPad, VoiceOver, localized layouts beyond Chinese, live audio, media export, paired devices and participant outcomes remain untested.

**Decision requested** — choose the first trial and its audience. The proposed first pair is mix authors and a reviewer who already exchange two versions. Keep the other directions available as studies until observation warrants implementation.
