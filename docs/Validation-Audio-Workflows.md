# Choosing outputs, recovering audio and recording in Studio

Mac · 23 December 2026 · [#52](https://github.com/budlion/bunla-studio/issues/52) · [#53](https://github.com/budlion/bunla-studio/issues/53) · [#54](https://github.com/budlion/bunla-studio/issues/54)

The integrated code and tests are at `8f8adef491df14920da887097895d9a73e096027`, based on the send effects branch at `22f5ec326c9a639cc59b2646dea6bd5d1626bf74`. This report and the manuals follow that revision. No system devices were switched. The pictures show native views with fixture devices and synthetic takes.

## Acceptance

| Case | Repeatable evidence | Result |
| --- | --- | --- |
| P52 | Add two devices with identical names. Move by UID, unplug while editing, check the draft and review again. Change the order elsewhere, try applying the stale draft and try a duplicate UID. | 12 passing P52 checks. No write before Apply. An empty list clears system follow. Previously opted-in devices retain their rank while offline. |
| CR1–7 | Lose a pinned pair, change an input, receive duplicate or late events, and retry after a partial take. | [Recovery tests](Validation-Capture-Recovery.md) passed in the combined editor run. No automatic restart of a pinned route. No fabricated audio before the first callback. |
| R54 | Compare the reference and two-part setups, refuse stale changes and insert a reviewed set. Undo both parts together. | [Recipe tests](Validation-Studio-Recipes.md) passed. Eight English and Chinese setup and review snapshots rendered. |
| Integrated editor | Run `bash Tests/editor.sh` with an isolated DEST. | 1,225 PASS lines, zero failures. A duplicate local variable in the new fixtures was renamed before this run. |
| Native Audio window | Run `bash Tests/audio-window.sh` on a logged-in Mac with exclusive keyboard focus. | 163 PASS lines in the complete run. Two earlier attempts lost focus, including during toolbar input. The identical compiled fixture passed in isolation with the original focus assertions. Extra focus-reacquisition checks vary by session. |
| Packaging | Build the Bunla Release scheme for Mac with signing disabled, then run `scripts/audio-companion.sh` on that product. | Both unsigned bundles passed the arm64 and native execution checks. No distribution or notarization. |

## Visual review

[Output settings, 1344 × 880](images/Audio-Outputs.png) · [Priority popover, 792 × 718](images/Audio-Priority.png)

[Practice, 1072 × 910](images/Studio-Recipe-Practice.png) · [Two parts, 1072 × 910](images/Studio-Recipe-Teaching.png) · [Review, 960 × 780](images/Studio-Recipe-Review.png)

Open Output settings. Hover over the numbered device chip to inspect the saved order. Drag a handle, try Option–Up and Option–Down and check the row menu. Cancel first, reopen and apply. With system follow disabled, verify the Mac default is unchanged. Check VoiceOver and a narrow window in both languages.

## Before a hardware sign-off

Use disposable test inputs and headphones. Verify actual hotplug and privacy denial, including whether the OS confirms mute on removal. Pause private playback before switching or restoring. An app used as a reference can still play on its original device. Verify headphone isolation, check the dry recording against the monitored send, and compare the two-part alignment. Listen on an actual Mojo 2 at 44.1 and 48 kHz. Physical signal quality and accessibility remain open. No vendor SDK or new audio driver is included.
