# Three products on the Bunla website

The prior homepage at `f41ddf4` opened on the listening room. A musician had to scroll to discover Audio and the Play link opened an instrument without an introduction. The new page makes all three choices visible at once. A carousel would have hidden two of them on a phone. Static screenshots keep audio and the full editors out of the new entry points.

On 25 December 2026 the website at `9fe4fdaf2d9a1a1568668f9fe90d88ee8f5699b7` was tested with Chrome 159 on macOS 27.4, Node 26 and Python 3.15. The local build used the public Studio and Audio 3.4.0 channels and Play 1.1.0. The browser tests used touch emulation and disabled physical audio output. The mixer screenshot uses simulated sources.

| Action | Result |
| --- | --- |
| Open the [desktop homepage](images/Bunla-Web/home.webp) and [phone homepage](images/Bunla-Web/mobile.webp) | All three actions visible. Tested Chinese and English at eight widths from 320 to 1440 px. Captures at 1440 × 900 and 390 × 844. |
| Open [Play](images/Bunla-Web/play.webp), change language, follow the performance link | The detail page stays at `/play.html`. `/play/` still opens the instrument in the chosen language. Both pages with Mac links use the same verified release. |
| Open [Audio](images/Bunla-Web/audio.webp) | Real faders in the hero, interactive demo under Mixer, correctly gated effects and overview sections. Touch, keyboard, reset and recovery passed. |
| Share an arrangement after visiting another section | The selection sets `#listen`. Old links with side and take parameters open at the matching paused player. |

From `website/`, 17 Python unit tests, 47 Node tests and both modes of `node checks/site.cjs` passed, including `DESIGN_ONLY=1`. The first full run clicked an offscreen seek bar after the player moved down. Repeating the same seek with a locator that brings the control into view passed. The main-branch publisher verifies both languages, all three entries and the new assets against the published manifest. A site rollback can revert this change without touching projects, release assets or editor storage.

The first hosted run also tested the mobile menu in `checks/launch.cjs` and found the direct Studio shortcut was missing. Revision `fc5e6381a28105d1699a24d20839c55ac7dd19b1` restores that link and tests both the card and the menu. The local launch suite passed all 11 cases, including both simulated Worker policies, cold starts and recovery of earlier installations. The two site suites and all 64 unit tests passed again.
